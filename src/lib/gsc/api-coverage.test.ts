import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { coverageFor } from './api-queries';

const row = { grain: 'date', first_date: '2026-01-01', last_date: '2026-11-29', day_count: 330, missing_dates: ['2026-11-10'] };

describe('Search Console API coverage', () => {
  it('a missing day inside the range makes coverage partial, not full', () => {
    const c = coverageFor([row], 'date', { start: '2026-11-01', end: '2026-11-20' } as never);
    assert.equal(c.extent, 'partial');
    assert.deepEqual(c.missing, ['2026-11-10']);
  });
  it('a range with no gaps inside first..last is full', () => {
    assert.equal(coverageFor([row], 'date', { start: '2026-11-11', end: '2026-11-20' } as never).extent, 'full');
  });
  it('a range outside stored dates has no coverage', () => {
    assert.equal(coverageFor([row], 'date', { start: '2025-01-01', end: '2025-01-31' } as never).extent, 'none');
  });
});
