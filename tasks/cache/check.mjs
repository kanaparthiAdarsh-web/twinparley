import assert from 'node:assert/strict'
export default ({ Cache }) => {
  const make = (max, ttl = 100) => { const c = { t: 0 }; c.cache = new Cache(max, ttl, () => c.t); return c }
  return [
    ['stores and returns itself', () => { const { cache } = make(2); assert.equal(cache.set('a', 1), cache); assert.equal(cache.get('a'), 1) }],
    ['removes least recently used', () => { const { cache } = make(2); cache.set('a', 1).set('b', 2); cache.get('a'); cache.set('c', 3); assert.deepEqual(['a', 'b', 'c'].map(k => cache.has(k)), [true, false, true]) }],
    ['replacing does not remove another', () => { const { cache } = make(2); cache.set('a', 1).set('b', 2).set('b', 3); assert.equal(cache.get('a'), 1); assert.equal(cache.get('b'), 3) }],
    ['replacing makes it most recent', () => { const { cache } = make(2); cache.set('a', 1).set('b', 2).set('a', 3).set('c', 4); assert.equal(cache.has('b'), false); assert.equal(cache.get('a'), 3) }],
    ['expires exactly at ttl', () => { const c = make(2); c.cache.set('a', 1); c.t = 99; assert.equal(c.cache.has('a'), true); c.t = 100; assert.equal(c.cache.has('a'), false); assert.equal(c.cache.get('a'), undefined) }],
    ['get does not restart time', () => { const c = make(2); c.cache.set('a', 1); c.t = 60; c.cache.get('a'); c.t = 100; assert.equal(c.cache.get('a'), undefined) }],
    ['replacing restarts time', () => { const c = make(2); c.cache.set('a', 1); c.t = 60; c.cache.set('a', 2); c.t = 159; assert.equal(c.cache.get('a'), 2) }],
    ['has does not change order', () => { const { cache } = make(2); cache.set('a', 1).set('b', 2); cache.has('a'); cache.set('c', 3); assert.equal(cache.has('a'), false); assert.equal(cache.has('b'), true) }],
    ['stored undefined and false', () => { const { cache } = make(2); cache.set('a', undefined).set('b', false); assert.equal(cache.has('a'), true); assert.equal(cache.has('b'), true); assert.equal(cache.size, 2) }],
    ['size ignores expired', () => { const c = make(3); c.cache.set('a', 1); c.t = 50; c.cache.set('b', 2); c.t = 100; assert.equal(c.cache.size, 1) }],
    ['expired goes before live', () => { const c = make(2); c.cache.set('old', 1); c.t = 50; c.cache.set('live', 2); c.cache.get('old'); c.t = 100; c.cache.set('new', 3); assert.equal(c.cache.get('live'), 2); assert.equal(c.cache.get('new'), 3) }],
    ['max 0', () => { const { cache } = make(0); cache.set('a', 1); assert.equal(cache.has('a'), false); assert.equal(cache.size, 0) }],
  ]
}
