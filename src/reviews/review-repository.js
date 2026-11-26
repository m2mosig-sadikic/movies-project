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
 * Returns one page of reviews, newest first, with the total count.
 * Shared by the two functions below (reviews of a movie, reviews of a user).
 *
 * @param {'movie_id'|'user_id'} column - column to filter on, never user input
 * @param {number} value - the id we look for in that column
 * @param {number} page - page number, starting at 1
 * @param {number} limit - how many reviews per page
 * @returns {Promise<{ data: object[], total: number }>} the reviews of this
 *   page, and how many reviews match in total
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
 * @param {number} id - id of the review
 * @returns {Promise<object|null>} the review, or null when it does not exist
 */
export async function findReviewById(id) {
  const result = await pool.query(
    `SELECT ${REVIEW_COLUMNS} FROM reviews WHERE id = $1`,
    [id]
  );

  return result.rows[0] ?? null;
}

/**
 * Returns a page of the reviews of a movie, newest first.
 *
 * @param {number} movieId - the movie whose reviews we want
 * @param {number} page - page number, starting at 1
 * @param {number} limit - how many reviews per page
 * @returns {Promise<{ data: object[], total: number }>} the reviews of this
 *   page, and the total number of reviews of the movie
 */
export function findReviewsByMovieId(movieId, page, limit) {
  return findReviewPage('movie_id', movieId, page, limit);
}

/**
 * Returns a page of the reviews written by a user, newest first.
 *
 * @param {number} userId - the author of the reviews
 * @param {number} page - page number, starting at 1
 * @param {number} limit - how many reviews per page
 * @returns {Promise<{ data: object[], total: number }>} the reviews of this
 *   page, and the total number of reviews the user wrote
 */
export function findReviewsByUserId(userId, page, limit) {
  return findReviewPage('user_id', userId, page, limit);
}

/**
 * Inserts a new review for a movie.
 * Throws a PostgreSQL unique-violation error (code 23505) when the user
 * has already reviewed this movie.
 *
 * @param {object} input - the new review
 * @param {number} input.userId - who writes the review
 * @param {number} input.movieId - the movie being reviewed
 * @param {number} input.rating - from 0.5 to 5, already validated
 * @param {string|null} [input.text] - the review itself, null if left out
 * @param {string|null} [input.watchedOn] - date watched (YYYY-MM-DD), null if
 *   left out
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
 * Replaces the editable fields of a review.
 * Returns null when no review has the given id.
 *
 * @param {number} id - id of the review to change
 * @param {object} fields - the new values; all three are written, so a field
 *   that does not change must carry its current value
 * @param {number} fields.rating - new rating
 * @param {string|null} fields.text - new text
 * @param {string|null} fields.watchedOn - new watch date (YYYY-MM-DD)
 * @returns {Promise<object|null>} the updated review, or null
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
 * Deletes a review by id.
 * Returns false when no review has the given id.
 *
 * @param {number} id - id of the review to delete
 * @returns {Promise<boolean>} true when a review was deleted
 */
export async function deleteReviewById(id) {
  const result = await pool.query('DELETE FROM reviews WHERE id = $1', [id]);
  return result.rowCount > 0;
}
