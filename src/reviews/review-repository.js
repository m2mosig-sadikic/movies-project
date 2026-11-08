import { pool } from '../db/pool.js';

/**
 * Columns of a review, named as in the Review schema of the OpenAPI file.
 */
const REVIEW_COLUMNS = `
  id,
  user_id AS "userId",
  movie_id AS "movieId",
  rating::FLOAT AS rating,
  text,
  watched_on::TEXT AS "watchedOn",
  created_at AS "createdAt",
  updated_at AS "updatedAt"
`;

/**
 * Returns one page of reviews, newest first, with the total count (NFR-10).
 *
 * @param {'movie_id'|'user_id'} column - column to filter on, never user input
 * @param {number} value
 * @param {number} page
 * @param {number} limit
 * @returns {Promise<{ data: object[], total: number }>}
 */
async function findReviewPage(column, value, page, limit) {
  const countResult = await pool.query(
    `SELECT COUNT(*)::INTEGER AS total FROM reviews WHERE ${column} = $1`,
    [value]
  );

  const result = await pool.query(
    `SELECT ${REVIEW_COLUMNS}
     FROM reviews
     WHERE ${column} = $1
     ORDER BY created_at DESC, id DESC
     LIMIT $2 OFFSET $3`,
    [value, limit, (page - 1) * limit]
  );

  return { data: result.rows, total: countResult.rows[0].total };
}

/**
 * Returns one review by id.
 *
 * @param {number} id
 * @returns {Promise<object|null>}
 */
export async function findReviewById(id) {
  const result = await pool.query(
    `SELECT ${REVIEW_COLUMNS} FROM reviews WHERE id = $1`,
    [id]
  );

  return result.rows[0] ?? null;
}

/**
 * Returns a page of the reviews of a movie, newest first (FR-10).
 *
 * @param {number} movieId
 * @param {number} page
 * @param {number} limit
 * @returns {Promise<{ data: object[], total: number }>}
 */
export function findReviewsByMovieId(movieId, page, limit) {
  return findReviewPage('movie_id', movieId, page, limit);
}

/**
 * Returns a page of the reviews written by a user, newest first (FR-13).
 *
 * @param {number} userId
 * @param {number} page
 * @param {number} limit
 * @returns {Promise<{ data: object[], total: number }>}
 */
export function findReviewsByUserId(userId, page, limit) {
  return findReviewPage('user_id', userId, page, limit);
}

/**
 * Inserts a new review for a movie (FR-11, BR-1).
 * Throws a PostgreSQL unique-violation error (code 23505) when the user
 * has already reviewed this movie.
 *
 * @param {object} input
 * @returns {Promise<object>} the created review
 */
export async function createReview({
  userId,
  movieId,
  rating,
  text = null,
  watchedOn = null,
}) {
  const result = await pool.query(
    `INSERT INTO reviews (user_id, movie_id, rating, text, watched_on)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${REVIEW_COLUMNS}`,
    [userId, movieId, rating, text, watchedOn]
  );

  return result.rows[0];
}

/**
 * Replaces the editable fields of a review (FR-12).
 * Returns null when no review has the given id.
 *
 * @param {number} id
 * @param {object} fields
 * @returns {Promise<object|null>}
 */
export async function updateReview(id, { rating, text, watchedOn }) {
  const result = await pool.query(
    `UPDATE reviews
     SET rating = $2, text = $3, watched_on = $4, updated_at = NOW()
     WHERE id = $1
     RETURNING ${REVIEW_COLUMNS}`,
    [id, rating, text, watchedOn]
  );

  return result.rows[0] ?? null;
}

/**
 * Deletes a review by id (FR-12, FR-14).
 * Returns false when no review has the given id.
 *
 * @param {number} id
 * @returns {Promise<boolean>}
 */
export async function deleteReviewById(id) {
  const result = await pool.query('DELETE FROM reviews WHERE id = $1', [id]);
  return result.rowCount > 0;
}
