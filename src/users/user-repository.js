import { pool } from '../db/pool.js';

/**
 * Creates a user and returns the fields safe to expose to clients
 *
 * @param {{ username: string, email: string, passwordHash: string }} user - user data to persist
 * @returns {Promise<object>} the created user without password credentials
 */
export async function createUser({ username, email, passwordHash }) {
  const result = await pool.query(
    `INSERT INTO users (username, email, password_hash)
     VALUES ($1, $2, $3)
     RETURNING id, username, email, role, created_at AS "createdAt"`,
    [username, email, passwordHash]
  );

  return result.rows[0];
}

/**
 * Finds a user by username or email including the password hash for login
 *
 * @param {string} login - username or email supplied during login
 * @returns {Promise<object|null>} the user's credentials, or null if no user matches
 */
export async function findUserCredentialsByLogin(login) {
  const result = await pool.query(
    `SELECT id, username, email, password_hash AS "passwordHash",
            role, created_at AS "createdAt"
     FROM users
     WHERE username = $1 OR email = $1`,
    [login]
  );

  return result.rows[0] ?? null;
}

/**
 * Finds a user by id and returns their non-sensitive account fields
 *
 * @param {number} id - user id
 * @returns {Promise<object|null>} the user or null if no user exists
 */
export async function findUserById(id) {
  const result = await pool.query(
    `SELECT id, username, email, role, created_at AS "createdAt"
     FROM users
     WHERE id = $1`,
    [id]
  );

  return result.rows[0] ?? null;
}

/**
 * Finds a user by id and returns only fields intended for public display
 *
 * @param {number} id - user id
 * @returns {Promise<object|null>} the public user or null if no user exists
 */
export async function findPublicUserById(id) {
  const result = await pool.query(
    `SELECT username, created_at AS "createdAt"
     FROM users
     WHERE id = $1`,
    [id]
  );

  return result.rows[0] ?? null;
}

/**
 * Updates a user's account fields and returns the updated public account data
 *
 * @param {number} id - user id
 * @param {{ username: string, email: string, passwordHash: string }} user - replacement account fields
 * @returns {Promise<object|null>} the updated user or null if no user exists
 */
export async function updateUser(id, { username, email, passwordHash }) {
  const result = await pool.query(
    `UPDATE users
     SET username = $2, email = $3, password_hash = $4
     WHERE id = $1
     RETURNING id, username, email, role, created_at AS "createdAt"`,
    [id, username, email, passwordHash]
  );

  return result.rows[0] ?? null;
}

/**
 * Deletes a user by id
 *
 * @param {number} id - user id
 * @returns {Promise<boolean>} true if a user was deleted otherwise false
 */
export async function deleteUserById(id) {
  const result = await pool.query('DELETE FROM users WHERE id = $1', [id]);

  return result.rowCount > 0;
}

/**
 * Finds a user's account and password hash by id
 *
 * @param {number} id - user id
 * @returns {Promise<object|null>} the user's credentials or null if no user exists
 */
export async function findUserCredentialsById(id) {
  const result = await pool.query(
    `SELECT id, username, email, password_hash AS "passwordHash",
            role, created_at AS "createdAt"
     FROM users
     WHERE id = $1`,
    [id]
  );

  return result.rows[0] ?? null;
}
