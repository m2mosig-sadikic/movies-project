import assert from 'node:assert/strict';
import { describe, it } from 'mocha';
import esmock from 'esmock';

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Builds a mock pool that returns the given rows on the next query call.
 * Each entry in the queue is consumed in order — one per pool.query call.
 *
 * @param {Array<{ rows: object[], rowCount?: number }>} queue
 * @returns {{ pool: object }}
 */
function mockPool(queue) {
  const calls = [...queue];
  return {
    pool: {
      query: async () => {
        const next = calls.shift();
        return {
          rows: next.rows ?? [],
          rowCount: next.rowCount ?? next.rows?.length ?? 0,
        };
      },
    },
  };
}

// ── findMovieById ─────────────────────────────────────────────────────────────

describe('findMovieById', () => {
  it('returns the movie when found', async () => {
    const expected = {
      id: 1,
      title: 'The Godfather',
      year: 1972,
      genres: ['Drama', 'Crime'],
      director: 'Francis Ford Coppola',
      synopsis: 'A crime epic.',
      runtimeMinutes: 175,
      averageRating: 4.8,
      reviewCount: 10,
    };

    const { findMovieById } = await esmock(
      '../../src/movies/movie-repository.js',
      {
        '../../src/db/pool.js': mockPool([{ rows: [expected] }]),
      }
    );

    const result = await findMovieById(1);
    assert.deepEqual(result, expected);
  });

  it('returns null when the movie does not exist', async () => {
    const { findMovieById } = await esmock(
      '../../src/movies/movie-repository.js',
      {
        '../../src/db/pool.js': mockPool([{ rows: [] }]),
      }
    );

    const result = await findMovieById(9999);
    assert.equal(result, null);
  });
});

// ── findMovies ────────────────────────────────────────────────────────────────

describe('findMovies', () => {
  it('returns paginated results with a total count', async () => {
    const movies = [
      {
        id: 1,
        title: 'Alpha',
        year: 2020,
        genres: ['Drama'],
        averageRating: null,
        reviewCount: 0,
      },
      {
        id: 2,
        title: 'Beta',
        year: 2021,
        genres: ['Comedy'],
        averageRating: null,
        reviewCount: 0,
      },
    ];

    // findMovies runs two queries: one for the total count, one for the page
    const { findMovies } = await esmock(
      '../../src/movies/movie-repository.js',
      {
        '../../src/db/pool.js': mockPool([
          { rows: [{ total: 2 }] },
          { rows: movies },
        ]),
      }
    );

    const result = await findMovies({ page: 1, limit: 20 });

    assert.equal(result.total, 2);
    assert.deepEqual(result.data, movies);
  });

  it('returns an empty page when no movie matches the filters', async () => {
    const { findMovies } = await esmock(
      '../../src/movies/movie-repository.js',
      {
        '../../src/db/pool.js': mockPool([
          { rows: [{ total: 0 }] },
          { rows: [] },
        ]),
      }
    );

    const result = await findMovies({ q: 'nonexistent', page: 1, limit: 20 });

    assert.equal(result.total, 0);
    assert.deepEqual(result.data, []);
  });
});

// ── createMovie ───────────────────────────────────────────────────────────────

describe('createMovie', () => {
  it('inserts a movie and returns it with averageRating null and reviewCount 0', async () => {
    const created = {
      id: 42,
      title: 'New Film',
      year: 2024,
      genres: ['Thriller'],
      director: 'Jane Director',
      synopsis: 'A gripping story.',
      runtimeMinutes: null,
      averageRating: null,
      reviewCount: 0,
    };

    const { createMovie } = await esmock(
      '../../src/movies/movie-repository.js',
      {
        '../../src/db/pool.js': mockPool([{ rows: [created] }]),
      }
    );

    const result = await createMovie({
      title: 'New Film',
      year: 2024,
      genres: ['Thriller'],
      director: 'Jane Director',
      synopsis: 'A gripping story.',
    });

    assert.deepEqual(result, created);
  });
});

// ── updateMovie ───────────────────────────────────────────────────────────────

describe('updateMovie', () => {
  it('returns the updated movie after a successful update', async () => {
    const updated = {
      id: 1,
      title: 'Updated Title',
      year: 2010,
      genres: ['Action'],
      director: 'New Director',
      synopsis: 'An updated synopsis.',
      runtimeMinutes: null,
      averageRating: null,
      reviewCount: 0,
    };

    // updateMovie runs UPDATE then calls findMovieById (two queries)
    const { updateMovie } = await esmock(
      '../../src/movies/movie-repository.js',
      {
        '../../src/db/pool.js': mockPool([
          { rows: [], rowCount: 1 },
          { rows: [updated] },
        ]),
      }
    );

    const result = await updateMovie(1, {
      title: 'Updated Title',
      year: 2010,
      genres: ['Action'],
      director: 'New Director',
      synopsis: 'An updated synopsis.',
    });

    assert.deepEqual(result, updated);
  });

  it('returns null when the movie does not exist', async () => {
    const { updateMovie } = await esmock(
      '../../src/movies/movie-repository.js',
      {
        '../../src/db/pool.js': mockPool([{ rows: [], rowCount: 0 }]),
      }
    );

    const result = await updateMovie(9999, {
      title: 'T',
      year: 2000,
      genres: ['Drama'],
      director: 'D',
      synopsis: 'S',
    });

    assert.equal(result, null);
  });
});

// ── deleteMovieById ───────────────────────────────────────────────────────────

describe('deleteMovieById', () => {
  it('returns true when the movie was deleted', async () => {
    const { deleteMovieById } = await esmock(
      '../../src/movies/movie-repository.js',
      {
        '../../src/db/pool.js': mockPool([{ rows: [], rowCount: 1 }]),
      }
    );

    const result = await deleteMovieById(1);
    assert.equal(result, true);
  });

  it('returns false when the movie does not exist', async () => {
    const { deleteMovieById } = await esmock(
      '../../src/movies/movie-repository.js',
      {
        '../../src/db/pool.js': mockPool([{ rows: [], rowCount: 0 }]),
      }
    );

    const result = await deleteMovieById(9999);
    assert.equal(result, false);
  });
});

// ── findReviewsByMovieId ──────────────────────────────────────────────────────

describe('findReviewsByMovieId', () => {
  it('returns paginated reviews with a total count', async () => {
    const reviews = [
      {
        id: 1,
        userId: 7,
        movieId: 1,
        rating: 4.5,
        text: 'Great film.',
        watchedOn: '2024-01-01',
        createdAt: '2024-01-02T10:00:00Z',
        updatedAt: '2024-01-02T10:00:00Z',
      },
    ];

    const { findReviewsByMovieId } = await esmock(
      '../../src/movies/movie-repository.js',
      {
        '../../src/db/pool.js': mockPool([
          { rows: [{ total: 1 }] },
          { rows: reviews },
        ]),
      }
    );

    const result = await findReviewsByMovieId(1, 1, 20);

    assert.equal(result.total, 1);
    assert.deepEqual(result.data, reviews);
  });

  it('returns an empty page when the movie has no reviews', async () => {
    const { findReviewsByMovieId } = await esmock(
      '../../src/movies/movie-repository.js',
      {
        '../../src/db/pool.js': mockPool([
          { rows: [{ total: 0 }] },
          { rows: [] },
        ]),
      }
    );

    const result = await findReviewsByMovieId(1, 1, 20);

    assert.equal(result.total, 0);
    assert.deepEqual(result.data, []);
  });
});

// ── createReview ──────────────────────────────────────────────────────────────

describe('createReview', () => {
  it('inserts a review and returns it', async () => {
    const created = {
      id: 10,
      userId: 7,
      movieId: 1,
      rating: 4.5,
      text: 'Great film.',
      watchedOn: '2024-01-01',
      createdAt: '2024-01-02T10:00:00Z',
      updatedAt: '2024-01-02T10:00:00Z',
    };

    const { createReview } = await esmock(
      '../../src/movies/movie-repository.js',
      {
        '../../src/db/pool.js': mockPool([{ rows: [created] }]),
      }
    );

    const result = await createReview({
      userId: 7,
      movieId: 1,
      rating: 4.5,
      text: 'Great film.',
      watchedOn: '2024-01-01',
    });

    assert.deepEqual(result, created);
  });

  it('propagates the unique-constraint error when the user reviews the same movie twice (BR-1)', async () => {
    const { createReview } = await esmock(
      '../../src/movies/movie-repository.js',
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
