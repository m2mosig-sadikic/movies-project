import { Router } from 'express';
import { authenticate } from '../auth/authenticate.js';
import {
  createMovie,
  findMovieById,
  findMovies,
  updateMovie,
  deleteMovieById,
  findReviewsByMovieId,
  createReview,
} from './movie-repository.js';

const router = Router();

/** @type {Set<string>} */
const ALLOWED_MOVIE_FIELDS = new Set([
  'title',
  'year',
  'genres',
  'director',
  'synopsis',
  'runtimeMinutes',
]);

/**
 * Validates individual movie field values.
 *
 * @param {object} body
 * @returns {string|null}
 */
function validateMovieFieldValues(body) {
  if (
    body.title !== undefined &&
    (typeof body.title !== 'string' || body.title.length === 0)
  ) {
    return 'title must be a non-empty string.';
  }

  if (
    body.year !== undefined &&
    (!Number.isInteger(body.year) || body.year < 1888)
  ) {
    return 'year must be a valid integer.';
  }

  if (
    body.genres !== undefined &&
    (!Array.isArray(body.genres) ||
      body.genres.some((g) => typeof g !== 'string'))
  ) {
    return 'genres must be an array of strings.';
  }

  if (
    body.director !== undefined &&
    (typeof body.director !== 'string' || body.director.length === 0)
  ) {
    return 'director must be a non-empty string.';
  }

  if (
    body.synopsis !== undefined &&
    (typeof body.synopsis !== 'string' || body.synopsis.length === 0)
  ) {
    return 'synopsis must be a non-empty string.';
  }

  if (
    body.runtimeMinutes !== undefined &&
    body.runtimeMinutes !== null &&
    (!Number.isInteger(body.runtimeMinutes) || body.runtimeMinutes < 1)
  ) {
    return 'runtimeMinutes must be a positive integer or null.';
  }

  return null;
}

/**
 * Validates a movie input body against the spec (FR-9, NFR-4).
 * Returns an error message string if invalid, null if valid.
 *
 * @param {object} body
 * @param {string[]} requiredFields - fields that must be present
 * @returns {string|null}
 */
function validateMovieBody(body, requiredFields) {
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !ALLOWED_MOVIE_FIELDS.has(key))
  ) {
    return 'The request body is invalid.';
  }

  for (const field of requiredFields) {
    if (body[field] === undefined) return `${field} is missing.`;
  }

  return validateMovieFieldValues(body);
}

/**
 * Checks that the caller has the admin role.
 * Sends 403 if not. Must be used after authenticate.
 */
function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({
      error: {
        code: 'FORBIDDEN',
        message: 'This action is reserved to admins.',
      },
    });
  }
  return next();
}

/**
 * GET /api/v1/movies
 * Browse, search, filter and sort movies (FR-5, FR-6, FR-7).
 * Public route — no authentication required.
 */
router.get('/', async (req, res, next) => {
  const { q, genre, sort, order } = req.query;
  const year =
    req.query.year !== undefined ? Number(req.query.year) : undefined;
  const minRating =
    req.query.minRating !== undefined ? Number(req.query.minRating) : undefined;
  const page = req.query.page !== undefined ? Number(req.query.page) : 1;
  const limit = req.query.limit !== undefined ? Number(req.query.limit) : 20;

  const validSorts = ['title', 'year', 'averageRating'];
  const validOrders = ['asc', 'desc'];

  if (
    (year !== undefined && (!Number.isInteger(year) || year < 1)) ||
    (minRating !== undefined &&
      (Number.isNaN(minRating) || minRating < 0.5 || minRating > 5)) ||
    (sort !== undefined && !validSorts.includes(sort)) ||
    (order !== undefined && !validOrders.includes(order)) ||
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'One or more query parameters are invalid.',
      },
    });
  }

  try {
    const { data, total } = await findMovies({
      q,
      genre,
      year,
      minRating,
      sort,
      order,
      page,
      limit,
    });
    return res.status(200).json({ data, page, limit, total });
  } catch (error) {
    return next(error);
  }
});

/**
 * POST /api/v1/movies
 * Add a new movie to the catalog (FR-9).
 * Restricted to admins.
 */
router.post('/', authenticate, requireAdmin, async (req, res, next) => {
  const required = ['title', 'year', 'genres', 'director', 'synopsis'];
  const validationError = validateMovieBody(req.body, required);

  if (validationError) {
    return res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: validationError },
    });
  }

  try {
    const movie = await createMovie(req.body);
    return res.status(201).json(movie);
  } catch (error) {
    return next(error);
  }
});

/**
 * GET /api/v1/movies/:id
 * Fetch a single movie with its averageRating and reviewCount (FR-8).
 * Public route.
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
    const movie = await findMovieById(id);

    if (!movie) {
      return res.status(404).json({
        error: {
          code: 'MOVIE_NOT_FOUND',
          message: 'This movie does not exist.',
        },
      });
    }

    return res.status(200).json(movie);
  } catch (error) {
    return next(error);
  }
});

/**
 * PUT /api/v1/movies/:id
 * Fully replace a movie (FR-9).
 * Restricted to admins.
 */
router.put('/:id', authenticate, requireAdmin, async (req, res, next) => {
  const id = Number(req.params.id);

  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'id must be a positive integer.',
      },
    });
  }

  const required = ['title', 'year', 'genres', 'director', 'synopsis'];
  const validationError = validateMovieBody(req.body, required);

  if (validationError) {
    return res.status(400).json({
      error: { code: 'VALIDATION_ERROR', message: validationError },
    });
  }

  try {
    const movie = await updateMovie(id, req.body);

    if (!movie) {
      return res.status(404).json({
        error: {
          code: 'MOVIE_NOT_FOUND',
          message: 'This movie does not exist.',
        },
      });
    }

    return res.status(200).json(movie);
  } catch (error) {
    return next(error);
  }
});

/**
 * DELETE /api/v1/movies/:id
 * Remove a movie and its reviews from every list (FR-9).
 * Restricted to admins.
 */
router.delete('/:id', authenticate, requireAdmin, async (req, res, next) => {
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
    const deleted = await deleteMovieById(id);

    if (!deleted) {
      return res.status(404).json({
        error: {
          code: 'MOVIE_NOT_FOUND',
          message: 'This movie does not exist.',
        },
      });
    }

    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
});

/**
 * GET /api/v1/movies/:id/reviews
 * Browse the reviews of a movie, newest first (FR-10).
 * Public route — no authentication required.
 */
router.get('/:id/reviews', async (req, res, next) => {
  const id = Number(req.params.id);

  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'id must be a positive integer.',
      },
    });
  }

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
        message: 'One or more query parameters are invalid.',
      },
    });
  }

  try {
    // Verify the movie exists before listing its reviews
    const movie = await findMovieById(id);

    if (!movie) {
      return res.status(404).json({
        error: {
          code: 'MOVIE_NOT_FOUND',
          message: 'This movie does not exist.',
        },
      });
    }

    const { data, total } = await findReviewsByMovieId(id, page, limit);
    return res.status(200).json({ data, page, limit, total });
  } catch (error) {
    return next(error);
  }
});

/** @type {Set<string>} */
const ALLOWED_REVIEW_FIELDS = new Set(['rating', 'text', 'watchedOn']);

/**
 * POST /api/v1/movies/:id/reviews
 * Post a review for a movie (FR-11, BR-1).
 * Requires authentication — visitors cannot write reviews.
 */
router.post('/:id/reviews', authenticate, async (req, res, next) => {
  const id = Number(req.params.id);

  if (!Number.isSafeInteger(id) || id <= 0) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'id must be a positive integer.',
      },
    });
  }

  const body = req.body;

  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !ALLOWED_REVIEW_FIELDS.has(key))
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'The request body is invalid.',
      },
    });
  }

  const { rating, text, watchedOn } = body;

  // rating is mandatory; must be 0.5 to 5 in 0.5 steps (BR-1, ReviewInput)
  if (
    rating === undefined ||
    typeof rating !== 'number' ||
    rating < 0.5 ||
    rating > 5 ||
    (rating * 2) % 1 !== 0
  ) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'rating must be a value from 0.5 to 5, in 0.5 steps.',
      },
    });
  }

  if (text !== undefined && text !== null && typeof text !== 'string') {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'text must be a string.',
      },
    });
  }

  if (text !== undefined && text !== null && text.length > 5000) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'text must not exceed 5000 characters.',
      },
    });
  }

  try {
    // Verify the movie exists before creating a review
    const movie = await findMovieById(id);

    if (!movie) {
      return res.status(404).json({
        error: {
          code: 'MOVIE_NOT_FOUND',
          message: 'This movie does not exist.',
        },
      });
    }

    const review = await createReview({
      userId: req.user.id,
      movieId: id,
      rating,
      text: text ?? null,
      watchedOn: watchedOn ?? null,
    });

    return res.status(201).json(review);
  } catch (error) {
    // Unique constraint violation — user already reviewed this movie (BR-1)
    if (error.code === '23505') {
      return res.status(409).json({
        error: {
          code: 'REVIEW_ALREADY_EXISTS',
          message: 'You have already written a review for this movie.',
        },
      });
    }

    return next(error);
  }
});

export default router;
