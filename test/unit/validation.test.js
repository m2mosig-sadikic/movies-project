import assert from 'node:assert/strict';
import { describe, it } from 'mocha';
import { parsePagination, parsePositiveId } from '../../src/validation.js';

// ── parsePositiveId ───────────────────────────────────────────────────────────

describe('parsePositiveId', () => {
  it('returns the id for a positive integer', () => {
    assert.equal(parsePositiveId('1'), 1);
    assert.equal(parsePositiveId('42'), 42);
  });

  it('accepts the largest id a PostgreSQL INTEGER can hold', () => {
    assert.equal(parsePositiveId('2147483647'), 2147483647);
  });

  it('returns null for anything else (NFR-4)', () => {
    const invalidIds = [
      '0',
      '-1',
      '1.5',
      'abc',
      '',
      '01',
      '1e3',
      ' 1',
      '2147483648',
      '9007199254740993',
      undefined,
    ];

    for (const value of invalidIds) {
      assert.equal(parsePositiveId(value), null);
    }
  });
});

// ── parsePagination ───────────────────────────────────────────────────────────

describe('parsePagination', () => {
  it('uses page 1 and limit 20 by default (NFR-10)', () => {
    assert.deepEqual(parsePagination({}), { page: 1, limit: 20 });
  });

  it('reads page and limit from the query', () => {
    assert.deepEqual(parsePagination({ page: '3', limit: '50' }), {
      page: 3,
      limit: 50,
    });
  });

  it('accepts a limit of 100', () => {
    assert.deepEqual(parsePagination({ limit: '100' }), {
      page: 1,
      limit: 100,
    });
  });

  it('returns null for invalid values (NFR-4)', () => {
    const invalidQueries = [
      { page: '0' },
      { page: '-2' },
      { page: '1.5' },
      { page: 'abc' },
      { limit: '0' },
      { limit: '101' },
      { limit: '' },
    ];

    for (const query of invalidQueries) {
      assert.equal(parsePagination(query), null);
    }
  });
});
