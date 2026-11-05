import { verifyAccessToken } from './token.js';

export function authenticate(req, res, next) {
  const authorization = req.get('authorization');
  const match = authorization?.match(/^Bearer\s+(\S+)$/i);

  if (!match) {
    return res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message: 'The token is absent, invalid or expired.',
      },
    });
  }

  try {
    const claims = verifyAccessToken(match[1]);
    const id = Number(claims.sub);

    if (
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      !['user', 'admin'].includes(claims.role)
    ) {
      throw new Error('Invalid token claims');
    }

    req.user = { id, role: claims.role };
    return next();
  } catch {
    return res.status(401).json({
      error: {
        code: 'UNAUTHORIZED',
        message: 'The token is absent, invalid or expired.',
      },
    });
  }
}
