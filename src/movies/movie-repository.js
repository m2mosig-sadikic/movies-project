import { pool } from '../db/pool.js';

/**
 * Helper that builds the SELECT clause shared by all movie queries.
 * averageRating and reviewCount are computed live from the reviews table (BR-6).
 *
 * @returns {string} SQL fragment
 */
function movieSelect() {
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
    FROM movies m
    LEFT JOIN reviews r ON r.movie_id = m.id
  `;
}

/**
 * Returns one movie by id, with its averageRating and reviewCount (FR-8).
 *
 * @param {number} id
 * @returns {Promise<object|null>}
 */
export async function findMovieById(id) {
  const result = await pool.query(
    `${movieSelect()}
     WHERE m.id = $1
     GROUP BY m.id`,
    [id]
  );

  return result.rows[0] ?? null;
}

/**
 * Lists movies with optional search, filtering, sorting and pagination (FR-5, FR-6, FR-7).
 *
 * @param {object} options
 * @param {string}  [options.q]          - title search (case-insensitive)
 * @param {string}  [options.genre]      - genre filter
 * @param {number}  [options.year]       - release year filter
 * @param {number}  [options.minRating]  - minimum averageRating filter
 * @param {string}  [options.sort]       - field to sort by: title | year | averageRating
 * @param {string}  [options.order]      - asc | desc
 * @param {number}  [options.page]       - page number (default 1)
 * @param {number}  [options.limit]      - page size (default 20, max 100)
 * @returns {Promise<{ data: object[], total: number }>}
 */
export async function findMovies({
  q,
  genre,
  year,
  minRating,
  sort = 'title',
  order = 'asc',
  page = 1,
  limit = 20,
}) {
  const conditions = [];
  const params = [];

  // Title search — case-insensitive partial match (FR-6)
  if (q !== undefined) {
    params.push(`%${q}%`);
    conditions.push(`m.title ILIKE $${params.length}`);
  }

  // Genre filter — checks if the genre appears in the genres array (FR-6)
  if (genre !== undefined) {
    params.push(genre);
    conditions.push(`$${params.length} = ANY(m.genres)`);
  }

  // Year filter (FR-6)
  if (year !== undefined) {
    params.push(year);
    conditions.push(`m.year = $${params.length}`);
  }

  const where =
    conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  // minRating filter is applied in HAVING because averageRating is aggregated (FR-6)
  const having =
    minRating !== undefined
      ? `HAVING ROUND(AVG(r.rating)::NUMERIC, 2) >= ${minRating}`
      : '';

  // Map sort field to SQL column
  const sortColumn = sort === 'averageRating' ? 'AVG(r.rating)' : `m.${sort}`;
  const direction = order === 'desc' ? 'DESC' : 'ASC';

  // Count total matching rows for pagination metadata (NFR-10)
  const countResult = await pool.query(
    `SELECT COUNT(*)::INTEGER AS total
     FROM (
       ${movieSelect()}
       ${where}
       GROUP BY m.id
       ${having}
     ) AS sub`,
    params
  );

  const total = countResult.rows[0].total;

  // Paginated results
  params.push(limit);
  const limitPlaceholder = `$${params.length}`;
  params.push((page - 1) * limit);
  const offsetPlaceholder = `$${params.length}`;

  const result = await pool.query(
    `${movieSelect()}
     ${where}
     GROUP BY m.id
     ${having}
     ORDER BY ${sortColumn} ${direction} NULLS LAST
     LIMIT ${limitPlaceholder} OFFSET ${offsetPlaceholder}`,
    params
  );

  return { data: result.rows, total };
}

/**
 * Inserts a new movie into the catalog (FR-9).
 *
 * @param {object} input
 * @returns {Promise<object>} the created movie
 */
export async function createMovie({
  title,
  year,
  genres,
  director,
  synopsis,
  runtimeMinutes = null,
}) {
  const result = await pool.query(
    `INSERT INTO movies (title, year, genres, director, synopsis, runtime_minutes)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING
       id, title, year, genres, director, synopsis,
       runtime_minutes AS "runtimeMinutes",
       NULL::NUMERIC AS "averageRating",
       0 AS "reviewCount"`,
    [title, year, genres, director, synopsis, runtimeMinutes]
  );

  return result.rows[0];
}

/**
 * Fully replaces a movie's fields (FR-9).
 * Returns null when no movie has the given id.
 *
 * @param {number} id
 * @param {object} input
 * @returns {Promise<object|null>}
 */
export async function updateMovie(
  id,
  { title, year, genres, director, synopsis, runtimeMinutes = null }
) {
  const result = await pool.query(
    `UPDATE movies
     SET title = $2, year = $3, genres = $4,
         director = $5, synopsis = $6, runtime_minutes = $7
     WHERE id = $1`,
    [id, title, year, genres, director, synopsis, runtimeMinutes]
  );

  if (result.rowCount === 0) return null;

  // Re-fetch so averageRating and reviewCount are always up to date
  return findMovieById(id);
}

/**
 * Deletes a movie by id.
 * Reviews are removed by ON DELETE CASCADE on the reviews table.
 * Returns false when no movie has the given id.
 *
 * @param {number} id
 * @returns {Promise<boolean>}
 */
export async function deleteMovieById(id) {
  const result = await pool.query('DELETE FROM movies WHERE id = $1', [id]);
  return result.rowCount > 0;
}

/**
 * Returns a paginated list of reviews for a given movie, newest first (FR-10).
 *
 * @param {number} movieId
 * @param {number} page
 * @param {number} limit
 * @returns {Promise<{ data: object[], total: number }>}
 */
export async function findReviewsByMovieId(movieId, page, limit) {
  const countResult = await pool.query(
    'SELECT COUNT(*)::INTEGER AS total FROM reviews WHERE movie_id = $1',
    [movieId]
  );

  const total = countResult.rows[0].total;

  const result = await pool.query(
    `SELECT
       id, user_id AS "userId", movie_id AS "movieId",
       rating::FLOAT AS rating, text, watched_on::TEXT AS "watchedOn",
       created_at AS "createdAt", updated_at AS "updatedAt"
     FROM reviews
     WHERE movie_id = $1
     ORDER BY created_at DESC
     LIMIT $2 OFFSET $3`,
    [movieId, limit, (page - 1) * limit]
  );

  return { data: result.rows, total };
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
     RETURNING
       id, user_id AS "userId", movie_id AS "movieId",
       rating::FLOAT AS rating, text, watched_on::TEXT AS "watchedOn",
       created_at AS "createdAt", updated_at AS "updatedAt"`,
    [userId, movieId, rating, text, watchedOn]
  );

  return result.rows[0];
}
