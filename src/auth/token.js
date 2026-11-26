import jwt from 'jsonwebtoken';

/**
 * Reads and validates the JWT settings from the environment
 *
 * @returns {{ secret: string, expiresIn: number }} the signing secret and token lifetime in seconds
 * @throws {Error} if the secret or token lifetime is invalid
 */
function getTokenConfig() {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error('JWT_SECRET must be set');
  }

  const expiresIn = Number(process.env.JWT_EXPIRES_IN ?? 86400);

  if (!Number.isInteger(expiresIn) || expiresIn <= 0) {
    throw new Error('JWT_EXPIRES_IN must be a positive number of seconds');
  }

  return { secret, expiresIn };
}

/**
 * Signs an access token for a user
 *
 * @param {{ id: number, role: string }} user - user represented by the token
 * @returns {{ token: string, expiresIn: number }} the signed token and its lifetime in seconds
 */
export function createAccessToken(user) {
  const { secret, expiresIn } = getTokenConfig();

  const token = jwt.sign({ role: user.role }, secret, {
    algorithm: 'HS256',
    subject: String(user.id),
    issuer: 'filmlog-api',
    expiresIn,
  });

  return { token, expiresIn };
}

/**
 * Verifies an access token's signature, algorithm and issuer
 *
 * @param {string} token - encoded access token
 * @returns {object} the verified token claims
 * @throws {Error} if the token is invalid, expired or the JWT settings are invalid
 */
export function verifyAccessToken(token) {
  const { secret } = getTokenConfig();

  return jwt.verify(token, secret, {
    algorithms: ['HS256'],
    issuer: 'filmlog-api',
  });
}
