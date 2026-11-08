import assert from 'node:assert/strict';
import { describe, it } from 'mocha';
import {
  validateReviewInput,
  validateReviewUpdate,
} from '../../src/reviews/review-validation.js';

const INVALID_BODY = 'The request body is invalid.';
const INVALID_RATING = 'rating must be a value from 0.5 to 5, in 0.5 steps.';
const INVALID_TEXT =
  'text must be a string of at most 5000 characters, or null.';
const INVALID_WATCHED_ON =
  'watchedOn must be a date written YYYY-MM-DD, or null.';

// ── validateReviewInput ───────────────────────────────────────────────────────

describe('validateReviewInput', () => {
  it('accepts a body with only the mandatory rating (FR-11)', () => {
    assert.equal(validateReviewInput({ rating: 4 }), null);
  });

  it('accepts a complete body', () => {
    const body = {
      rating: 4.5,
      text: 'Great film.',
      watchedOn: '2024-02-29',
    };

    assert.equal(validateReviewInput(body), null);
  });

  it('accepts null for text and watchedOn', () => {
    const body = { rating: 3, text: null, watchedOn: null };

    assert.equal(validateReviewInput(body), null);
  });

  it('rejects a body without a rating', () => {
    assert.equal(
      validateReviewInput({ text: 'No rating.' }),
      'rating is missing.'
    );
  });

  it('rejects a body that is not a JSON object (NFR-4)', () => {
    for (const body of [undefined, null, [], 'text', 42]) {
      assert.equal(validateReviewInput(body), INVALID_BODY);
    }
  });

  it('rejects unexpected fields (NFR-4)', () => {
    assert.equal(validateReviewInput({ rating: 4, userId: 1 }), INVALID_BODY);
  });

  it('accepts the lowest and highest ratings', () => {
    assert.equal(validateReviewInput({ rating: 0.5 }), null);
    assert.equal(validateReviewInput({ rating: 5 }), null);
  });

  it('rejects ratings outside 0.5 to 5 or not in 0.5 steps', () => {
    for (const rating of [0, 0.3, 4.25, 5.5, -1, '4', null, Number.NaN]) {
      assert.equal(validateReviewInput({ rating }), INVALID_RATING);
    }
  });

  it('accepts a text of exactly 5000 characters', () => {
    const body = { rating: 4, text: 'a'.repeat(5000) };

    assert.equal(validateReviewInput(body), null);
  });

  it('rejects a text that is too long or not a string', () => {
    for (const text of ['a'.repeat(5001), 42, ['text'], { value: 'x' }]) {
      assert.equal(validateReviewInput({ rating: 4, text }), INVALID_TEXT);
    }
  });

  it('rejects a watchedOn that is not a real YYYY-MM-DD date', () => {
    const invalidDates = [
      '2024-02-30',
      '2023-02-29',
      '2024-13-01',
      '2024-1-1',
      '24-01-01',
      '0999-01-01',
      '2024-01-01T10:00:00Z',
      '01/02/2024',
      '',
      20240101,
    ];

    for (const watchedOn of invalidDates) {
      assert.equal(
        validateReviewInput({ rating: 4, watchedOn }),
        INVALID_WATCHED_ON
      );
    }
  });
});

// ── validateReviewUpdate ──────────────────────────────────────────────────────

describe('validateReviewUpdate', () => {
  it('accepts an empty body, since only the fields sent are changed (FR-12)', () => {
    assert.equal(validateReviewUpdate({}), null);
  });

  it('accepts a body without a rating', () => {
    const body = { text: null, watchedOn: '2024-03-01' };

    assert.equal(validateReviewUpdate(body), null);
  });

  it('rejects the same invalid values as validateReviewInput', () => {
    assert.equal(validateReviewUpdate(undefined), INVALID_BODY);
    assert.equal(validateReviewUpdate({ id: 3 }), INVALID_BODY);
    assert.equal(validateReviewUpdate({ rating: 7 }), INVALID_RATING);
    assert.equal(validateReviewUpdate({ text: 42 }), INVALID_TEXT);
    assert.equal(
      validateReviewUpdate({ watchedOn: 'yesterday' }),
      INVALID_WATCHED_ON
    );
  });
});
