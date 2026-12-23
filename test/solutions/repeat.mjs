const DAY = 864e5
function make(y, m, d) { const t = new Date(0); t.setUTCFullYear(y, m, d); return t }
const text = t => t.toISOString().slice(0, 10)
function read(s) {
  const m = typeof s === 'string' && /^(\d{4})-(\d\d)-(\d\d)$/.exec(s)
  if (m) { const p = [+m[1], +m[2] - 1, +m[3]], t = make(...p); if (text(t) === s) return p }
  throw new RangeError(`not a date: ${s}`)
}
const whole = n => Number.isSafeInteger(n) && n >= 1
export function occurrences({ start, unit, every = 1, count, until, except = [] }) {
  if (!['day', 'week', 'month', 'year'].includes(unit) || !whole(every)) throw new RangeError('bad unit or every')
  if (count === undefined && until === undefined) throw new RangeError('count or until is needed')
  if (count !== undefined && !whole(count)) throw new RangeError('bad count')
  const [y, m, d] = read(start)
  if (until !== undefined) read(until)
  except.forEach(read)
  const skip = new Set(except), out = []
  for (let i = 0; i < (count ?? Infinity); i++) {
    let t
    if (unit === 'day' || unit === 'week') t = new Date(+make(y, m, d) + i * every * DAY * (unit === 'week' ? 7 : 1))
    else { const mm = m + i * every * (unit === 'year' ? 12 : 1); t = make(y, mm, Math.min(d, make(y, mm + 1, 0).getUTCDate())) }
    const s = text(t)
    if (until !== undefined && s > until) break
    if (!skip.has(s)) out.push(s)
  }
  return out
}
