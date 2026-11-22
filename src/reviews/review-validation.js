/** @type {Set<string>} */
const ALLOWED_REVIEW_FIELDS = new Set(['rating', 'text', 'watchedOn']);

const MIN_RATING = 0.5;
const MAX_RATING = 5;
const MAX_TEXT_LENGTH = 5000;

// YYYY-MM-DD, with a four-digit year that PostgreSQL accepts.
const DATE_PATTERN = /^[1-9]\d{3}-\d{2}-\d{2}$/;

/**
 * Checks that a value is a real JSON object. typeof alone is not enough,
 * because it also says 'object' for null and for arrays.
 *
 * @param {unknown} value - the value to check, usually the request body
 * @returns {boolean} true for a JSON object that is not an array
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Checks a rating: it goes from 0.5 to 5, in 0.5 steps (ReviewInput).
 *
 * @param {unknown} rating - rating sent by the client
 * @returns {boolean} true when the rating is allowed
 */
function isValidRating(rating) {
  return (
    typeof rating === 'number' &&
    rating >= MIN_RATING &&
    rating <= MAX_RATING &&
    Number.isInteger(rating * 2)
  );
}

/**
 * Checks the text of a review, which is optional and limited in length.
 *
 * @param {unknown} text - text sent by the client
 * @returns {boolean} true for null or a string of at most 5000 characters
 */
function isValidText(text) {
  return (
    text === null ||
    (typeof text === 'string' && text.length <= MAX_TEXT_LENGTH)
  );
}

/**
 * Accepts null or a real calendar date written YYYY-MM-DD.
 * A date such as 2024-02-30 is rejected instead of reaching PostgreSQL.
 *
 * @param {unknown} watchedOn - date sent by the client
 * @returns {boolean} true for null or a valid date
 */
function isValidWatchedOn(watchedOn) {
  if (watchedOn === null) {
    return true;
  }

  if (typeof watchedOn !== 'string' || !DATE_PATTERN.test(watchedOn)) {
    return false;
  }

  const date = new Date(`${watchedOn}T00:00:00Z`);

  return (
    !Number.isNaN(date.getTime()) && date.toISOString().startsWith(watchedOn)
  );
}

/**
 * Checks the fields shared by ReviewInput and ReviewUpdate.
 *
 * @param {unknown} body - the request body, as parsed by express.json()
 * @returns {string|null} an error message, or null when the body is valid
 */
function validateReviewFields(body) {
  if (
    !isPlainObject(body) ||
    Object.keys(body).some((key) => !ALLOWED_REVIEW_FIELDS.has(key))
  ) {
    return 'The request body is invalid.';
  }

  if (body.rating !== undefined && !isValidRating(body.rating)) {
    return 'rating must be a value from 0.5 to 5, in 0.5 steps.';
  }

  if (body.text !== undefined && !isValidText(body.text)) {
    return 'text must be a string of at most 5000 characters, or null.';
  }

  if (body.watchedOn !== undefined && !isValidWatchedOn(body.watchedOn)) {
    return 'watchedOn must be a date written YYYY-MM-DD, or null.';
  }

  return null;
}

/**
 * Validates the body of POST /movies/:id/reviews.
 * rating is mandatory, text and watchedOn are optional.
 *
 * @param {unknown} body - body of the POST request
 * @returns {string|null} an error message, or null when the body is valid
 */
export function validateReviewInput(body) {
  const error = validateReviewFields(body);

  if (error) {
    return error;
  }

  return body.rating === undefined ? 'rating is missing.' : null;
}

/**
 * Validates the body of PATCH /reviews/:id.
 * Every field is optional; only the fields sent are changed.
 *
 * @param {unknown} body - body of the PATCH request
 * @returns {string|null} an error message, or null when the body is valid
 */
export function validateReviewUpdate(body) {
  return validateReviewFields(body);
}
