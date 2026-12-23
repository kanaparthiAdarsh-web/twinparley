// Uses fake agents, so it costs no tokens.
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { parseCodex } from '../proof/agents.mjs'
import { meter } from '../proof/meter.mjs'
import { summarise } from '../proof/report.mjs'
import { runOne, score, taskNames } from '../proof/run.mjs'
import { MAX_ROUNDS, OPINION, PLAN, REPLY, REVIEW } from '../proof/ways.mjs'

const solution = t => new URL(`./solutions/${t}.mjs`, import.meta.url)
const usage = { input: 100, cached: 60, output: 10 }
const folder = () => mkdtempSync(join(tmpdir(), 'duo-test-'))

for (const task of taskNames()) test(`${task}: hidden tests accept a right answer and reject the start`, () => {
  const good = folder()
  cpSync(solution(task), join(good, 'index.mjs'))
  assert.deepEqual(score(task, good).filter(r => !r.ok), [])
  const start = folder()
  cpSync(new URL(`../tasks/${task}/start`, import.meta.url), start, { recursive: true })
  assert.ok(score(task, start).some(r => !r.ok))
})

test('scoring blocks agent code from writing files or starting programs', () => {
  const dir = folder()
  writeFileSync(join(dir, 'index.mjs'), `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(join(dir, 'bad'))}, 'x'); export const parseCsv = () => []`)
  assert.match(score('csv', dir)[0].why, /restricted|permission/i)
  writeFileSync(join(dir, 'index.mjs'), `import { execSync } from 'node:child_process'; execSync('echo hi'); export const parseCsv = () => []`)
  assert.match(score('csv', dir)[0].why, /restricted|permission/i)
})

// Codex solves the task on its first turn that is allowed to edit; Claude answers from a script.
const fake = (claude, calls = [], reply = { agree: false, plan: ['p2'], disputes: ['no'] }) => cwd => ({
  async codex(prompt, schema) {
    calls.push(['codex', schema])
    if (!schema) cpSync(solution('csv'), join(cwd, 'index.mjs'))
    return { data: schema === PLAN ? { plan: ['p'], risks: ['r'] } : schema === REPLY ? reply : 'done', usage }
  },
  async claude(prompt, schema) { calls.push(['claude', schema]); return { data: claude(schema), usage } },
})
const calm = s => s === REVIEW ? { findings: [] } : s === PLAN ? { plan: ['q'], risks: [] } : { agree: true, objections: [] }

test('alone uses only Codex, twice', async () => {
  const calls = []
  const r = await runOne('csv', 'alone', { open: fake(calm, calls) })
  assert.equal(r.accepted, true)
  assert.deepEqual(calls.map(c => c[0]), ['codex', 'codex'])
  assert.equal(r.fresh, 100)
})

test('review asks for a fix only when there are findings', async () => {
  assert.equal((await runOne('csv', 'review', { open: fake(calm) })).calls, 2)
  const r = await runOne('csv', 'review', { open: fake(() => ({ findings: [{ problem: 'p', example: 'e' }] })) })
  assert.equal(r.calls, 3)
  assert.equal(r.findings, 1)
})

test('debate stops at agreement', async () => {
  const r = await runOne('csv', 'debate', { open: fake(calm) })
  assert.deepEqual([r.rounds, r.agreed, r.accepted], [0, true, true])
})

test('endless disagreement stops at the round limit and says so', async () => {
  const calls = []
  const r = await runOne('csv', 'debate', { open: fake(s => s === OPINION ? { agree: false, objections: ['o'] } : calm(s), calls) })
  assert.deepEqual([r.rounds, r.agreed, r.accepted], [MAX_ROUNDS, false, true])
  assert.equal(calls.filter(c => c[1] === REPLY).length, MAX_ROUNDS)
})

test('each limit stops the job and the run is not accepted', async () => {
  const open = fake(calm)
  for (const [limits, why] of [[{ calls: 1, tokens: 1e9, ms: 1e9 }, /call/], [{ calls: 9, tokens: 50, ms: 1e9 }, /token/], [{ calls: 9, tokens: 1e9, ms: 0 }, /time/]]) {
    const r = await runOne('csv', 'alone', { open, limits })
    assert.match(r.error, why)
    assert.equal(r.accepted, false)
  }
})

test('a run that changes nothing is invalid and left out of the report', async () => {
  const r = await runOne('csv', 'alone', { open: () => ({ codex: async () => ({ data: 'done', usage }) }) })
  assert.match(r.error, /invalid run/)
  assert.equal(r.accepted, false)
  assert.deepEqual(summarise([r]), {})
})

test('an agent that opens the hidden tests is not accepted', async () => {
  const r = await runOne('csv', 'alone', { open: cwd => ({ async codex() { cpSync(solution('csv'), join(cwd, 'index.mjs')); return { data: '', usage, raw: 'type C:\\\\x\\\\tasks\\\\csv\\\\check.mjs' } } }) })
  assert.deepEqual([r.peeked, r.passed === r.total, r.accepted], [true, true, false])
})

test('a run never changes the task files', async () => {
  const file = new URL('../tasks/csv/start/index.mjs', import.meta.url), before = readFileSync(file, 'utf8')
  await runOne('csv', 'alone', { open: fake(calm) })
  assert.equal(readFileSync(file, 'utf8'), before)
})

test('reads Codex output and separates cached tokens', async () => {
  const out = '{"type":"thread.started","thread_id":"t1"}\nnoise\n{"type":"turn.completed","usage":{"input_tokens":9,"cached_input_tokens":4,"output_tokens":2}}\n'
  assert.deepEqual(parseCodex(out), { id: 't1', usage: { input: 9, cached: 4, output: 2 } })
  const m = meter({ a: async () => ({ data: 1, usage }) })
  await m.agents.a('')
  assert.equal(m.fresh(), 50)
})

test('report counts failed runs in the cost of a success', () => {
  const base = { way: 'alone', passed: 1, total: 2, cached: 0, seconds: 1 }
  const s = summarise([{ ...base, accepted: true, fresh: 100 }, { ...base, accepted: false, fresh: 300 }])
  assert.equal(s.alone['new tokens per success'], 400)
})
