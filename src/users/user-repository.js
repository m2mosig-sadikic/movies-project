import { pool } from '../db/pool.js';

export async function createUser({ username, email, passwordHash }) {
  const result = await pool.query(
    `INSERT INTO users (username, email, password_hash)
     VALUES ($1, $2, $3)
     RETURNING id, username, email, role, created_at AS "createdAt"`,
    [username, email, passwordHash]
  );

  return result.rows[0];
}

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

export async function findUserById(id) {
  const result = await pool.query(
    `SELECT id, username, email, role, created_at AS "createdAt"
     FROM users
     WHERE id = $1`,
    [id]
  );

  return result.rows[0] ?? null;
}

export async function findPublicUserById(id) {
  const result = await pool.query(
    `SELECT username, created_at AS "createdAt"
     FROM users
     WHERE id = $1`,
    [id]
  );

  return result.rows[0] ?? null;
}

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

export async function deleteUserById(id) {
  const result = await pool.query(
    'DELETE FROM users WHERE id = $1',
    [id]
  );

  return result.rowCount > 0;
}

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