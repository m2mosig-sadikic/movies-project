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
 */
function optionalAuthenticate(req, res, next) {
  const authorization = req.get('authorization');
  const match = authorization ? authorization.match(/^Bearer\s+(\S+)$/i) : null;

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

// ============================================================================
// HELPERS POUR REDUIRE LA DUPLICATION SONARQUBE (Syntaxe classique)
// ============================================================================

function validateBaseListBody(req, res) {
  const body = req.body;
  const allowedFields = new Set(['name', 'description', 'isPublic']);

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !allowedFields.has(key))
  ) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The request body is invalid.',
      },
    });
    return false;
  }

  if (
    body.description !== undefined &&
    body.description !== null &&
    typeof body.description !== 'string'
  ) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'description must be a string.',
      },
    });
    return false;
  }

  if (body.isPublic !== undefined && typeof body.isPublic !== 'boolean') {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'isPublic must be a boolean.',
      },
    });
    return false;
  }

  return true;
}

function checkListAccess(res, list, userId, actionStr) {
  if (!list || (!list.isPublic && list.ownerId !== userId)) {
    res.status(404).json({
      error: { code: 'LIST_NOT_FOUND', message: 'This list does not exist.' },
    });
    return false;
  }
  if (list.ownerId !== userId) {
    res.status(403).json({
      error: {
        code: 'FORBIDDEN',
        message: `Only the list's owner may ${actionStr} it.`,
      },
    });
    return false;
  }
  return true;
}

// ============================================================================
// ROUTES
// ============================================================================

/**
 * GET /api/v1/lists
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
 */
router.post('/', authenticate, async (req, res, next) => {
  if (!validateBaseListBody(req, res)) return;

  const { name, description, isPublic } = req.body;

  if (typeof name !== 'string' || name.length === 0 || name.length > 100) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'name is required and must be under 100 characters.',
      },
    });
  }

  try {
    const list = await createList({
      ownerId: req.user.id,
      name: name,
      description: description !== undefined ? description : null,
      isPublic: isPublic !== undefined ? isPublic : false,
    });
    return res.status(201).json(list);
  } catch (error) {
    return next(error);
  }
});

/**
 * GET /api/v1/lists/:id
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
    const userId = req.user && req.user.id ? req.user.id : null; // NOSONAR

    if (!list || (!list.isPublic && list.ownerId !== userId)) {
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
 */
router.patch('/:id', authenticate, async (req, res, next) => {
  const id = Number(req.params.id);

  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'id must be a positive integer.',
      },
    });
  }

  if (!validateBaseListBody(req, res)) return;

  const { name, description, isPublic } = req.body;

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

  try {
    const list = await findListById(id);

    if (!checkListAccess(res, list, req.user.id, 'edit')) return;

    const updatedList = await updateList(id, {
      name: name !== undefined ? name : list.name,
      description: description !== undefined ? description : list.description,
      isPublic: isPublic !== undefined ? isPublic : list.isPublic,
    });

    return res.status(200).json(updatedList);
  } catch (error) {
    return next(error);
  }
});

/**
 * DELETE /api/v1/lists/:id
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

    if (!checkListAccess(res, list, req.user.id, 'change')) return;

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

    if (!checkListAccess(res, list, req.user.id, 'change')) return;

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
