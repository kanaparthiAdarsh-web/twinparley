import assert from 'node:assert/strict'
export default ({ occurrences: o }) => {
  const bad = x => assert.throws(() => o({ start: '2026-01-01', unit: 'day', count: 2, ...x }), RangeError)
  return [
    ['days across a month', () => assert.deepEqual(o({ start: '2026-02-27', unit: 'day', every: 2, count: 3 }), ['2026-02-27', '2026-03-01', '2026-03-03'])],
    ['weeks', () => assert.deepEqual(o({ start: '2026-12-24', unit: 'week', every: 2, count: 2 }), ['2026-12-24', '2027-01-07'])],
    ['month end goes back', () => assert.deepEqual(o({ start: '2026-01-31', unit: 'month', count: 5 }), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31'])],
    ['months across years', () => assert.deepEqual(o({ start: '2027-08-30', unit: 'month', every: 6, count: 3 }), ['2027-08-30', '2028-02-29', '2028-08-30'])],
    ['leap day yearly', () => assert.deepEqual(o({ start: '2024-02-29', unit: 'year', count: 5 }), ['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29'])],
    ['until included', () => assert.deepEqual(o({ start: '2026-01-01', unit: 'day', until: '2026-01-03' }), ['2026-01-01', '2026-01-02', '2026-01-03'])],
    ['count and until', () => { assert.equal(o({ start: '2026-01-01', unit: 'day', count: 2, until: '2026-01-09' }).length, 2); assert.equal(o({ start: '2026-01-01', unit: 'day', count: 20, until: '2026-01-09' }).length, 9) }],
    ['except uses up count', () => assert.deepEqual(o({ start: '2026-01-01', unit: 'day', count: 3, except: ['2026-01-01', '2026-01-02'] }), ['2026-01-03'])],
    ['until before start', () => assert.deepEqual(o({ start: '2026-01-02', unit: 'day', until: '2026-01-01' }), [])],
    ['needs an end', () => bad({ count: undefined })],
    ['impossible dates', () => { bad({ start: '2026-02-30' }); bad({ start: '2026-13-01' }); bad({ start: '2025-02-29' }); bad({ start: '2026-1-1' }); bad({ start: '2026-01-01T00:00:00Z' }); bad({ start: undefined }) }],
    ['impossible until and except', () => { bad({ until: '2026-02-30' }); bad({ except: ['2026-02-30'] }); bad({ except: ['tomorrow'] }) }],
    ['bad numbers and unit', () => { bad({ every: 0 }); bad({ every: 1.5 }); bad({ count: 0 }); bad({ count: -1 }); bad({ count: 1.5 }); bad({ unit: 'hour' }); bad({ unit: 'toString' }) }],
    ['errors even if until is before start', () => bad({ until: '2025-01-01', except: ['x'] })],
    ['early years', () => assert.deepEqual(o({ start: '0050-01-31', unit: 'month', count: 2 }), ['0050-01-31', '0050-02-28'])],
    ['time zones', () => { const z = process.env.TZ; try { for (const t of ['America/New_York', 'Pacific/Kiritimati']) { process.env.TZ = t; assert.deepEqual(o({ start: '2026-03-07', unit: 'day', count: 3 }), ['2026-03-07', '2026-03-08', '2026-03-09']) } } finally { if (z === undefined) delete process.env.TZ; else process.env.TZ = z } }],
  ]
}
