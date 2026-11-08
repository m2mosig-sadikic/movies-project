import { verifyAccessToken } from './token.js';

/**
 * Reads the user from the "Authorization: Bearer <token>" header.
 *
 * @param {object} req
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
 * Like authenticate, for routes that visitors may call too: a valid token
 * fills req.user, and a missing or invalid one leaves the request anonymous.
 */
export function optionalAuthenticate(req, res, next) {
  const user = readUser(req);

  if (user) {
    req.user = user;
  }

  return next();
}
