import { Router } from 'express';
import {
  findUserById,
  findPublicUserById,
  findUserCredentialsById,
  updateUser,
  deleteUserById,
} from './user-repository.js';
import { authenticate, optionalAuthenticate } from '../auth/authenticate.js';
import { hashPassword, verifyPassword } from '../auth/password.js';
import { findListsByOwnerId } from '../lists/list-repository.js';
import { findReviewsByUserId } from '../reviews/review-repository.js';
import {
  isValidEmail,
  parsePagination,
  parsePositiveId,
} from '../validation.js';

const router = Router();

/**
 * Returns the authenticated user's account details
 */
router.get('/me', authenticate, async (req, res, next) => {
  try {
    const user = await findUserById(req.user.id);

    if (!user) {
      return res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'The token is absent, invalid or expired.',
        },
      });
    }

    return res.status(200).json(user);
  } catch (error) {
    return next(error);
  }
});

/**
 * Updates the authenticated user's profile requiring the current password
 * when changing the password
 */
router.patch('/me', authenticate, async (req, res, next) => {
  const body = req.body;
  const allowedFields = new Set([
    'username',
    'email',
    'password',
    'currentPassword',
  ]);

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).length === 0 ||
    Object.keys(body).some((key) => !allowedFields.has(key))
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The request body is invalid.',
      },
    });
  }

  const { username, email, password, currentPassword } = body;

  if (
    (username !== undefined &&
      (typeof username !== 'string' ||
        username.length < 3 ||
        username.length > 30)) ||
    (email !== undefined && !isValidEmail(email)) ||
    (password !== undefined &&
      (typeof password !== 'string' ||
        password.length < 8 ||
        password.length > 72)) ||
    (currentPassword !== undefined && typeof currentPassword !== 'string') ||
    (password !== undefined && currentPassword === undefined)
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'One or more profile fields are invalid.',
      },
    });
  }

  try {
    const currentUser = await findUserCredentialsById(req.user.id);

    if (!currentUser) {
      return res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'The token is absent, invalid or expired.',
        },
      });
    }

    if (
      password !== undefined &&
      !(await verifyPassword(currentPassword, currentUser.passwordHash))
    ) {
      return res.status(401).json({
        error: {
          code: 'WRONG_PASSWORD',
          message: 'The current password does not match.',
        },
      });
    }

    const passwordHash =
      password === undefined
        ? currentUser.passwordHash
        : await hashPassword(password);

    const updatedUser = await updateUser(req.user.id, {
      username: username ?? currentUser.username,
      email: email ?? currentUser.email,
      passwordHash,
    });

    return res.status(200).json(updatedUser);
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
 * Deletes the authenticated user's account after verifying their password
 */
router.delete('/me', authenticate, async (req, res, next) => {
  const body = req.body;

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    !Object.hasOwn(body, 'password') ||
    typeof body.password !== 'string' ||
    body.password.length === 0
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'password is required.',
      },
    });
  }

  try {
    const user = await findUserCredentialsById(req.user.id);

    if (!user) {
      return res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'The token is absent, invalid or expired.',
        },
      });
    }

    if (!(await verifyPassword(body.password, user.passwordHash))) {
      return res.status(401).json({
        error: {
          code: 'WRONG_PASSWORD',
          message: 'The password does not match.',
        },
      });
    }

    await deleteUserById(req.user.id);
    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
});

/**
 * Returns the public profile for a user identified by their id
 */
router.get('/:id', async (req, res, next) => {
  const id = Number(req.params.id);

  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'id must be a positive integer.',
      },
    });
  }

  try {
    const user = await findPublicUserById(id);

    if (!user) {
      return res.status(404).json({
        error: {
          code: 'USER_NOT_FOUND',
          message: 'This user does not exist.',
        },
      });
    }

    return res.status(200).json(user);
  } catch (error) {
    return next(error);
  }
});

/**
 * Validates a user id and pagination query then stores them on the request
 * Sends 400 for invalid input and 404 if the user does not exist
 *
 * @param {import('express').Request} req - incoming request
 * @param {import('express').Response} res - outgoing response
 * @param {import('express').NextFunction} next - next middleware callback
 * @returns {object|void} an error response, or the result of next()
 */
async function loadOwnerPage(req, res, next) {
  const id = parsePositiveId(req.params.id);

  if (id === null) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'id must be a positive integer.',
      },
    });
  }

  const pagination = parsePagination(req.query);

  if (!pagination) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'One or more query parameters are invalid.',
      },
    });
  }

  try {
    const user = await findPublicUserById(id);

    if (!user) {
      return res.status(404).json({
        error: {
          code: 'USER_NOT_FOUND',
          message: 'This user does not exist.',
        },
      });
    }

    req.ownerId = id;
    req.pagination = pagination;
    return next();
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/v1/users/:id/reviews
 * Returns a user's reviews newest first and this route is public
 */
router.get('/:id/reviews', loadOwnerPage, async (req, res, next) => {
  const { page, limit } = req.pagination;

  try {
    const { data, total } = await findReviewsByUserId(req.ownerId, page, limit);
    return res.status(200).json({ data, page, limit, total });
  } catch (error) {
    return next(error);
  }
});

/**
 * GET /api/v1/users/:id/lists
 * Returns a user's lists newest first and the owner can also see private lists
 */
router.get(
  '/:id/lists',
  optionalAuthenticate,
  loadOwnerPage,
  async (req, res, next) => {
    const { page, limit } = req.pagination;
    const isOwner = req.user?.id === req.ownerId;

    try {
      const { data, total } = await findListsByOwnerId(
        req.ownerId,
        isOwner,
        page,
        limit
      );
      return res.status(200).json({ data, page, limit, total });
    } catch (error) {
      return next(error);
    }
  }
);

export default router;
