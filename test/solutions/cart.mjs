const whole = n => Number.isSafeInteger(n) && n >= 0
const pct = (cents, p) => Number((BigInt(cents) * BigInt(Math.round(p * 100)) * 2n + 10000n) / 20000n)
export function checkout(items, { coupons = [], taxPercent = 0 } = {}) {
  for (const { price, qty } of items) if (!whole(price) || !whole(qty)) throw new RangeError('bad price or quantity')
  const left = items.map(i => i.price * i.qty)
  for (const { type, value, id } of coupons) {
    if (type === 'percent' ? !(value >= 0 && value <= 100) : !whole(value)) throw new RangeError('bad coupon')
    const base = left.map((n, k) => (id === undefined || items[k].id === id ? n : 0))
    const all = base.reduce((a, b) => a + b, 0)
    if (!all) continue
    const off = type === 'percent' ? pct(all, value) : Math.min(value, all)
    const parts = base.map((n, k) => { const x = BigInt(off) * BigInt(n); return { k, give: Number(x / BigInt(all)), lost: x % BigInt(all) } })
    let missing = off - parts.reduce((a, p) => a + p.give, 0)
    for (const p of [...parts].sort((a, b) => (a.lost < b.lost ? 1 : a.lost > b.lost ? -1 : a.k - b.k))) { if (!missing) break; p.give++; missing-- }
    for (const p of parts) left[p.k] -= p.give
  }
  const lines = items.map((i, k) => { const gross = i.price * i.qty, net = left[k]; return { id: i.id, gross, discount: gross - net, net, tax: i.taxFree ? 0 : pct(net, taxPercent) } })
  const sum = f => lines.reduce((a, l) => a + l[f], 0)
  const subtotal = sum('gross'), discount = sum('discount'), tax = sum('tax')
  return { lines, subtotal, discount, tax, total: subtotal - discount + tax }
}
