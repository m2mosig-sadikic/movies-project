import jwt from 'jsonwebtoken';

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

export function createAccessToken(user) {
  const { secret, expiresIn } = getTokenConfig();

  const token = jwt.sign(
    { role: user.role },
    secret,
    {
      algorithm: 'HS256',
      subject: String(user.id),
      issuer: 'filmlog-api',
      expiresIn
    }
  );

  return { token, expiresIn };
}

export function verifyAccessToken(token) {
  const { secret } = getTokenConfig();

  return jwt.verify(token, secret, {
    algorithms: ['HS256'],
    issuer: 'filmlog-api'
  });
}