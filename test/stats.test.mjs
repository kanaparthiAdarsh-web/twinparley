import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { columns, short } from '../panel/scripts/chart.mjs'
import { change, stats } from '../panel/scripts/stats.mjs'

const now = new Date(2026, 11, 23, 15).getTime(), home = mkdtempSync(join(tmpdir(), 'duo-h-'))
test('graphs: nothing recorded means nothing claimed', () => {
  const s = stats(mkdtempSync(join(tmpdir(), 'duo-s-')), { now, home })
  assert.deepEqual([s.jobs, s.compares, s.chat, change(s.compares), s.days.length, s.days.at(-1).day], [0, [], null, null, 14, '2026-12-23'])
  assert.doesNotMatch(columns(s.days), /NaN|fill="#d97757"/)
})
test('graphs: tokens fall on their day, and only finished pairs are compared', () => {
  const dir = mkdtempSync(join(tmpdir(), 'duo-s-'))
  const job = (id, j) => { mkdirSync(join(dir, '.duo/jobs', id), { recursive: true }); writeFileSync(join(dir, '.duo/jobs', id, 'job.json'), typeof j === 'string' ? j : JSON.stringify({ goal: 'g', state: 'done', ...j })) }
  job('a', { started: now, tokens: { claude: 100, codex: 200 }, alone: { agent: 'codex', state: 'done', tokens: 150 } })
  job('b', { started: now, tokens: { claude: 1, codex: 1 }, alone: { agent: 'claude', state: 'failed', tokens: 9000 } })
  job('c', { started: now - 40 * 864e5, tokens: { claude: 7, codex: 7 } })
  job('d', '{ half written')
  const s = stats(dir, { now, home })
  assert.deepEqual(s.days.at(-1), { day: '2026-12-23', claude: 9101, codex: 351 })
  assert.equal(s.compares.length, 1)
  assert.equal(change(s.compares), 100) // more is shown as more
  assert.equal(change([{ alone: 200, claude: 50, codex: 50 }]), -50)
  const svg = columns(s.days)
  assert.match(svg, /#d97757/); assert.match(svg, /#5f7ff0/); assert.doesNotMatch(svg, /NaN/)
  assert.deepEqual([short(999), short(1500), short(2.5e6)], ['999', '2k', '2.5M'])
})
