// Who can work now. One agent out of limit: the other carries on. Both out: work stops.
// An unknown limit never counts as used up.
/** @typedef {{ used: number, resetsAt: number } | null} Limit */
/** @typedef {{ fiveHour: Limit, week: Limit }} Limits */

/** When the agent can work again, or 0 if it can now. @param {Limits} limits @param {number} now */
const blockedUntil = (limits, now) =>
  Math.max(0, ...[limits.fiveHour, limits.week].flatMap(l => (l && l.used >= 100 && l.resetsAt > now ? [l.resetsAt] : [])))

/** @param {Limits} claude @param {Limits} codex @param {number} now @returns {{ can: ('claude' | 'codex')[], back: { name: string, at: number } | null }} */
export function whoCanWork(claude, codex, now) {
  const all = [
    { id: /** @type {const} */ ('claude'), name: 'Claude', at: blockedUntil(claude, now) },
    { id: /** @type {const} */ ('codex'), name: 'Codex', at: blockedUntil(codex, now) },
  ]
  const out = all.filter(a => a.at).sort((a, b) => a.at - b.at)
  return { can: all.filter(a => !a.at).map(a => a.id), back: out[0] ? { name: out[0].name, at: out[0].at } : null }
}
