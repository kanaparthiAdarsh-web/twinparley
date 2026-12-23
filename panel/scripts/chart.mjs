// Tokens per day as a small picture, used by the panel and the page. Both colours were checked for
// colour-blind readers and contrast on light and dark. Words and numbers are written beside it.
export const COLORS = { claude: '#d97757', codex: '#5f7ff0' }

/** @param {number} n */
export const short = n => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n))

/** @param {{ day: string, claude: number, codex: number }[]} days */
export function columns(days, width = 420, height = 72) {
  const top = Math.max(1, ...days.map(d => d.claude + d.codex)), slot = width / days.length, w = Math.min(24, slot - 6), room = height - 2
  const bars = days.map((d, i) => {
    const x = i * slot + (slot - w) / 2
    let y = height - 1, out = ''
    const parts = [['claude', d.claude], ['codex', d.codex]].filter(p => p[1])
    parts.forEach(([who, n], k) => {
      const h = Math.max(2, Number(n) / top * room - (k ? 2 : 0)), last = k === parts.length - 1, r = last ? Math.min(4, h, w / 2) : 0
      y -= h
      out += `<path fill="${COLORS[/** @type {'claude' | 'codex'} */ (who)]}" d="M${x} ${y + h}V${y + r}q0 ${-r} ${r} ${-r}H${x + w - r}q${r} 0 ${r} ${r}V${y + h}z"/>`
      if (!last) y -= 2 // a gap keeps the two apart without relying on colour
    })
    return `<g data-i="${i}">${out}<rect x="${i * slot}" width="${slot}" height="${height}" fill="#000" fill-opacity="0"/></g>`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 -1 ${width} ${height + 1}">${bars}<path d="M0 ${height - 0.5}H${width}" stroke="#888" stroke-opacity=".5"/></svg>`
}

/** @param {{ alone: number, claude: number, codex: number }[]} compares How much more (+) or less (-) the team used, in percent; null if never measured. */
export function change(compares) {
  const alone = compares.reduce((n, c) => n + c.alone, 0), team = compares.reduce((n, c) => n + c.claude + c.codex, 0)
  return alone ? Math.round((team / alone - 1) * 100) : null
}
