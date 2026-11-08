import { pool } from '../db/pool.js';

/**
 * Helper qui construit la clause SELECT et la jointure pour récupérer
 * les films appartenant à une liste, tout en calculant leur note moyenne.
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
 * Récupère une liste publique paginée (FR-18).
 * Ne renvoie que les informations de base de la liste (ListSummary), pas les films.
 *
 * @param {number} page
 * @param {number} limit
 * @returns {Promise<{ data: object[], total: number }>}
 */
export async function findPublicLists(page = 1, limit = 20) {
  // Compter le total pour la pagination
  const countResult = await pool.query(
    'SELECT COUNT(*)::INTEGER AS total FROM lists WHERE is_public = true'
  );
  const total = countResult.rows[0].total;

  // Récupérer la page actuelle
  const result = await pool.query(
    `SELECT
       id, owner_id AS "ownerId", name, description,
       is_public AS "isPublic", created_at AS "createdAt", updated_at AS "updatedAt"
     FROM lists
     WHERE is_public = true
     ORDER BY created_at DESC
     LIMIT $1 OFFSET $2`,
    [limit, (page - 1) * limit]
  );

  return { data: result.rows, total };
}

/**
 * Récupère une page des listes d'un utilisateur, les plus récentes d'abord (FR-20).
 * Les listes privées ne sont incluses que si includePrivate vaut true,
 * c'est-à-dire quand le propriétaire lui-même fait la demande (FR-19).
 *
 * @param {number} ownerId
 * @param {boolean} includePrivate
 * @param {number} page
 * @param {number} limit
 * @returns {Promise<{ data: object[], total: number }>}
 */
export async function findListsByOwnerId(ownerId, includePrivate, page, limit) {
  const countResult = await pool.query(
    `SELECT COUNT(*)::INTEGER AS total
     FROM lists
     WHERE owner_id = $1 AND (is_public OR $2)`,
    [ownerId, includePrivate]
  );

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

  return { data: result.rows, total: countResult.rows[0].total };
}

/**
 * Crée une nouvelle liste pour un utilisateur (FR-15).
 *
 * @param {object} input
 * @returns {Promise<object>} La liste créée (avec un tableau movies vide)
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
  list.movies = []; // Une liste nouvellement créée est toujours vide
  return list;
}

/**
 * Récupère une liste spécifique par son ID, en incluant tous ses films (FR-19, FR-20).
 *
 * @param {number} id
 * @returns {Promise<object|null>}
 */
export async function findListById(id) {
  // 1. Récupérer les métadonnées de la liste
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

  // 2. Récupérer les films de cette liste triés par ordre d'insertion (added_at)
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
 * Met à jour les métadonnées d'une liste existante (FR-16).
 * Seul le propriétaire aura le droit d'appeler ça (vérifié dans le routeur).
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

  // On repasse par findListById pour renvoyer la liste complète avec ses films
  return findListById(id);
}

/**
 * Supprime une liste. Les entrées dans list_movies sont supprimées
 * automatiquement grâce au "ON DELETE CASCADE" dans le schéma SQL (FR-16, FR-21).
 *
 * @param {number} id
 * @returns {Promise<boolean>}
 */
export async function deleteListById(id) {
  const result = await pool.query('DELETE FROM lists WHERE id = $1', [id]);
  return result.rowCount > 0;
}

/**
 * Ajoute un film à la fin d'une liste (FR-17).
 * Si le film y est déjà, PostgreSQL renverra une erreur de contrainte unique (code 23505),
 * qui sera interceptée dans le routeur pour renvoyer une erreur 409 (BR-5).
 *
 * @param {number} listId
 * @param {number} movieId
 */
export async function addMovieToList(listId, movieId) {
  // On met à jour le updated_at de la liste principale
  await pool.query('UPDATE lists SET updated_at = NOW() WHERE id = $1', [
    listId,
  ]);

  // On insère le film dans la liste
  await pool.query(
    `INSERT INTO list_movies (list_id, movie_id) VALUES ($1, $2)`,
    [listId, movieId]
  );
}

/**
 * Retire un film d'une liste (FR-17).
 *
 * @param {number} listId
 * @param {number} movieId
 * @returns {Promise<boolean>} true si le film a été retiré, false s'il n'était pas dans la liste
 */
export async function removeMovieFromList(listId, movieId) {
  const result = await pool.query(
    'DELETE FROM list_movies WHERE list_id = $1 AND movie_id = $2',
    [listId, movieId]
  );

  if (result.rowCount > 0) {
    // Si la suppression a réussi, on met à jour la date de modification de la liste
    await pool.query('UPDATE lists SET updated_at = NOW() WHERE id = $1', [
      listId,
    ]);
    return true;
  }

  return false;
}
