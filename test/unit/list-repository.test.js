import assert from 'node:assert/strict';
import { describe, it } from 'mocha';
import esmock from 'esmock';

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Builds a mock pool that returns the given rows on the next query call.
 * Each entry in the queue is consumed in order — one per pool.query call.
 * Every call is also recorded, so that tests can check the SQL parameters.
 *
 * @param {Array<{ rows?: object[], rowCount?: number }>} queue
 * @returns {{ module: { pool: object }, queries: Array<{ text: string, params: unknown[] }> }}
 */
function mockPool(queue) {
  const results = [...queue];
  const queries = [];

  const pool = {
    query: async (text, params) => {
      queries.push({ text, params });
      const next = results.shift();
      return {
        rows: next.rows ?? [],
        rowCount: next.rowCount ?? next.rows?.length ?? 0,
      };
    },
  };

  return { module: { pool }, queries };
}

/**
 * Loads the list repository with a mock pool.
 *
 * @param {Array<{ rows?: object[], rowCount?: number }>} queue
 * @returns {Promise<object>} the repository functions and the recorded queries
 */
async function loadRepository(queue) {
  const mock = mockPool(queue);
  const repository = await esmock('../../src/lists/list-repository.js', {
    '../../src/db/pool.js': mock.module,
  });

  return { ...repository, queries: mock.queries };
}

const list = {
  id: 3,
  ownerId: 7,
  name: 'Top picks of 2024',
  description: null,
  isPublic: true,
  createdAt: '2026-10-22T20:00:00Z',
  updatedAt: '2026-10-25T10:30:00Z',
};

// ── findListsByOwnerId ────────────────────────────────────────────────────────

describe('findListsByOwnerId', () => {
  it('returns a page of the lists of a user with a total count (FR-20)', async () => {
    const { findListsByOwnerId } = await loadRepository([
      { rows: [{ total: 1 }] },
      { rows: [list] },
    ]);

    const result = await findListsByOwnerId(7, false, 1, 20);

    assert.equal(result.total, 1);
    assert.deepEqual(result.data, [list]);
  });

  it('passes the private-lists flag and turns page and limit into LIMIT and OFFSET', async () => {
    const { findListsByOwnerId, queries } = await loadRepository([
      { rows: [{ total: 25 }] },
      { rows: [] },
    ]);

    await findListsByOwnerId(7, true, 3, 10);

    assert.match(queries[0].text, /owner_id = \$1 AND \(is_public OR \$2\)/);
    assert.deepEqual(queries[0].params, [7, true]);
    assert.match(queries[1].text, /ORDER BY created_at DESC/);
    assert.deepEqual(queries[1].params, [7, true, 10, 20]);
  });
});
