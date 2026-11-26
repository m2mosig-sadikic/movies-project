import { pool } from '../db/pool.js';

/**
 * Helper that builds the SELECT clause and the JOIN to fetch
 * the movies belonging to a list, while calculating their average rating.
 *
 * @returns {string} SQL fragment
 */
function listMoviesSelect() {
  return `
    SELECT
      m.id,
      m.title,
      m.year,
      m.genres,
      m.director,
      m.synopsis,
      m.runtime_minutes AS "runtimeMinutes",
      ROUND(AVG(r.rating)::NUMERIC, 2) AS "averageRating",
      COUNT(r.id)::INTEGER AS "reviewCount"
    FROM list_movies lm
    JOIN movies m ON lm.movie_id = m.id
    LEFT JOIN reviews r ON r.movie_id = m.id
  `;
}

/**
 * Fetches a paginated public list (FR-18).
 * Returns only the basic information of the list (ListSummary), not the movies.
 *
 * @param {number} page
 * @param {number} limit
 * @returns {Promise<{ data: object[], total: number }>}
 */
export async function findPublicLists(page = 1, limit = 20) {
  // Count the total for pagination
  const countResult = await pool.query(
    'SELECT COUNT(*)::INTEGER AS total FROM lists WHERE is_public = true'
  );
  const total = countResult.rows[0].total;

  // Fetch the current page
  const result = await pool.query(
    `SELECT
       id, owner_id AS "ownerId", name, description,
       is_public AS "isPublic", created_at AS "createdAt", updated_at AS "updatedAt"
     FROM lists
     WHERE is_public = true
     ORDER BY created_at DESC, id DESC
     LIMIT $1 OFFSET $2`,
    [limit, (page - 1) * limit]
  );

  return { data: result.rows, total };
}

/**
 * Creates a new list for a user (FR-15).
 *
 * @param {object} input
 * @returns {Promise<object>} The created list (with an empty movies array)
 */
export async function createList({
  ownerId,
  name,
  description = null,
  isPublic = false,
}) {
  const result = await pool.query(
    `INSERT INTO lists (owner_id, name, description, is_public)
     VALUES ($1, $2, $3, $4)
     RETURNING
       id, owner_id AS "ownerId", name, description,
       is_public AS "isPublic", created_at AS "createdAt", updated_at AS "updatedAt"`,
    [ownerId, name, description, isPublic]
  );

  const list = result.rows[0];
  list.movies = []; // A newly created list is always empty
  return list;
}

/**
 * Fetches a specific list by its ID, including all its movies (FR-19, FR-20).
 *
 * @param {number} id
 * @returns {Promise<object|null>}
 */
export async function findListById(id) {
  // 1. Fetch the list metadata
  const listResult = await pool.query(
    `SELECT
       id, owner_id AS "ownerId", name, description,
       is_public AS "isPublic", created_at AS "createdAt", updated_at AS "updatedAt"
     FROM lists
     WHERE id = $1`,
    [id]
  );

  if (listResult.rowCount === 0) return null;
  const list = listResult.rows[0];

  // 2. Fetch the movies of this list sorted by insertion order (added_at)
  const moviesResult = await pool.query(
    `${listMoviesSelect()}
     WHERE lm.list_id = $1
     GROUP BY m.id, lm.added_at
     ORDER BY lm.added_at ASC`,
    [id]
  );

  list.movies = moviesResult.rows;
  return list;
}

/**
 * Updates the metadata of an existing list (FR-16).
 * Only the owner is allowed to call this (verified in the router).
 *
 * @param {number} id
 * @param {object} input
 * @returns {Promise<object|null>}
 */
export async function updateList(id, { name, description, isPublic }) {
  const result = await pool.query(
    `UPDATE lists
     SET name = $2, description = $3, is_public = $4, updated_at = NOW()
     WHERE id = $1
     RETURNING
       id, owner_id AS "ownerId", name, description,
       is_public AS "isPublic", created_at AS "createdAt", updated_at AS "updatedAt"`,
    [id, name, description, isPublic]
  );

  if (result.rowCount === 0) return null;

  // We go back through findListById to return the complete list with its movies
  return findListById(id);
}

/**
 * Deletes a list. The entries in list_movies are deleted
 * automatically thanks to the "ON DELETE CASCADE" in the SQL schema (FR-16, FR-21).
 *
 * @param {number} id
 * @returns {Promise<boolean>}
 */
export async function deleteListById(id) {
  const result = await pool.query('DELETE FROM lists WHERE id = $1', [id]);
  return result.rowCount > 0;
}

/**
 * Adds a movie to the end of a list (FR-17).
 * If the movie is already there, PostgreSQL will return a unique constraint error (code 23505),
 * which will be caught in the router to return a 409 error (BR-5).
 *
 * @param {number} listId
 * @param {number} movieId
 */
export async function addMovieToList(listId, movieId) {
  // We update the updated_at of the main list
  await pool.query('UPDATE lists SET updated_at = NOW() WHERE id = $1', [
    listId,
  ]);

  // We insert the movie into the list
  await pool.query(
    `INSERT INTO list_movies (list_id, movie_id) VALUES ($1, $2)`,
    [listId, movieId]
  );
}

/**
 * Removes a movie from a list (FR-17).
 *
 * @param {number} listId
 * @param {number} movieId
 * @returns {Promise<boolean>} true if the movie was removed, false if it wasn't in the list
 */
export async function removeMovieFromList(listId, movieId) {
  const result = await pool.query(
    'DELETE FROM list_movies WHERE list_id = $1 AND movie_id = $2',
    [listId, movieId]
  );

  if (result.rowCount > 0) {
    // If the deletion was successful, we update the modification date of the list
    await pool.query('UPDATE lists SET updated_at = NOW() WHERE id = $1', [
      listId,
    ]);
    return true;
  }

  return false;
}

/**
 * Returns a page of the lists of a user, newest first.
 * Private lists are only included when includePrivate is true.
 *
 * @param {number} ownerId - the user who owns the lists
 * @param {boolean} includePrivate - true when the caller is that user
 * @param {number} page - page number, starting at 1
 * @param {number} limit - how many lists per page
 * @returns {Promise<{ data: object[], total: number }>} the lists of this
 *   page, and how many lists the caller can see in total
 */
export async function findListsByOwnerId(ownerId, includePrivate, page, limit) {
  const countResult = await pool.query(
    'SELECT COUNT(*)::INTEGER AS total FROM lists WHERE owner_id = $1 AND (is_public OR $2)',
    [ownerId, includePrivate]
  );
  const total = countResult.rows[0].total;

  const result = await pool.query(
    `SELECT
       id, owner_id AS "ownerId", name, description,
       is_public AS "isPublic", created_at AS "createdAt", updated_at AS "updatedAt"
     FROM lists
     WHERE owner_id = $1 AND (is_public OR $2)
     ORDER BY created_at DESC, id DESC
     LIMIT $3 OFFSET $4`,
    [ownerId, includePrivate, limit, (page - 1) * limit]
  );

  return { data: result.rows, total };
}
