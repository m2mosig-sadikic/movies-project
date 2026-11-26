import bcrypt from 'bcryptjs';

const SALT_ROUNDS = 12;

/**
 * Hashes a plain-text password using bcrypt
 *
 * @param {string} password - password to hash
 * @returns {Promise<string>} the bcrypt password hash
 */
export function hashPassword(password) {
  return bcrypt.hash(password, SALT_ROUNDS);
}

/**
 * Checks a plain-text password against a bcrypt hash
 *
 * @param {string} password - password to verify
 * @param {string} passwordHash - stored bcrypt hash
 * @returns {Promise<boolean>} true if the password matches the hash
 */
export function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}
