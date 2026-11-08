import assert from 'node:assert/strict';
import request from 'supertest';
import { after, before, beforeEach, describe, it } from 'mocha';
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
 * Admins can only be created this way (NFR-7).
 *
 * @param {'user'|'admin'} role
 * @returns {Promise<{ id: number, token: string }>}
 */
async function createUserAndLogin(role) {
  const suffix = uniqueSuffix();
  const email = `${role}${suffix}@example.test`;
  const password = 'test-password-123';
  const passwordHash = await hashPassword(password);

  const result = await pool.query(
    `INSERT INTO users (username, email, password_hash, role)
     VALUES ($1, $2, $3, $4)
     RETURNING id`,
    [`${role}${suffix}`, email, passwordHash, role]
  );

  const response = await request(app)
    .post('/api/v1/auth/login')
    .send({ login: email, password });

  assert.equal(response.status, 200, JSON.stringify(response.body));

  return { id: result.rows[0].id, token: response.body.token };
}

/**
 * Creates a movie directly in the database, bypassing the API.
 *
 * @returns {Promise<number>} the id of the new movie
 */
async function insertMovie() {
  const result = await pool.query(
    `INSERT INTO movies (title, year, genres, director, synopsis)
     VALUES ($1, 2000, ARRAY['Drama'], 'Test Director', 'A test synopsis.')
     RETURNING id`,
    [`Review Test Movie ${uniqueSuffix()}`]
  );

  return result.rows[0].id;
}

/**
 * Posts a review through the API and returns it.
 *
 * @param {string} token
 * @param {number} movieId
 * @param {object} body
 * @returns {Promise<object>} the created review
 */
async function postReview(token, movieId, body) {
  const response = await request(app)
    .post(`/api/v1/movies/${movieId}/reviews`)
    .set('Authorization', `Bearer ${token}`)
    .send(body);

  assert.equal(response.status, 201, JSON.stringify(response.body));

  return response.body;
}

/**
 * Returns the ids of the reviews in a paginated response, in order.
 *
 * @param {object} response
 * @returns {number[]}
 */
function reviewIdsOf(response) {
  return response.body.data.map((review) => review.id);
}

// The hooks live inside this describe block, so that the cleanup runs
// before auth.test.js closes the pool.
describe('Reviews', () => {
  const userIds = [];
  const movieIds = [];

  let author;
  let otherUser;
  let admin;

  async function newUser(role = 'user') {
    const user = await createUserAndLogin(role);
    userIds.push(user.id);
    return user;
  }

  async function newMovie() {
    const id = await insertMovie();
    movieIds.push(id);
    return id;
  }

  before(async () => {
    author = await newUser();
    otherUser = await newUser();
    admin = await newUser('admin');
  });

  after(async () => {
    // Deleting the movies and users also deletes their reviews (cascade).
    await pool.query('DELETE FROM movies WHERE id = ANY($1::int[])', [
      movieIds,
    ]);
    await pool.query('DELETE FROM users WHERE id = ANY($1::int[])', [userIds]);
  });

  // ── GET /api/v1/reviews/:id ─────────────────────────────────────────────────

  describe('GET /api/v1/reviews/:id', () => {
    it('returns the review', async () => {
      const movieId = await newMovie();
      const review = await postReview(author.token, movieId, {
        rating: 4.5,
        text: 'Great film.',
        watchedOn: '2024-01-01',
      });

      const response = await request(app).get(`/api/v1/reviews/${review.id}`);

      assert.equal(response.status, 200);
      assert.deepEqual(response.body, review);
    });

    it('returns 404 for an unknown review id', async () => {
      const response = await request(app).get('/api/v1/reviews/2147483647');

      assertError(response, 404, 'REVIEW_NOT_FOUND');
    });

    it('rejects invalid ids (NFR-4)', async () => {
      const invalidIds = ['abc', '0', '-1', '1.5', '2147483648'];

      for (const id of invalidIds) {
        const response = await request(app).get(`/api/v1/reviews/${id}`);
        assertError(response, 400, 'VALIDATION_ERROR');
      }
    });
  });

  // ── PATCH /api/v1/reviews/:id ───────────────────────────────────────────────

  describe('PATCH /api/v1/reviews/:id', () => {
    let movieId;
    let review;

    beforeEach(async () => {
      movieId = await newMovie();
      review = await postReview(author.token, movieId, {
        rating: 3,
        text: 'First impression.',
        watchedOn: '2024-01-01',
      });
    });

    it('changes only the fields sent (FR-12)', async () => {
      const response = await request(app)
        .patch(`/api/v1/reviews/${review.id}`)
        .set('Authorization', `Bearer ${author.token}`)
        .send({ rating: 4.5 });

      assert.equal(response.status, 200);
      assert.equal(response.body.id, review.id);
      assert.equal(response.body.rating, 4.5);
      assert.equal(response.body.text, 'First impression.');
      assert.equal(response.body.watchedOn, '2024-01-01');
    });

    it('clears text and watchedOn when they are sent as null', async () => {
      const response = await request(app)
        .patch(`/api/v1/reviews/${review.id}`)
        .set('Authorization', `Bearer ${author.token}`)
        .send({ text: null, watchedOn: null });

      assert.equal(response.status, 200);
      assert.equal(response.body.rating, 3);
      assert.equal(response.body.text, null);
      assert.equal(response.body.watchedOn, null);
    });

    it("updates the movie's averageRating (BR-6)", async () => {
      await postReview(otherUser.token, movieId, { rating: 4 });

      const patch = await request(app)
        .patch(`/api/v1/reviews/${review.id}`)
        .set('Authorization', `Bearer ${author.token}`)
        .send({ rating: 1 });

      assert.equal(patch.status, 200);

      const response = await request(app).get(`/api/v1/movies/${movieId}`);

      assert.equal(response.body.reviewCount, 2);
      // pg returns NUMERIC values as strings, so compare the value, not the type.
      assert.equal(Number(response.body.averageRating), 2.5);
    });

    it('rejects invalid bodies (NFR-4)', async () => {
      const invalidBodies = [
        { rating: 7 },
        { rating: 4.25 },
        { text: 42 },
        { text: 'a'.repeat(5001) },
        { watchedOn: '2024-02-30' },
        { watchedOn: 'yesterday' },
        { userId: otherUser.id },
        [{ rating: 4 }],
      ];

      for (const body of invalidBodies) {
        const response = await request(app)
          .patch(`/api/v1/reviews/${review.id}`)
          .set('Authorization', `Bearer ${author.token}`)
          .send(body);

        assertError(response, 400, 'VALIDATION_ERROR');
      }
    });

    it('rejects a request without a body (NFR-4)', async () => {
      const response = await request(app)
        .patch(`/api/v1/reviews/${review.id}`)
        .set('Authorization', `Bearer ${author.token}`);

      assertError(response, 400, 'VALIDATION_ERROR');
    });

    it('rejects a request without a token (NFR-3)', async () => {
      const response = await request(app)
        .patch(`/api/v1/reviews/${review.id}`)
        .send({ rating: 4 });

      assertError(response, 401, 'UNAUTHORIZED');
    });

    it('forbids another user from editing the review (BR-2)', async () => {
      const response = await request(app)
        .patch(`/api/v1/reviews/${review.id}`)
        .set('Authorization', `Bearer ${otherUser.token}`)
        .send({ rating: 1 });

      assertError(response, 403, 'FORBIDDEN');
    });

    it('forbids an admin from editing a review they did not write (BR-2)', async () => {
      const response = await request(app)
        .patch(`/api/v1/reviews/${review.id}`)
        .set('Authorization', `Bearer ${admin.token}`)
        .send({ rating: 1 });

      assertError(response, 403, 'FORBIDDEN');
    });

    it('returns 404 for an unknown review id', async () => {
      const response = await request(app)
        .patch('/api/v1/reviews/2147483647')
        .set('Authorization', `Bearer ${author.token}`)
        .send({ rating: 4 });

      assertError(response, 404, 'REVIEW_NOT_FOUND');
    });
  });

  // ── DELETE /api/v1/reviews/:id ──────────────────────────────────────────────

  describe('DELETE /api/v1/reviews/:id', () => {
    let review;

    beforeEach(async () => {
      const movieId = await newMovie();
      review = await postReview(author.token, movieId, { rating: 2.5 });
    });

    it('lets the author delete the review (FR-12)', async () => {
      const response = await request(app)
        .delete(`/api/v1/reviews/${review.id}`)
        .set('Authorization', `Bearer ${author.token}`);

      assert.equal(response.status, 204);

      const lookup = await request(app).get(`/api/v1/reviews/${review.id}`);
      assertError(lookup, 404, 'REVIEW_NOT_FOUND');
    });

    it('lets an admin delete any review (FR-14)', async () => {
      const response = await request(app)
        .delete(`/api/v1/reviews/${review.id}`)
        .set('Authorization', `Bearer ${admin.token}`);

      assert.equal(response.status, 204);
    });

    it('forbids another user from deleting the review (BR-2)', async () => {
      const response = await request(app)
        .delete(`/api/v1/reviews/${review.id}`)
        .set('Authorization', `Bearer ${otherUser.token}`);

      assertError(response, 403, 'FORBIDDEN');

      const lookup = await request(app).get(`/api/v1/reviews/${review.id}`);
      assert.equal(lookup.status, 200);
    });

    it('rejects a request without a token (NFR-3)', async () => {
      const response = await request(app).delete(
        `/api/v1/reviews/${review.id}`
      );

      assertError(response, 401, 'UNAUTHORIZED');
    });

    it('returns 404 for an unknown review id', async () => {
      const response = await request(app)
        .delete('/api/v1/reviews/2147483647')
        .set('Authorization', `Bearer ${author.token}`);

      assertError(response, 404, 'REVIEW_NOT_FOUND');
    });

    it('rejects an invalid id (NFR-4)', async () => {
      const response = await request(app)
        .delete('/api/v1/reviews/abc')
        .set('Authorization', `Bearer ${author.token}`);

      assertError(response, 400, 'VALIDATION_ERROR');
    });
  });

  // ── GET /api/v1/users/:id/reviews ───────────────────────────────────────────

  describe('GET /api/v1/users/:id/reviews', () => {
    let reviewer;
    const reviewIds = [];

    before(async () => {
      reviewer = await newUser();

      for (const rating of [2, 3.5, 5]) {
        const movieId = await newMovie();
        const review = await postReview(reviewer.token, movieId, { rating });
        reviewIds.push(review.id);
      }
    });

    it('returns the reviews written by the user, newest first (FR-13)', async () => {
      const response = await request(app).get(
        `/api/v1/users/${reviewer.id}/reviews`
      );

      assert.equal(response.status, 200);
      assert.equal(response.body.page, 1);
      assert.equal(response.body.limit, 20);
      assert.equal(response.body.total, 3);
      assert.deepEqual(reviewIdsOf(response), [...reviewIds].reverse());
    });

    it('respects the page and limit parameters (NFR-10)', async () => {
      const response = await request(app).get(
        `/api/v1/users/${reviewer.id}/reviews?page=2&limit=2`
      );

      assert.equal(response.status, 200);
      assert.equal(response.body.page, 2);
      assert.equal(response.body.limit, 2);
      assert.equal(response.body.total, 3);
      assert.deepEqual(reviewIdsOf(response), [reviewIds[0]]);
    });

    it('returns an empty page for a user without reviews', async () => {
      const newcomer = await newUser();

      const response = await request(app).get(
        `/api/v1/users/${newcomer.id}/reviews`
      );

      assert.equal(response.status, 200);
      assert.deepEqual(response.body.data, []);
      assert.equal(response.body.total, 0);
    });

    it('returns 404 for an unknown user id', async () => {
      const response = await request(app).get(
        '/api/v1/users/2147483647/reviews'
      );

      assertError(response, 404, 'USER_NOT_FOUND');
    });

    it('rejects invalid ids and pagination parameters (NFR-4)', async () => {
      const invalidPaths = [
        '/api/v1/users/abc/reviews',
        '/api/v1/users/0/reviews',
        `/api/v1/users/${reviewer.id}/reviews?page=0`,
        `/api/v1/users/${reviewer.id}/reviews?limit=0`,
        `/api/v1/users/${reviewer.id}/reviews?limit=101`,
        `/api/v1/users/${reviewer.id}/reviews?page=abc`,
      ];

      for (const path of invalidPaths) {
        const response = await request(app).get(path);
        assertError(response, 400, 'VALIDATION_ERROR');
      }
    });
  });

  // ── POST /api/v1/movies/:id/reviews ─────────────────────────────────────────

  describe('POST /api/v1/movies/:id/reviews', () => {
    it('rejects a watchedOn that is not a real date (NFR-4)', async () => {
      const movieId = await newMovie();

      for (const watchedOn of ['2024-02-30', '01/02/2024', 20240101]) {
        const response = await request(app)
          .post(`/api/v1/movies/${movieId}/reviews`)
          .set('Authorization', `Bearer ${author.token}`)
          .send({ rating: 4, watchedOn });

        assertError(response, 400, 'VALIDATION_ERROR');
      }
    });
  });
});
