import { Router } from 'express';
import { authenticate } from '../auth/authenticate.js';
import { parsePositiveId } from '../validation.js';
import {
  deleteReviewById,
  findReviewById,
  updateReview,
} from './review-repository.js';
import { validateReviewUpdate } from './review-validation.js';

const router = Router();

/**
 * Sends an error in the format of NFR-11.
 * Returns the response, so a route can simply write `return sendError(...)`.
 *
 * @param {import('express').Response} res - outgoing response
 * @param {number} status - HTTP status code, e.g. 400 or 404
 * @param {string} code - error code the client can check, e.g. 'FORBIDDEN'
 * @param {string} message - short explanation for whoever reads the error
 * @returns {import('express').Response} the response that was sent
 */
function sendError(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

/**
 * Sends the 404 we use when no review has the requested id.
 *
 * @param {import('express').Response} res - outgoing response
 * @returns {import('express').Response} the response that was sent
 */
function sendReviewNotFound(res) {
  return sendError(res, 404, 'REVIEW_NOT_FOUND', 'This review does not exist.');
}

/**
 * Loads the review named by the :id path parameter into req.review.
 * Sends 400 when the id is invalid and 404 when the review does not exist.
 *
 * @param {import('express').Request} req - incoming request
 * @param {import('express').Response} res - outgoing response
 * @param {import('express').NextFunction} next - next middleware callback
 * @returns {Promise<object|void>} an error response, or the result of next()
 */
async function loadReview(req, res, next) {
  const id = parsePositiveId(req.params.id);

  if (id === null) {
    return sendError(
      res,
      400,
      'VALIDATION_ERROR',
      'id must be a positive integer.'
    );
  }

  try {
    const review = await findReviewById(id);

    if (!review) {
      return sendReviewNotFound(res);
    }

    req.review = review;
    return next();
  } catch (error) {
    return next(error);
  }
}

/**
 * Rejects a body that does not match the ReviewUpdate schema.
 * The 400 carries the reason, so the client knows which field to fix.
 *
 * @param {import('express').Request} req - incoming request
 * @param {import('express').Response} res - outgoing response
 * @param {import('express').NextFunction} next - next middleware callback
 * @returns {object|void} a 400 response, or the result of next()
 */
function checkReviewUpdate(req, res, next) {
  const validationError = validateReviewUpdate(req.body);

  if (validationError) {
    return sendError(res, 400, 'VALIDATION_ERROR', validationError);
  }

  return next();
}

/**
 * GET /api/v1/reviews/:id
 * Fetch a single review.
 * Public route — no authentication required.
 * Answers 200 with the review.
 */
router.get('/:id', loadReview, (req, res) => {
  res.status(200).json(req.review);
});

/**
 * PATCH /api/v1/reviews/:id
 * Edit a review; only the fields sent are changed.
 * Only the author may edit it, admins included.
 * Answers 200 with the updated review, or 403 for anyone else.
 */
router.patch(
  '/:id',
  authenticate,
  checkReviewUpdate,
  loadReview,
  async (req, res, next) => {
    if (req.review.userId !== req.user.id) {
      return sendError(
        res,
        403,
        'FORBIDDEN',
        "Only the review's author may edit it."
      );
    }

    try {
      const review = await updateReview(req.review.id, {
        ...req.review,
        ...req.body,
      });

      // The review may have been deleted since it was loaded.
      if (!review) {
        return sendReviewNotFound(res);
      }

      return res.status(200).json(review);
    } catch (error) {
      return next(error);
    }
  }
);

/**
 * DELETE /api/v1/reviews/:id
 * Remove a review.
 * Allowed to the review's author and to admins.
 * Answers 204 with an empty body.
 */
router.delete('/:id', authenticate, loadReview, async (req, res, next) => {
  const isAuthor = req.review.userId === req.user.id;

  if (!isAuthor && req.user.role !== 'admin') {
    return sendError(
      res,
      403,
      'FORBIDDEN',
      "Only the review's author or an admin may delete it."
    );
  }

  try {
    await deleteReviewById(req.review.id);
    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
});

export default router;
