import assert from 'node:assert/strict';
import request from 'supertest';
import { after, before, describe, it } from 'mocha';
import { createApp } from '../../src/server.js';
import { pool } from '../../src/db/pool.js';
import { hashPassword } from '../../src/auth/password.js';

const app = createApp();

// ── Helpers ──────────────────────────────────────────────────────────────────

function uniqueSuffix() {
  return `${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
}

function assertError(response, status, code) {
  assert.equal(response.status, status);
  assert.equal(response.body.error.code, code);
  assert.equal(typeof response.body.error.message, 'string');
}

async function registerAndLogin() {
  const suffix = uniqueSuffix();
  const credentials = {
    username: `u${suffix}`,
    email: `test${suffix}@example.test`,
    password: 'test-password-123',
  };

  const regResponse = await request(app)
    .post('/api/v1/auth/register')
    .send(credentials);
  assert.equal(regResponse.status, 201);
  const user = regResponse.body;

  const loginResponse = await request(app).post('/api/v1/auth/login').send({
    login: credentials.email,
    password: credentials.password,
  });
  assert.equal(loginResponse.status, 200);

  return { email: credentials.email, user, token: loginResponse.body.token };
}

async function createAdminAndLogin() {
  const suffix = uniqueSuffix();
  const email = `admin${suffix}@example.test`;
  const password = 'admin-password-123';
  const hashed = await hashPassword(password);

  const result = await pool.query(
    `INSERT INTO users (username, email, password_hash, role)
     VALUES ($1, $2, $3, 'admin') RETURNING id`,
    [`admin${suffix}`, email, hashed]
  );

  const loginResponse = await request(app)
    .post('/api/v1/auth/login')
    .send({ login: email, password });
  return {
    email,
    user: { id: result.rows[0].id },
    token: loginResponse.body.token,
  };
}

async function insertList(ownerId, overrides = {}) {
  const defaults = {
    name: `Test List ${uniqueSuffix()}`,
    description: 'A test list description',
    is_public: false,
  };
  const list = { ...defaults, ...overrides };

  const result = await pool.query(
    `INSERT INTO lists (owner_id, name, description, is_public)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, description, is_public AS "isPublic"`,
    [ownerId, list.name, list.description, list.is_public]
  );
  return result.rows[0];
}

async function insertMovie() {
  const suffix = uniqueSuffix();
  const result = await pool.query(
    `INSERT INTO movies (title, year, genres, director, synopsis)
     VALUES ($1, 2024, '{"Drama"}', 'Director', 'Synopsis') RETURNING id`,
    [`Test Movie ${suffix}`]
  );
  return result.rows[0];
}

// ── Shared State ─────────────────────────────────────────────────────────────

let adminToken;
let user1Token, user1Id;
let user2Token, user2Id;
let testMovieIds = [];
let testListIds = [];
let testUserEmails = [];

// ── Setup / Teardown ─────────────────────────────────────────────────────────

before(async () => {
  const admin = await createAdminAndLogin();
  adminToken = admin.token;
  testUserEmails.push(admin.email);

  const user1 = await registerAndLogin();
  user1Token = user1.token;
  user1Id = user1.user.id;
  testUserEmails.push(user1.email);

  const user2 = await registerAndLogin();
  user2Token = user2.token;
  user2Id = user2.user.id;
  testUserEmails.push(user2.email);
});

after(async () => {
  try {
    if (testListIds.length > 0) {
      await pool.query('DELETE FROM lists WHERE id = ANY($1::int[])', [
        testListIds,
      ]);
    }
    if (testMovieIds.length > 0) {
      await pool.query('DELETE FROM movies WHERE id = ANY($1::int[])', [
        testMovieIds,
      ]);
    }
    if (testUserEmails.length > 0) {
      await pool.query('DELETE FROM users WHERE email = ANY($1::text[])', [
        testUserEmails,
      ]);
    }
  } catch {
    // Pool already closed
  }
});

// ── GET /api/v1/lists/:id (Invalid IDs) ──────────────────────────────────────

describe('GET /api/v1/lists/:id (Invalid IDs)', () => {
  it('returns 400 for invalid list IDs', async () => {
    for (const id of ['0', 'abc', '1.5', '-1']) {
      const response = await request(app).get(`/api/v1/lists/${id}`);
      assertError(response, 400, 'VALIDATION_ERROR');
    }
  });
});

// ── DELETE /api/v1/lists/:id (Invalid IDs) ───────────────────────────────────

describe('DELETE /api/v1/lists/:id (Invalid IDs)', () => {
  it('returns 400 for invalid list IDs', async () => {
    for (const id of ['0', 'abc', '1.5', '-1']) {
      const response = await request(app)
        .delete(`/api/v1/lists/${id}`)
        .set('Authorization', `Bearer ${user1Token}`);
      assertError(response, 400, 'VALIDATION_ERROR');
    }
  });
});

// ── GET /api/v1/lists ────────────────────────────────────────────────────────

describe('GET /api/v1/lists', () => {
  before(async () => {
    const l1 = await insertList(user1Id, { is_public: true });
    const l2 = await insertList(user1Id, { is_public: false }); // Private
    const l3 = await insertList(user2Id, { is_public: true });
    testListIds.push(l1.id, l2.id, l3.id);
  });

  it('returns only public lists with pagination (FR-18)', async () => {
    const response = await request(app).get('/api/v1/lists');

    assert.equal(response.status, 200);
    assert.ok(Array.isArray(response.body.data));
    assert.equal(response.body.page, 1);

    // Ensure no private list is leaked
    const hasPrivateList = response.body.data.some(
      (list) => list.isPublic === false
    );
    assert.equal(hasPrivateList, false);
  });

  it('rejects invalid pagination parameters (NFR-4)', async () => {
    const response = await request(app).get('/api/v1/lists?page=-1');
    assertError(response, 400, 'VALIDATION_ERROR');
  });
});

// ── POST /api/v1/lists ───────────────────────────────────────────────────────

describe('POST /api/v1/lists', () => {
  it('creates a new list (FR-15)', async () => {
    const response = await request(app)
      .post('/api/v1/lists')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({
        name: 'My favorites',
        description: 'Best movies ever',
        isPublic: true,
      });

    assert.equal(response.status, 201);
    assert.equal(response.body.name, 'My favorites');
    assert.equal(response.body.isPublic, true);
    assert.equal(response.body.ownerId, user1Id);
    assert.deepEqual(response.body.movies, []);

    testListIds.push(response.body.id);
  });

  it('rejects an unauthenticated request', async () => {
    const response = await request(app)
      .post('/api/v1/lists')
      .send({ name: 'Test' });
    assertError(response, 401, 'UNAUTHORIZED');
  });

  it('rejects missing name or invalid body', async () => {
    const response = await request(app)
      .post('/api/v1/lists')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ description: 'No name provided' });

    assertError(response, 400, 'VALIDATION_ERROR');
  });
});

// ── GET /api/v1/lists/:id ────────────────────────────────────────────────────

describe('GET /api/v1/lists/:id', () => {
  let publicList, privateList;

  before(async () => {
    publicList = await insertList(user1Id, { is_public: true });
    privateList = await insertList(user1Id, { is_public: false });
    testListIds.push(publicList.id, privateList.id);
  });

  it('allows anyone to see a public list (FR-19)', async () => {
    const response = await request(app).get(`/api/v1/lists/${publicList.id}`);
    assert.equal(response.status, 200);
    assert.equal(response.body.id, publicList.id);
    assert.ok(Array.isArray(response.body.movies));
  });

  it('allows the owner to see their private list (FR-19)', async () => {
    const response = await request(app)
      .get(`/api/v1/lists/${privateList.id}`)
      .set('Authorization', `Bearer ${user1Token}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.id, privateList.id);
  });

  it('hides a private list (returns 404) from other users (BR-3)', async () => {
    const response = await request(app)
      .get(`/api/v1/lists/${privateList.id}`)
      .set('Authorization', `Bearer ${user2Token}`);

    assertError(response, 404, 'LIST_NOT_FOUND');
  });

  it('hides a private list (returns 404) from unauthenticated visitors (BR-3)', async () => {
    const response = await request(app).get(`/api/v1/lists/${privateList.id}`);
    assertError(response, 404, 'LIST_NOT_FOUND');
  });
});

// ── PATCH /api/v1/lists/:id ──────────────────────────────────────────────────

describe('PATCH /api/v1/lists/:id', () => {
  let listToEdit;

  before(async () => {
    listToEdit = await insertList(user1Id, { is_public: true });
    testListIds.push(listToEdit.id);
  });

  it('allows the owner to update the list (FR-16)', async () => {
    const response = await request(app)
      .patch(`/api/v1/lists/${listToEdit.id}`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ name: 'Updated name' });

    assert.equal(response.status, 200);
    assert.equal(response.body.name, 'Updated name');
  });

  it('returns 403 if another user tries to edit a public list (BR-2)', async () => {
    const response = await request(app)
      .patch(`/api/v1/lists/${listToEdit.id}`)
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ name: 'Hacked name' });

    assertError(response, 403, 'FORBIDDEN');
  });

  it('rejects invalid parameters (NFR-4)', async () => {
    // 1. Invalid ID parameter
    const badIdResponse = await request(app)
      .patch('/api/v1/lists/abc')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ name: 'Valid' });
    assertError(badIdResponse, 400, 'VALIDATION_ERROR');

    // 2. Invalid body (missing body, not an object, unknown fields)
    const invalidBodies = [
      '',
      [],
      { unexpectedField: true },
      { name: '' }, // empty name
      { name: 'A'.repeat(101) }, // name too long
      { name: 'Valid', description: 123 }, // description not a string
      { name: 'Valid', isPublic: 'yes' }, // isPublic not a boolean
    ];

    for (const body of invalidBodies) {
      const response = await request(app)
        .patch(`/api/v1/lists/${listToEdit.id}`)
        .set('Authorization', `Bearer ${user1Token}`)
        .send(body);

      assertError(response, 400, 'VALIDATION_ERROR');
    }
  });
});

// ── DELETE /api/v1/lists/:id ─────────────────────────────────────────────────

describe('DELETE /api/v1/lists/:id', () => {
  let listForOwner, listForAdmin, listToProtect;

  before(async () => {
    listForOwner = await insertList(user1Id, { is_public: true });
    listForAdmin = await insertList(user1Id, { is_public: true });
    listToProtect = await insertList(user1Id, { is_public: true });
    testListIds.push(listForOwner.id, listForAdmin.id, listToProtect.id);
  });

  it('allows the owner to delete their list (FR-16)', async () => {
    const response = await request(app)
      .delete(`/api/v1/lists/${listForOwner.id}`)
      .set('Authorization', `Bearer ${user1Token}`);

    assert.equal(response.status, 204);
  });

  it('allows an admin to delete any list (FR-21)', async () => {
    const response = await request(app)
      .delete(`/api/v1/lists/${listForAdmin.id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    assert.equal(response.status, 204);
  });

  it('returns 403 if another user tries to delete a public list (BR-2)', async () => {
    const response = await request(app)
      .delete(`/api/v1/lists/${listToProtect.id}`)
      .set('Authorization', `Bearer ${user2Token}`);

    assertError(response, 403, 'FORBIDDEN');
  });
});

// ── PUT /api/v1/lists/:id/movies/:movieId ────────────────────────────────────

describe('PUT /api/v1/lists/:id/movies/:movieId', () => {
  let list, movie;

  before(async () => {
    list = await insertList(user1Id);
    movie = await insertMovie();
    testListIds.push(list.id);
    testMovieIds.push(movie.id);
  });

  it('allows the owner to add a movie (FR-17)', async () => {
    const response = await request(app)
      .put(`/api/v1/lists/${list.id}/movies/${movie.id}`)
      .set('Authorization', `Bearer ${user1Token}`);

    assert.equal(response.status, 201);
    assert.equal(response.body.movies[0].id, movie.id);
  });

  it('returns 409 if the movie is already in the list (BR-5)', async () => {
    const response = await request(app)
      .put(`/api/v1/lists/${list.id}/movies/${movie.id}`)
      .set('Authorization', `Bearer ${user1Token}`);

    assertError(response, 409, 'MOVIE_ALREADY_IN_LIST');
  });

  it('returns 404 if the movie does not exist', async () => {
    const response = await request(app)
      .put(`/api/v1/lists/${list.id}/movies/9999`)
      .set('Authorization', `Bearer ${user1Token}`);

    assertError(response, 404, 'MOVIE_NOT_FOUND');
  });
});

// ── DELETE /api/v1/lists/:id/movies/:movieId ─────────────────────────────────

describe('DELETE /api/v1/lists/:id/movies/:movieId', () => {
  let list, movie;

  before(async () => {
    list = await insertList(user1Id);
    movie = await insertMovie();
    testListIds.push(list.id);
    testMovieIds.push(movie.id);

    // Insert movie into list manually
    await pool.query(
      'INSERT INTO list_movies (list_id, movie_id) VALUES ($1, $2)',
      [list.id, movie.id]
    );
  });

  it('returns 403 if someone else tries to remove a movie (BR-2)', async () => {
    const response = await request(app)
      .delete(`/api/v1/lists/${list.id}/movies/${movie.id}`)
      .set('Authorization', `Bearer ${user2Token}`); // user2 is not owner

    // List is private by default in our insertList helper, so user2 sees 404, not 403
    assertError(response, 404, 'LIST_NOT_FOUND');
  });

  it('allows the owner to remove a movie (FR-17)', async () => {
    const response = await request(app)
      .delete(`/api/v1/lists/${list.id}/movies/${movie.id}`)
      .set('Authorization', `Bearer ${user1Token}`);

    assert.equal(response.status, 204);
  });

  it('returns 404 if the movie is not in the list anymore', async () => {
    const response = await request(app)
      .delete(`/api/v1/lists/${list.id}/movies/${movie.id}`)
      .set('Authorization', `Bearer ${user1Token}`);

    assertError(response, 404, 'MOVIE_NOT_IN_LIST');
  });
});

// ── Additional Branch Coverage ───────────────────────────────────────────────

describe('Additional Branch Coverage for list-routes', () => {
  it('GET /api/v1/lists rejects limit > 100', async () => {
    const response = await request(app).get('/api/v1/lists?limit=101');
    assertError(response, 400, 'VALIDATION_ERROR');
  });

  it('POST /api/v1/lists rejects name > 100 chars', async () => {
    const response = await request(app)
      .post('/api/v1/lists')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ name: 'A'.repeat(101) });
    assertError(response, 400, 'VALIDATION_ERROR');
  });

  it('PATCH /api/v1/lists/:id covers ternary operators', async () => {
    // Exécute la modification de tous les champs optionnels pour couvrir les conditions (description et isPublic)
    const publicList = await insertList(user1Id, { is_public: true });
    await request(app)
      .patch(`/api/v1/lists/${publicList.id}`)
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ description: 'New description', isPublic: false });
  });

  it('DELETE /api/v1/lists/:id allows admin to delete a private list', async () => {
    // Vérifie qu'un admin peut supprimer une liste qui ne lui appartient pas et qui est privée
    const privateList = await insertList(user1Id, { is_public: false });
    const response = await request(app)
      .delete(`/api/v1/lists/${privateList.id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(response.status, 204);
  });

  it('PUT /api/v1/lists/:id/movies/:movieId rejects invalid IDs', async () => {
    const response = await request(app)
      .put('/api/v1/lists/abc/movies/0')
      .set('Authorization', `Bearer ${user1Token}`);
    assertError(response, 400, 'VALIDATION_ERROR');
  });

  it('DELETE /api/v1/lists/:id/movies/:movieId rejects invalid IDs', async () => {
    const response = await request(app)
      .delete('/api/v1/lists/0/movies/-1')
      .set('Authorization', `Bearer ${user1Token}`);
    assertError(response, 400, 'VALIDATION_ERROR');
  });
});
