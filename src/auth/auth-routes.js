import { Router } from 'express';
import {
  createUser,
  findUserCredentialsByLogin,
} from '../users/user-repository.js';
import { hashPassword, verifyPassword } from './password.js';
import { createAccessToken } from './token.js';
import { isValidEmail } from '../validation.js';

const router = Router();

/**
 * Registers a user after validating the submitted profile fields
 * Returns 201 with the created user, 400 for invalid input, or 409 if the
 * username or email is already in use
 */
router.post('/register', async (req, res, next) => {
  const body = req.body;

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some(
      (key) => !['username', 'email', 'password'].includes(key)
    )
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The request body is invalid.',
      },
    });
  }

  const { username, email, password } = body;

  if (
    typeof username !== 'string' ||
    username.length < 3 ||
    username.length > 30 ||
    !isValidEmail(email) ||
    typeof password !== 'string' ||
    password.length < 8 ||
    password.length > 72
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'username, email, or password is invalid.',
      },
    });
  }

  try {
    const passwordHash = await hashPassword(password);
    const user = await createUser({ username, email, passwordHash });

    return res.status(201).json(user);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({
        error: {
          code: 'USERNAME_OR_EMAIL_TAKEN',
          message: 'This username or email is already taken.',
        },
      });
    }

    return next(error);
  }
});

/**
 * Authenticates a user by username or email and returns a bearer access token
 * Returns 400 for invalid input and 401 when the credentials do not match
 */
router.post('/login', async (req, res, next) => {
  const body = req.body;

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !['login', 'password'].includes(key))
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The request body is invalid.',
      },
    });
  }

  const { login, password } = body;

  if (
    typeof login !== 'string' ||
    login.length === 0 ||
    typeof password !== 'string' ||
    password.length === 0
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'login and password are required.',
      },
    });
  }

  try {
    const user = await findUserCredentialsByLogin(login);
    const passwordMatches = user
      ? await verifyPassword(password, user.passwordHash)
      : false;

    if (!passwordMatches) {
      return res.status(401).json({
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Incorrect login or password.',
        },
      });
    }

    const { token, expiresIn } = createAccessToken(user);

    return res.status(200).json({
      token,
      tokenType: 'Bearer',
      expiresIn,
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
