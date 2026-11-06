import { Router } from 'express';
import { authenticate } from '../auth/authenticate.js';
import { verifyAccessToken } from '../auth/token.js';
import {
  findPublicLists,
  createList,
  findListById,
  updateList,
  deleteListById,
  addMovieToList,
  removeMovieFromList,
} from './list-repository.js';
import { findMovieById } from '../movies/movie-repository.js';

const router = Router();

/**
 * Middleware d'authentification optionnelle pour GET /lists/:id.
 * Contrairement à 'authenticate', il ne bloque pas avec 401 si le token est absent.
 */
function optionalAuthenticate(req, res, next) {
  const authorization = req.get('authorization');
  const match = authorization?.match(/^Bearer\s+(\S+)$/i);

  if (match) {
    try {
      const claims = verifyAccessToken(match[1]);
      req.user = { id: Number(claims.sub), role: claims.role };
    } catch {
      // Ignorer l'erreur, l'utilisateur sera traité comme un visiteur non authentifié
    }
  }
  return next();
}

/**
 * GET /api/v1/lists
 * Explore public lists (FR-18)
 */
router.get('/', async (req, res, next) => {
  const page = req.query.page !== undefined ? Number(req.query.page) : 1;
  const limit = req.query.limit !== undefined ? Number(req.query.limit) : 20;

  if (
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'page or limit parameters are invalid.',
      },
    });
  }

  try {
    const { data, total } = await findPublicLists(page, limit);
    return res.status(200).json({ data, page, limit, total });
  } catch (error) {
    return next(error);
  }
});

/**
 * POST /api/v1/lists
 * Create a new list (FR-15)
 */
router.post('/', authenticate, async (req, res, next) => {
  const body = req.body;
  const allowedFields = new Set(['name', 'description', 'isPublic']);

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !allowedFields.has(key))
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The request body is invalid.',
      },
    });
  }

  const { name, description, isPublic } = body;

  if (typeof name !== 'string' || name.length === 0 || name.length > 100) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'name is required and must be under 100 characters.',
      },
    });
  }

  if (
    description !== undefined &&
    description !== null &&
    typeof description !== 'string'
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'description must be a string.',
      },
    });
  }

  if (isPublic !== undefined && typeof isPublic !== 'boolean') {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'isPublic must be a boolean.',
      },
    });
  }

  try {
    const list = await createList({
      ownerId: req.user.id,
      name,
      description: description ?? null,
      isPublic: isPublic ?? false,
    });
    return res.status(201).json(list);
  } catch (error) {
    return next(error);
  }
});

/**
 * GET /api/v1/lists/:id
 * Fetch a single list with its movies (FR-19).
 */
router.get('/:id', optionalAuthenticate, async (req, res, next) => {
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
    const list = await findListById(id);

    // BR-3 : Une liste privée est traitée comme inexistante (404) pour les autres
    if (!list || (!list.isPublic && list.ownerId !== req.user?.id)) {
      return res.status(404).json({
        error: { code: 'LIST_NOT_FOUND', message: 'This list does not exist.' },
      });
    }

    return res.status(200).json(list);
  } catch (error) {
    return next(error);
  }
});

/**
 * PATCH /api/v1/lists/:id
 * Edit a list (FR-16)
 */
router.patch('/:id', authenticate, async (req, res, next) => {
  const id = Number(req.params.id);
  const body = req.body;
  const allowedFields = new Set(['name', 'description', 'isPublic']);

  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'id must be a positive integer.',
      },
    });
  }

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !allowedFields.has(key))
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The request body is invalid.',
      },
    });
  }

  const { name, description, isPublic } = body;

  if (
    name !== undefined &&
    (typeof name !== 'string' || name.length === 0 || name.length > 100)
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'name must be between 1 and 100 characters.',
      },
    });
  }

  if (
    description !== undefined &&
    description !== null &&
    typeof description !== 'string'
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'description must be a string.',
      },
    });
  }

  if (isPublic !== undefined && typeof isPublic !== 'boolean') {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'isPublic must be a boolean.',
      },
    });
  }

  try {
    const list = await findListById(id);

    if (!list || (!list.isPublic && list.ownerId !== req.user.id)) {
      return res.status(404).json({
        error: { code: 'LIST_NOT_FOUND', message: 'This list does not exist.' },
      });
    }

    if (list.ownerId !== req.user.id) {
      return res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: "Only the list's owner may edit it.",
        },
      });
    }

    const updatedList = await updateList(id, {
      name: name ?? list.name,
      description: description !== undefined ? description : list.description,
      isPublic: isPublic ?? list.isPublic,
    });

    return res.status(200).json(updatedList);
  } catch (error) {
    return next(error);
  }
});

/**
 * DELETE /api/v1/lists/:id
 * Remove a list (FR-16, FR-21)
 */
router.delete('/:id', authenticate, async (req, res, next) => {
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
    const list = await findListById(id);

    if (
      !list ||
      (!list.isPublic &&
        list.ownerId !== req.user.id &&
        req.user.role !== 'admin')
    ) {
      return res.status(404).json({
        error: { code: 'LIST_NOT_FOUND', message: 'This list does not exist.' },
      });
    }

    if (list.ownerId !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: "Only the list's owner or an admin may delete it.",
        },
      });
    }

    await deleteListById(id);
    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
});

/**
 * PUT /api/v1/lists/:id/movies/:movieId
 * Insert a movie into a list (FR-17)
 */
router.put('/:id/movies/:movieId', authenticate, async (req, res, next) => {
  const listId = Number(req.params.id);
  const movieId = Number(req.params.movieId);

  if (
    !Number.isSafeInteger(listId) ||
    listId <= 0 ||
    !Number.isSafeInteger(movieId) ||
    movieId <= 0
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'List ID and Movie ID must be positive integers.',
      },
    });
  }

  try {
    const list = await findListById(listId);

    if (!list || (!list.isPublic && list.ownerId !== req.user.id)) {
      return res.status(404).json({
        error: { code: 'LIST_NOT_FOUND', message: 'This list does not exist.' },
      });
    }

    if (list.ownerId !== req.user.id) {
      return res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: "Only the list's owner may change it.",
        },
      });
    }

    const movie = await findMovieById(movieId);
    if (!movie) {
      return res.status(404).json({
        error: {
          code: 'MOVIE_NOT_FOUND',
          message: 'This movie does not exist.',
        },
      });
    }

    await addMovieToList(listId, movieId);

    // Récupérer la liste à jour
    const updatedList = await findListById(listId);
    return res.status(201).json(updatedList);
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({
        error: {
          code: 'MOVIE_ALREADY_IN_LIST',
          message: 'The list already contains this movie.',
        },
      });
    }
    return next(error);
  }
});

/**
 * DELETE /api/v1/lists/:id/movies/:movieId
 * Take a movie out of a list (FR-17)
 */
router.delete('/:id/movies/:movieId', authenticate, async (req, res, next) => {
  const listId = Number(req.params.id);
  const movieId = Number(req.params.movieId);

  if (
    !Number.isSafeInteger(listId) ||
    listId <= 0 ||
    !Number.isSafeInteger(movieId) ||
    movieId <= 0
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'List ID and Movie ID must be positive integers.',
      },
    });
  }

  try {
    const list = await findListById(listId);

    if (!list || (!list.isPublic && list.ownerId !== req.user.id)) {
      return res.status(404).json({
        error: { code: 'LIST_NOT_FOUND', message: 'This list does not exist.' },
      });
    }

    if (list.ownerId !== req.user.id) {
      return res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: "Only the list's owner may change it.",
        },
      });
    }

    const removed = await removeMovieFromList(listId, movieId);

    if (!removed) {
      return res.status(404).json({
        error: {
          code: 'MOVIE_NOT_IN_LIST',
          message: 'The list does not contain this movie.',
        },
      });
    }

    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
});

export default router;
