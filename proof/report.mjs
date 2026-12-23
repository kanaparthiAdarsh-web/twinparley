// Compares the three ways using every saved run.
import { readFileSync } from 'node:fs'

export function summarise(all) {
  const runs = all.filter(r => !r.error?.startsWith('invalid run'))
  const name = r => r.models ? `${r.way} (${r.models.codex})` : r.way
  return Object.fromEntries([...new Set(runs.map(name))].map(way => {
    const rows = runs.filter(r => name(r) === way), sum = k => rows.reduce((a, r) => a + r[k], 0)
    const ok = rows.filter(r => r.accepted).length
    return [way, {
      runs: rows.length, accepted: ok, 'tests passed': `${sum('passed')}/${sum('total')}`,
      'new tokens per run': Math.round(sum('fresh') / rows.length),
      'cached per run': Math.round(sum('cached') / rows.length),
      // Failed runs still cost tokens, so they count here.
      'new tokens per success': ok ? Math.round(sum('fresh') / ok) : 'no success',
      'seconds per run': Math.round(sum('seconds') / rows.length),
    }]
  }))
}

if (process.argv[1]?.endsWith('report.mjs')) {
  console.table(summarise(readFileSync(new URL('../results/runs.jsonl', import.meta.url), 'utf8').trim().split('\n').map(l => JSON.parse(l))))
}
