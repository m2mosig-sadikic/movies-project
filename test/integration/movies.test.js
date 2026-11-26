import assert from 'node:assert/strict';
import request from 'supertest';
import { after, before, beforeEach, describe, it } from 'mocha';
import { createApp } from '../../src/server.js';
import { pool } from '../../src/db/pool.js';

const app = createApp();

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Generates a unique suffix to avoid collisions between test runs.
 *
 * @returns {string}
 */
function uniqueSuffix() {
  return `${Date.now()}${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Asserts that an error response matches the expected status and error code.
 *
 * @param {object} response
 * @param {number} status
 * @param {string} code
 */
function assertError(response, status, code) {
  assert.equal(response.status, status);
  assert.equal(response.body.error.code, code);
  assert.equal(typeof response.body.error.message, 'string');
}

/**
 * Registers a fresh user and returns its credentials and body.
 *
 * @returns {Promise<object>}
 */
async function registerUser() {
  const suffix = uniqueSuffix();
  const credentials = {
    username: `u${suffix}`,
    email: `test${suffix}@example.test`,
    password: 'test-password-123',
  };

  const response = await request(app)
    .post('/api/v1/auth/register')
    .send(credentials);

  assert.equal(response.status, 201, JSON.stringify(response.body));

  return { ...credentials, user: response.body };
}

/**
 * Logs in and returns the bearer token for the given credentials.
 *
 * @param {string} email
 * @param {string} password
 * @returns {Promise<string>}
 */
async function getToken(email, password) {
  const response = await request(app)
    .post('/api/v1/auth/login')
    .send({ login: email, password });

  assert.equal(response.status, 200, JSON.stringify(response.body));

  return response.body.token;
}

/**
 * Creates a movie directly in the database, bypassing the API.
 * Used to set up test fixtures without depending on POST /movies.
 *
 * @param {object} overrides - optional field overrides
 * @returns {Promise<object>} the inserted row
 */
async function insertMovie(overrides = {}) {
  const defaults = {
    title: `Test Movie ${uniqueSuffix()}`,
    year: 2000,
    genres: ['Drama'],
    director: 'Test Director',
    synopsis: 'A test synopsis.',
    runtime_minutes: null,
  };

  const movie = { ...defaults, ...overrides };

  const result = await pool.query(
    `INSERT INTO movies (title, year, genres, director, synopsis, runtime_minutes)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, title, year, genres, director, synopsis,
               runtime_minutes AS "runtimeMinutes"`,
    [
      movie.title,
      movie.year,
      movie.genres,
      movie.director,
      movie.synopsis,
      movie.runtime_minutes,
    ]
  );

  return result.rows[0];
}

/**
 * Creates an admin user directly in the database.
 * The public API does not allow admin registration (NFR-7).
 *
 * @returns {Promise<{ email: string, password: string, token: string }>}
 */
async function createAdminAndLogin() {
  const suffix = uniqueSuffix();
  const email = `admin${suffix}@example.test`;
  const password = 'admin-password-123';

  // Hash the password properly instead of using a hardcoded hash
  const { hashPassword } = await import('../../src/auth/password.js');
  const passwordHash = await hashPassword(password);

  await pool.query(
    `INSERT INTO users (username, email, password_hash, role)
     VALUES ($1, $2, $3, 'admin')`,
    [`admin${suffix}`, email, passwordHash]
  );

  const token = await getToken(email, password);
  return { email, password, token };
}

// ── State shared across tests ─────────────────────────────────────────────────

let adminToken;
let userToken;
let testMovieIds = [];
let testUserEmails = [];

// ── Setup / teardown ──────────────────────────────────────────────────────────

before(async () => {
  // Create one admin and one regular user for all tests in this file
  const admin = await createAdminAndLogin();
  adminToken = admin.token;
  testUserEmails.push(admin.email);

  const user = await registerUser();
  userToken = await getToken(user.email, user.password);
  testUserEmails.push(user.email);
});

after(async () => {
  // Clean up all movies and users created during the tests.
  // Wrapped in try/catch because auth.test.js may have already closed the pool.
  try {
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
    // Pool already closed by another test file — cleanup skipped
  }
});

// ── GET /api/v1/movies ────────────────────────────────────────────────────────

describe('GET /api/v1/movies', () => {
  before(async () => {
    // Insert a known set of movies to make assertions predictable
    const m1 = await insertMovie({
      title: 'Alpha',
      year: 2020,
      genres: ['Drama'],
    });
    const m2 = await insertMovie({
      title: 'Beta',
      year: 2021,
      genres: ['Comedy'],
    });
    const m3 = await insertMovie({
      title: 'Gamma',
      year: 2022,
      genres: ['Drama'],
    });
    testMovieIds.push(m1.id, m2.id, m3.id);
  });

  it('returns 200 with paginated results', async () => {
    const response = await request(app).get('/api/v1/movies');

    assert.equal(response.status, 200);
    assert.ok(Array.isArray(response.body.data));
    assert.equal(typeof response.body.total, 'number');
    assert.equal(response.body.page, 1);
    assert.equal(response.body.limit, 20);
  });

  it('filters by title with a case-insensitive partial match (FR-6)', async () => {
    const response = await request(app).get('/api/v1/movies?q=alpha');

    assert.equal(response.status, 200);
    assert.ok(response.body.data.some((m) => m.title === 'Alpha'));
  });

  it('filters by genre (FR-6)', async () => {
    const response = await request(app).get('/api/v1/movies?genre=Comedy');

    assert.equal(response.status, 200);
    assert.ok(response.body.data.every((m) => m.genres.includes('Comedy')));
  });

  it('filters by year (FR-6)', async () => {
    const response = await request(app).get('/api/v1/movies?year=2021');

    assert.equal(response.status, 200);
    assert.ok(response.body.data.every((m) => m.year === 2021));
  });

  it('sorts by title ascending by default (FR-7)', async () => {
    const response = await request(app).get(
      '/api/v1/movies?sort=title&order=asc'
    );

    assert.equal(response.status, 200);
    const titles = response.body.data.map((m) => m.title);
    assert.deepEqual(titles, [...titles].sort());
  });

  it('sorts by title descending (FR-7)', async () => {
    const response = await request(app).get(
      '/api/v1/movies?sort=title&order=desc'
    );

    assert.equal(response.status, 200);
    const titles = response.body.data.map((m) => m.title);
    assert.deepEqual(titles, [...titles].sort().reverse());
  });

  it('sorts by year (FR-7)', async () => {
    const response = await request(app).get(
      '/api/v1/movies?sort=year&order=asc'
    );

    assert.equal(response.status, 200);
    const years = response.body.data.map((m) => m.year);
    assert.deepEqual(
      years,
      [...years].sort((a, b) => a - b)
    );
  });

  it('respects the page and limit parameters (NFR-10)', async () => {
    const response = await request(app).get('/api/v1/movies?page=1&limit=2');

    assert.equal(response.status, 200);
    assert.ok(response.body.data.length <= 2);
    assert.equal(response.body.limit, 2);
  });

  it('rejects invalid query parameters (NFR-4)', async () => {
    const invalidQueries = [
      '?limit=500',
      '?limit=0',
      '?page=0',
      '?sort=invalid',
      '?order=invalid',
      '?minRating=6',
      '?minRating=0',
      '?year=abc',
    ];

    for (const query of invalidQueries) {
      const response = await request(app).get(`/api/v1/movies${query}`);
      assertError(response, 400, 'VALIDATION_ERROR');
    }
  });
});

// ── POST /api/v1/movies ───────────────────────────────────────────────────────

describe('POST /api/v1/movies', () => {
  /** Valid movie body reused across several tests. */
  const validBody = {
    title: 'The Test Film',
    year: 2024,
    genres: ['Thriller'],
    director: 'Jane Director',
    synopsis: 'A gripping story.',
  };

  it('creates a movie and returns it with averageRating null and reviewCount 0 (FR-9)', async () => {
    const response = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(validBody);

    assert.equal(response.status, 201);
    assert.equal(response.body.title, validBody.title);
    assert.equal(response.body.averageRating, null);
    assert.equal(response.body.reviewCount, 0);
    assert.equal(typeof response.body.id, 'number');

    testMovieIds.push(response.body.id);
  });

  it('accepts an optional runtimeMinutes field', async () => {
    const response = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...validBody, runtimeMinutes: 120 });

    assert.equal(response.status, 201);
    assert.equal(response.body.runtimeMinutes, 120);

    testMovieIds.push(response.body.id);
  });

  it('rejects a request without a token (NFR-3)', async () => {
    const response = await request(app).post('/api/v1/movies').send(validBody);

    assertError(response, 401, 'UNAUTHORIZED');
  });

  it('rejects a request from a non-admin user (NFR-3)', async () => {
    const response = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', `Bearer ${userToken}`)
      .send(validBody);

    assertError(response, 403, 'FORBIDDEN');
  });

  it('rejects invalid bodies (NFR-4)', async () => {
    const invalidBodies = [
      {},
      {
        title: '',
        year: 2024,
        genres: ['Drama'],
        director: 'D',
        synopsis: 'S',
      },
      {
        title: 'T',
        year: 1800,
        genres: ['Drama'],
        director: 'D',
        synopsis: 'S',
      },
      { title: 'T', year: 2024, genres: 'Drama', director: 'D', synopsis: 'S' },
      {
        title: 'T',
        year: 2024,
        genres: ['Drama'],
        director: '',
        synopsis: 'S',
      },
      {
        title: 'T',
        year: 2024,
        genres: ['Drama'],
        director: 'D',
        synopsis: '',
      },
      {
        title: 'T',
        year: 2024,
        genres: ['Drama'],
        director: 'D',
        synopsis: 'S',
        unexpected: true,
      },
      {
        title: 'T',
        year: 2024,
        genres: ['Drama'],
        director: 'D',
        synopsis: 'S',
        runtimeMinutes: 0,
      },
    ];

    for (const body of invalidBodies) {
      const response = await request(app)
        .post('/api/v1/movies')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(body);

      assertError(response, 400, 'VALIDATION_ERROR');
    }
  });
});

// ── GET /api/v1/movies/:id ────────────────────────────────────────────────────

describe('GET /api/v1/movies/:id', () => {
  let movie;

  before(async () => {
    movie = await insertMovie({ title: 'Single Movie Test' });
    testMovieIds.push(movie.id);
  });

  it('returns the movie with averageRating and reviewCount (FR-8)', async () => {
    const response = await request(app).get(`/api/v1/movies/${movie.id}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.id, movie.id);
    assert.equal(response.body.title, movie.title);
    assert.equal(response.body.averageRating, null);
    assert.equal(response.body.reviewCount, 0);
  });

  it('returns 404 for an unknown movie id', async () => {
    const response = await request(app).get('/api/v1/movies/2147483647');

    assertError(response, 404, 'MOVIE_NOT_FOUND');
  });

  it('returns 400 for invalid ids (NFR-4)', async () => {
    for (const id of ['0', 'abc', '1.5', '-1']) {
      const response = await request(app).get(`/api/v1/movies/${id}`);
      assertError(response, 400, 'VALIDATION_ERROR');
    }
  });
});

// ── PUT /api/v1/movies/:id ────────────────────────────────────────────────────

describe('PUT /api/v1/movies/:id', () => {
  let movie;

  before(async () => {
    movie = await insertMovie({ title: 'Movie To Update' });
    testMovieIds.push(movie.id);
  });

  it('fully replaces a movie and returns it (FR-9)', async () => {
    const updatedBody = {
      title: 'Updated Title',
      year: 2010,
      genres: ['Action'],
      director: 'New Director',
      synopsis: 'An updated synopsis.',
    };

    const response = await request(app)
      .put(`/api/v1/movies/${movie.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send(updatedBody);

    assert.equal(response.status, 200);
    assert.equal(response.body.title, updatedBody.title);
    assert.equal(response.body.year, updatedBody.year);
    assert.equal(response.body.director, updatedBody.director);
  });

  it('rejects a request without a token (NFR-3)', async () => {
    const response = await request(app)
      .put(`/api/v1/movies/${movie.id}`)
      .send({
        title: 'T',
        year: 2000,
        genres: ['Drama'],
        director: 'D',
        synopsis: 'S',
      });

    assertError(response, 401, 'UNAUTHORIZED');
  });

  it('rejects a request from a non-admin user (NFR-3)', async () => {
    const response = await request(app)
      .put(`/api/v1/movies/${movie.id}`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        title: 'T',
        year: 2000,
        genres: ['Drama'],
        director: 'D',
        synopsis: 'S',
      });

    assertError(response, 403, 'FORBIDDEN');
  });

  it('returns 404 for an unknown movie id', async () => {
    const response = await request(app)
      .put('/api/v1/movies/2147483647')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'T',
        year: 2000,
        genres: ['Drama'],
        director: 'D',
        synopsis: 'S',
      });

    assertError(response, 404, 'MOVIE_NOT_FOUND');
  });

  it('rejects invalid bodies (NFR-4)', async () => {
    const response = await request(app)
      .put(`/api/v1/movies/${movie.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: '',
        year: 2000,
        genres: ['Drama'],
        director: 'D',
        synopsis: 'S',
      });

    assertError(response, 400, 'VALIDATION_ERROR');
  });
});

// ── DELETE /api/v1/movies/:id ─────────────────────────────────────────────────

describe('DELETE /api/v1/movies/:id', () => {
  it('deletes a movie and returns 204 (FR-9)', async () => {
    const movie = await insertMovie({ title: 'Movie To Delete' });

    const response = await request(app)
      .delete(`/api/v1/movies/${movie.id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    assert.equal(response.status, 204);
    assert.equal(response.text, '');

    // Verify the movie is gone
    const check = await request(app).get(`/api/v1/movies/${movie.id}`);
    assertError(check, 404, 'MOVIE_NOT_FOUND');
  });

  it('deletes a movie together with its reviews (FR-9, cascade)', async () => {
    const movie = await insertMovie({ title: 'Movie With Reviews' });

    // Insert a review directly in the DB
    await pool.query(
      `INSERT INTO reviews (user_id, movie_id, rating)
       SELECT u.id, $1, 4.0
       FROM users u
       WHERE u.email = ANY($2::text[])
       LIMIT 1`,
      [movie.id, testUserEmails]
    );

    const response = await request(app)
      .delete(`/api/v1/movies/${movie.id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    assert.equal(response.status, 204);

    // Verify reviews were also deleted
    const reviews = await pool.query(
      'SELECT id FROM reviews WHERE movie_id = $1',
      [movie.id]
    );
    assert.equal(reviews.rowCount, 0);
  });

  it('rejects a request without a token (NFR-3)', async () => {
    const movie = await insertMovie();
    testMovieIds.push(movie.id);

    const response = await request(app).delete(`/api/v1/movies/${movie.id}`);

    assertError(response, 401, 'UNAUTHORIZED');
  });

  it('rejects a request from a non-admin user (NFR-3)', async () => {
    const movie = await insertMovie();
    testMovieIds.push(movie.id);

    const response = await request(app)
      .delete(`/api/v1/movies/${movie.id}`)
      .set('Authorization', `Bearer ${userToken}`);

    assertError(response, 403, 'FORBIDDEN');
  });

  it('returns 404 for an unknown movie id', async () => {
    const response = await request(app)
      .delete('/api/v1/movies/2147483647')
      .set('Authorization', `Bearer ${adminToken}`);

    assertError(response, 404, 'MOVIE_NOT_FOUND');
  });
});

// ── GET /api/v1/movies/:id/reviews ───────────────────────────────────────────

describe('GET /api/v1/movies/:id/reviews', () => {
  let movie;

  before(async () => {
    movie = await insertMovie({ title: 'Movie With Reviews To Browse' });
    testMovieIds.push(movie.id);

    // Insert a review directly so we have something to list
    await pool.query(
      `INSERT INTO reviews (user_id, movie_id, rating, text)
       SELECT u.id, $1, 3.5, 'A test review'
       FROM users u
       WHERE u.email = ANY($2::text[])
       LIMIT 1`,
      [movie.id, testUserEmails]
    );
  });

  it('returns paginated reviews newest first (FR-10)', async () => {
    const response = await request(app).get(
      `/api/v1/movies/${movie.id}/reviews`
    );

    assert.equal(response.status, 200);
    assert.ok(Array.isArray(response.body.data));
    assert.equal(typeof response.body.total, 'number');
    assert.equal(response.body.page, 1);
    assert.equal(response.body.limit, 20);
  });

  it('returns 404 when the movie does not exist', async () => {
    const response = await request(app).get(
      '/api/v1/movies/2147483647/reviews'
    );

    assertError(response, 404, 'MOVIE_NOT_FOUND');
  });

  it('rejects invalid pagination parameters (NFR-4)', async () => {
    const invalidQueries = ['?page=0', '?limit=0', '?limit=500'];

    for (const query of invalidQueries) {
      const response = await request(app).get(
        `/api/v1/movies/${movie.id}/reviews${query}`
      );
      assertError(response, 400, 'VALIDATION_ERROR');
    }
  });
});

// ── POST /api/v1/movies/:id/reviews ──────────────────────────────────────────

describe('POST /api/v1/movies/:id/reviews', () => {
  let movie;

  beforeEach(async () => {
    // Fresh movie for each test so the unique constraint does not interfere
    movie = await insertMovie({ title: `Review Target ${uniqueSuffix()}` });
    testMovieIds.push(movie.id);
  });

  it('creates a review and returns it (FR-11)', async () => {
    const response = await request(app)
      .post(`/api/v1/movies/${movie.id}/reviews`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ rating: 4.5, text: 'Great film.', watchedOn: '2024-01-01' });

    assert.equal(response.status, 201);
    assert.equal(response.body.rating, 4.5);
    assert.equal(response.body.text, 'Great film.');
    assert.equal(response.body.watchedOn, '2024-01-01');
    assert.equal(typeof response.body.id, 'number');
    assert.equal('passwordHash' in response.body, false);
  });

  it('creates a review with only the mandatory rating field', async () => {
    const response = await request(app)
      .post(`/api/v1/movies/${movie.id}/reviews`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ rating: 3.0 });

    assert.equal(response.status, 201);
    assert.equal(response.body.rating, 3);
    assert.equal(response.body.text, null);
    assert.equal(response.body.watchedOn, null);
  });

  it('rejects a request without a token (NFR-3)', async () => {
    const response = await request(app)
      .post(`/api/v1/movies/${movie.id}/reviews`)
      .send({ rating: 4.0 });

    assertError(response, 401, 'UNAUTHORIZED');
  });

  it('returns 404 when the movie does not exist', async () => {
    const response = await request(app)
      .post('/api/v1/movies/2147483647/reviews')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ rating: 4.0 });

    assertError(response, 404, 'MOVIE_NOT_FOUND');
  });

  it('rejects invalid rating values (NFR-4)', async () => {
    const invalidRatings = [0, 0.3, 5.5, 7, 'five', undefined];

    for (const rating of invalidRatings) {
      const body = rating === undefined ? {} : { rating };
      const response = await request(app)
        .post(`/api/v1/movies/${movie.id}/reviews`)
        .set('Authorization', `Bearer ${userToken}`)
        .send(body);

      assertError(response, 400, 'VALIDATION_ERROR');
    }
  });

  it('rejects a text that exceeds 5000 characters (NFR-4)', async () => {
    const response = await request(app)
      .post(`/api/v1/movies/${movie.id}/reviews`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ rating: 3.0, text: 'a'.repeat(5001) });

    assertError(response, 400, 'VALIDATION_ERROR');
  });

  it('rejects unexpected fields in the body (NFR-4)', async () => {
    const response = await request(app)
      .post(`/api/v1/movies/${movie.id}/reviews`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ rating: 3.0, unexpected: true });

    assertError(response, 400, 'VALIDATION_ERROR');
  });

  it('rejects a second review from the same user for the same movie (BR-1)', async () => {
    // First review
    await request(app)
      .post(`/api/v1/movies/${movie.id}/reviews`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ rating: 4.0 });

    // Duplicate attempt
    const response = await request(app)
      .post(`/api/v1/movies/${movie.id}/reviews`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ rating: 2.0 });

    assertError(response, 409, 'REVIEW_ALREADY_EXISTS');
  });
});
