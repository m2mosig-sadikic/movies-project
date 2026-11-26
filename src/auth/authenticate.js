import { verifyAccessToken } from './token.js';

/**
 * Reads the user from the "Authorization: Bearer <token>" header
 *
 * @param {import('express').Request} req - incoming request
 * @returns {{ id: number, role: string }|null} null when the token is absent,
 *   invalid or expired
 */
function readUser(req) {
  const authorization = req.get('authorization');
  const match = authorization?.match(/^Bearer\s+(\S+)$/i);

  if (!match) {
    return null;
  }

  try {
    const claims = verifyAccessToken(match[1]);
    const id = Number(claims.sub);

    if (
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      !['user', 'admin'].includes(claims.role)
    ) {
      return null;
    }

    return { id, role: claims.role };
  } catch {
    return null;
  }
}

/**
 * Requires a valid access token and attaches its user to the request
 *
 * @param {import('express').Request} req - incoming request
 * @param {import('express').Response} res - outgoing response
 * @param {import('express').NextFunction} next - next middleware callback
 * @returns {object|void} an unauthorized response, or the result of next()
 */
export function authenticate(req, res, next) {
  const user = readUser(req);

  if (!user) {
    return res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message: 'The token is absent, invalid or expired.',
      },
    });
  }

  req.user = user;
  return next();
}

/**
 * Attaches the user when a valid token is present without requiring authentication
 *
 * @param {import('express').Request} req - incoming request
 * @param {import('express').Response} res - outgoing response
 * @param {import('express').NextFunction} next - next middleware callback
 * @returns {object|void} the result of next()
 */
export function optionalAuthenticate(req, res, next) {
  const user = readUser(req);

  if (user) {
    req.user = user;
  }

  return next();
}
