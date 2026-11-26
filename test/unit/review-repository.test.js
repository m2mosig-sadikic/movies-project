import assert from 'node:assert/strict';
import { describe, it } from 'mocha';
import esmock from 'esmock';

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Builds a mock pool that returns the given rows on the next query call.
 * Each entry in the queue is consumed in order — one per pool.query call.
 * Every call is also recorded, so that tests can check the SQL parameters.
 *
 * @param {Array<{ rows?: object[], rowCount?: number }>} queue
 * @returns {{ module: { pool: object }, queries: Array<{ text: string, params: unknown[] }> }}
 */
function mockPool(queue) {
  const results = [...queue];
  const queries = [];

  const pool = {
    query: async (text, params) => {
      queries.push({ text, params });
      const next = results.shift();
      return {
        rows: next.rows ?? [],
        rowCount: next.rowCount ?? next.rows?.length ?? 0,
      };
    },
  };

  return { module: { pool }, queries };
}

/**
 * Loads the review repository with a mock pool.
 *
 * @param {Array<{ rows?: object[], rowCount?: number }>} queue
 * @returns {Promise<object>} the repository functions and the recorded queries
 */
async function loadRepository(queue) {
  const mock = mockPool(queue);
  const repository = await esmock('../../src/reviews/review-repository.js', {
    '../../src/db/pool.js': mock.module,
  });

  return { ...repository, queries: mock.queries };
}

const review = {
  id: 1,
  userId: 7,
  movieId: 1,
  rating: 4.5,
  text: 'Great film.',
  watchedOn: '2024-01-01',
  createdAt: '2024-01-02T10:00:00Z',
  updatedAt: '2024-01-02T10:00:00Z',
};

// ── findReviewById ────────────────────────────────────────────────────────────

describe('findReviewById', () => {
  it('returns the review when found', async () => {
    const { findReviewById, queries } = await loadRepository([
      { rows: [review] },
    ]);

    const result = await findReviewById(1);

    assert.deepEqual(result, review);
    assert.deepEqual(queries[0].params, [1]);
  });

  it('returns null when the review does not exist', async () => {
    const { findReviewById } = await loadRepository([{ rows: [] }]);

    const result = await findReviewById(9999);
    assert.equal(result, null);
  });
});

// ── findReviewsByMovieId ──────────────────────────────────────────────────────

describe('findReviewsByMovieId', () => {
  it('returns paginated reviews with a total count', async () => {
    const reviews = [review];

    const { findReviewsByMovieId } = await loadRepository([
      { rows: [{ total: 1 }] },
      { rows: reviews },
    ]);

    const result = await findReviewsByMovieId(1, 1, 20);

    assert.equal(result.total, 1);
    assert.deepEqual(result.data, reviews);
  });

  it('returns an empty page when the movie has no reviews', async () => {
    const { findReviewsByMovieId } = await loadRepository([
      { rows: [{ total: 0 }] },
      { rows: [] },
    ]);

    const result = await findReviewsByMovieId(1, 1, 20);

    assert.equal(result.total, 0);
    assert.deepEqual(result.data, []);
  });

  it('filters on the movie and turns page and limit into LIMIT and OFFSET', async () => {
    const { findReviewsByMovieId, queries } = await loadRepository([
      { rows: [{ total: 45 }] },
      { rows: [] },
    ]);

    await findReviewsByMovieId(5, 3, 10);

    assert.match(queries[0].text, /WHERE movie_id = \$1/);
    assert.deepEqual(queries[0].params, [5]);
    assert.match(queries[1].text, /ORDER BY created_at DESC/);
    assert.deepEqual(queries[1].params, [5, 10, 20]);
  });
});

// ── findReviewsByUserId ───────────────────────────────────────────────────────

describe('findReviewsByUserId', () => {
  it('returns the reviews written by the user with a total count (FR-13)', async () => {
    const { findReviewsByUserId, queries } = await loadRepository([
      { rows: [{ total: 1 }] },
      { rows: [review] },
    ]);

    const result = await findReviewsByUserId(7, 1, 20);

    assert.equal(result.total, 1);
    assert.deepEqual(result.data, [review]);
    assert.match(queries[0].text, /WHERE user_id = \$1/);
    assert.deepEqual(queries[1].params, [7, 20, 0]);
  });
});

// ── createReview ──────────────────────────────────────────────────────────────

describe('createReview', () => {
  it('inserts a review and returns it', async () => {
    const created = { ...review, id: 10 };

    const { createReview } = await loadRepository([{ rows: [created] }]);

    const result = await createReview({
      userId: 7,
      movieId: 1,
      rating: 4.5,
      text: 'Great film.',
      watchedOn: '2024-01-01',
    });

    assert.deepEqual(result, created);
  });

  it('stores null for a missing text and watchedOn', async () => {
    const { createReview, queries } = await loadRepository([
      { rows: [review] },
    ]);

    await createReview({ userId: 7, movieId: 1, rating: 4 });

    assert.deepEqual(queries[0].params, [7, 1, 4, null, null]);
  });

  it('propagates the unique-constraint error when the user reviews the same movie twice (BR-1)', async () => {
    const { createReview } = await esmock(
      '../../src/reviews/review-repository.js',
      {
        '../../src/db/pool.js': {
          pool: {
            query: async () => {
              // Simulate PostgreSQL unique-violation (code 23505)
              const error = new Error('duplicate key value');
              error.code = '23505';
              throw error;
            },
          },
        },
      }
    );

    await assert.rejects(
      () => createReview({ userId: 7, movieId: 1, rating: 4.0 }),
      (error) => {
        assert.equal(error.code, '23505');
        return true;
      }
    );
  });
});

// ── updateReview ──────────────────────────────────────────────────────────────

describe('updateReview', () => {
  it('returns the updated review (FR-12)', async () => {
    const updated = { ...review, rating: 3.5, text: null };

    const { updateReview, queries } = await loadRepository([
      { rows: [updated] },
    ]);

    const result = await updateReview(1, {
      rating: 3.5,
      text: null,
      watchedOn: '2024-01-01',
    });

    assert.deepEqual(result, updated);
    assert.match(queries[0].text, /updated_at = NOW\(\)/);
    assert.deepEqual(queries[0].params, [1, 3.5, null, '2024-01-01']);
  });

  it('returns null when the review does not exist', async () => {
    const { updateReview } = await loadRepository([{ rows: [] }]);

    const result = await updateReview(9999, {
      rating: 3,
      text: null,
      watchedOn: null,
    });

    assert.equal(result, null);
  });
});

// ── deleteReviewById ──────────────────────────────────────────────────────────

describe('deleteReviewById', () => {
  it('returns true when the review was deleted', async () => {
    const { deleteReviewById } = await loadRepository([{ rowCount: 1 }]);

    const result = await deleteReviewById(1);
    assert.equal(result, true);
  });

  it('returns false when the review does not exist', async () => {
    const { deleteReviewById } = await loadRepository([{ rowCount: 0 }]);

    const result = await deleteReviewById(9999);
    assert.equal(result, false);
  });
});
