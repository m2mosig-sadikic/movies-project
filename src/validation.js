export function isValidEmail(email) {
  if (typeof email !== 'string' || email.length > 255 || /\s/.test(email)) {
    return false;
  }

  const atIndex = email.indexOf('@');

  if (atIndex <= 0 || atIndex !== email.lastIndexOf('@')) {
    return false;
  }

  const domainLabels = email.slice(atIndex + 1).split('.');

  return (
    domainLabels.length >= 2 && domainLabels.every((label) => label.length > 0)
  );
}

// Largest value a PostgreSQL INTEGER column can hold.
const MAX_DATABASE_ID = 2147483647;
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/**
 * Reads a resource id from a path parameter (NFR-4).
 *
 * @param {string} value - raw path parameter
 * @returns {number|null} the id, or null when it is not a positive integer
 */
export function parsePositiveId(value) {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    return null;
  }

  const id = Number(value);

  return id <= MAX_DATABASE_ID ? id : null;
}

/**
 * Reads an optional positive integer from a query parameter.
 *
 * @param {unknown} value - raw query parameter
 * @param {number} defaultValue - value used when the parameter is absent
 * @returns {number|null} the number, or null when it is invalid
 */
function parsePositiveInteger(value, defaultValue) {
  if (value === undefined) {
    return defaultValue;
  }

  const number = Number(value);

  return Number.isSafeInteger(number) && number >= 1 ? number : null;
}

/**
 * Reads the page and limit query parameters (NFR-10).
 *
 * @param {object} query - req.query
 * @returns {{ page: number, limit: number }|null} null when a value is invalid
 */
export function parsePagination(query) {
  const page = parsePositiveInteger(query.page, DEFAULT_PAGE);
  const limit = parsePositiveInteger(query.limit, DEFAULT_LIMIT);

  if (page === null || limit === null || limit > MAX_LIMIT) {
    return null;
  }

  return { page, limit };
}
