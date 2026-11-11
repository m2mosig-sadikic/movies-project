import assert from 'node:assert/strict';
import request from 'supertest';
import { after, before, describe, it } from 'mocha';
import { createApp } from '../../src/server.js';
import { pool } from '../../src/db/pool.js';
import { hashPassword } from '../../src/auth/password.js';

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
 * Creates a user directly in the database and logs in through the API.
 *
 * @returns {Promise<{ id: number, token: string }>}
 */
async function createUserAndLogin() {
  const suffix = uniqueSuffix();
  const email = `user${suffix}@example.test`;
  const password = 'test-password-123';
  const passwordHash = await hashPassword(password);

  const result = await pool.query(
    `INSERT INTO users (username, email, password_hash)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [`user${suffix}`, email, passwordHash]
  );

  const response = await request(app)
    .post('/api/v1/auth/login')
    .send({ login: email, password });

  assert.equal(response.status, 200, JSON.stringify(response.body));

  return { id: result.rows[0].id, token: response.body.token };
}

/**
 * Creates a list directly in the database.
 *
 * @param {number} ownerId
 * @param {boolean} isPublic
 * @returns {Promise<number>} the id of the new list
 */
async function insertList(ownerId, isPublic) {
  const result = await pool.query(
    `INSERT INTO lists (owner_id, name, is_public)
     VALUES ($1, $2, $3)
     RETURNING id`,
    [ownerId, `Test List ${uniqueSuffix()}`, isPublic]
  );

  return result.rows[0].id;
}

/**
 * Returns the ids of the lists in a paginated response, in order.
 *
 * @param {object} response
 * @returns {number[]}
 */
function listIdsOf(response) {
  return response.body.data.map((list) => list.id);
}

// The hooks live inside this describe block, so that the cleanup runs
// before auth.test.js closes the pool.
describe('GET /api/v1/users/:id/lists', () => {
  const userIds = [];

  let owner;
  let stranger;
  let olderPublicId;
  let privateId;
  let newerPublicId;

  async function newUser() {
    const user = await createUserAndLogin();
    userIds.push(user.id);
    return user;
  }

  before(async () => {
    owner = await newUser();
    stranger = await newUser();

    // Created one after the other, so the newest is the last one.
    olderPublicId = await insertList(owner.id, true);
    privateId = await insertList(owner.id, false);
    newerPublicId = await insertList(owner.id, true);
  });

  after(async () => {
    // Deleting the users also deletes their lists (cascade).
    await pool.query('DELETE FROM users WHERE id = ANY($1::int[])', [userIds]);
  });

  it('returns only the public lists to a visitor, newest first (FR-20)', async () => {
    const response = await request(app).get(`/api/v1/users/${owner.id}/lists`);

    assert.equal(response.status, 200);
    assert.equal(response.body.page, 1);
    assert.equal(response.body.limit, 20);
    assert.equal(response.body.total, 2);
    assert.deepEqual(listIdsOf(response), [newerPublicId, olderPublicId]);
    assert.equal('movies' in response.body.data[0], false);
  });

  it('includes the private lists when the owner asks (FR-19, FR-20)', async () => {
    const response = await request(app)
      .get(`/api/v1/users/${owner.id}/lists`)
      .set('Authorization', `Bearer ${owner.token}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.total, 3);
    assert.deepEqual(listIdsOf(response), [
      newerPublicId,
      privateId,
      olderPublicId,
    ]);
  });

  it('hides the private lists from another user (BR-3)', async () => {
    const response = await request(app)
      .get(`/api/v1/users/${owner.id}/lists`)
      .set('Authorization', `Bearer ${stranger.token}`);

    assert.equal(response.status, 200);
    assert.deepEqual(listIdsOf(response), [newerPublicId, olderPublicId]);
  });

  it('treats a request with an invalid token as a visitor', async () => {
    const response = await request(app)
      .get(`/api/v1/users/${owner.id}/lists`)
      .set('Authorization', 'Bearer not-a-valid-token');

    assert.equal(response.status, 200);
    assert.deepEqual(listIdsOf(response), [newerPublicId, olderPublicId]);
  });

  it('respects the page and limit parameters (NFR-10)', async () => {
    const response = await request(app)
      .get(`/api/v1/users/${owner.id}/lists?page=2&limit=2`)
      .set('Authorization', `Bearer ${owner.token}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.page, 2);
    assert.equal(response.body.limit, 2);
    assert.equal(response.body.total, 3);
    assert.deepEqual(listIdsOf(response), [olderPublicId]);
  });

  it('returns an empty page for a user without lists', async () => {
    const response = await request(app).get(
      `/api/v1/users/${stranger.id}/lists`
    );

    assert.equal(response.status, 200);
    assert.deepEqual(response.body.data, []);
    assert.equal(response.body.total, 0);
  });

  it('returns 404 for an unknown user id', async () => {
    const response = await request(app).get('/api/v1/users/2147483647/lists');

    assertError(response, 404, 'USER_NOT_FOUND');
  });

  it('rejects invalid ids and pagination parameters (NFR-4)', async () => {
    const invalidPaths = [
      '/api/v1/users/abc/lists',
      '/api/v1/users/0/lists',
      `/api/v1/users/${owner.id}/lists?page=0`,
      `/api/v1/users/${owner.id}/lists?limit=101`,
    ];

    for (const path of invalidPaths) {
      const response = await request(app).get(path);
      assertError(response, 400, 'VALIDATION_ERROR');
    }
  });
});
