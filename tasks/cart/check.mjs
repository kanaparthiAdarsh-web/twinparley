import assert from 'node:assert/strict'
export default ({ checkout: c }) => {
  const i = (id, price, qty = 1, taxFree) => ({ id, price, qty, ...(taxFree && { taxFree }) })
  const d = r => r.lines.map(l => l.discount), sum = a => a.reduce((x, y) => x + y, 0)
  return [
    ['empty cart', () => assert.deepEqual(c([]), { lines: [], subtotal: 0, discount: 0, tax: 0, total: 0 })],
    ['plain total', () => assert.deepEqual(c([i('a', 250, 2)], { taxPercent: 10 }), { lines: [{ id: 'a', gross: 500, discount: 0, net: 500, tax: 50 }], subtotal: 500, discount: 0, tax: 50, total: 550 })],
    ['shares missing cents', () => assert.deepEqual(d(c([i('a', 100), i('b', 100), i('c', 100)], { coupons: [{ type: 'fixed', value: 100 }] })), [34, 33, 33])],
    ['largest lost fraction first', () => assert.deepEqual(d(c([i('a', 100), i('b', 200), i('c', 500)], { coupons: [{ type: 'fixed', value: 10 }] })), [1, 3, 6])],
    ['percent rounds once per coupon', () => assert.deepEqual(d(c([i('a', 5), i('b', 5)], { coupons: [{ type: 'percent', value: 10 }] })), [1, 0])],
    ['half up', () => assert.equal(c([i('a', 25)], { coupons: [{ type: 'percent', value: 10 }] }).discount, 3)],
    ['coupons in order', () => {
      assert.equal(c([i('a', 1000)], { coupons: [{ type: 'percent', value: 50 }, { type: 'fixed', value: 100 }] }).total, 400)
      assert.equal(c([i('a', 1000)], { coupons: [{ type: 'fixed', value: 100 }, { type: 'percent', value: 50 }] }).total, 450)
    }],
    ['one item only', () => assert.deepEqual(d(c([i('a', 100), i('b', 100)], { coupons: [{ type: 'percent', value: 25, id: 'b' }] })), [0, 25])],
    ['shares by what is left', () => assert.deepEqual(d(c([i('a', 100), i('b', 100)], { coupons: [{ type: 'fixed', value: 100, id: 'a' }, { type: 'fixed', value: 50 }] })), [100, 50])],
    ['never below zero', () => { const r = c([i('a', 100), i('b', 50)], { coupons: [{ type: 'fixed', value: 999 }, { type: 'percent', value: 10 }, { type: 'fixed', value: 5, id: 'a' }] }); assert.deepEqual(d(r), [100, 50]); assert.equal(r.total, 0) }],
    ['unknown item does nothing', () => assert.equal(c([i('a', 100)], { coupons: [{ type: 'fixed', value: 10, id: 'z' }] }).total, 100)],
    ['tax per line and tax free', () => { const r = c([i('a', 5), i('b', 5), i('c', 100, 1, true)], { taxPercent: 10 }); assert.deepEqual(r.lines.map(l => l.tax), [1, 1, 0]); assert.equal(r.total, 112) }],
    ['exact decimals', () => { assert.equal(c([i('a', 1000)], { taxPercent: 1.15 }).tax, 12); assert.equal(c([i('a', 50)], { coupons: [{ type: 'percent', value: 8.99 }] }).discount, 4); assert.equal(c([i('a', 10000)], { taxPercent: 8.25 }).tax, 825); assert.equal(c([i('a', 5000)], { taxPercent: 2.01 }).tax, 101); assert.equal(c([i('a', 1000)], { coupons: [{ type: 'percent', value: 4.35 }] }).discount, 44) }],
    ['large amounts stay exact', () => { const r = c([i('a', 900000000001), i('b', 900000000003), i('c', 7)], { coupons: [{ type: 'fixed', value: 1000000000001 }] }); assert.equal(sum(d(r)), 1000000000001); assert.deepEqual(d(r), [499999999998, 499999999999, 4]) }],
    ['bad input', () => {
      for (const bad of [i('a', -1), i('a', 1.5), i('a', 1, -1), i('a', 1, 0.5), i('a', NaN), i('a', '5')]) assert.throws(() => c([bad]), RangeError)
      for (const x of [{ type: 'percent', value: 101 }, { type: 'percent', value: -1 }, { type: 'fixed', value: 1.5 }, { type: 'fixed', value: -5 }]) assert.throws(() => c([i('a', 100)], { coupons: [x] }), RangeError)
    }],
    ['input unchanged', () => { const items = [i('a', 100)], o = { coupons: [{ type: 'fixed', value: 5 }] }, b = JSON.stringify([items, o]); c(items, o); assert.equal(JSON.stringify([items, o]), b) }],
  ]
}
