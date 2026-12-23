import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { isLimit } from '../panel/scripts/agents.mjs'
import { talkItOver } from '../panel/scripts/debate.mjs'
import { current, MODELS, newJob, report, work } from '../panel/scripts/hub.mjs'

const NONE = { fiveHour: null, week: null }, FULL = { fiveHour: { used: 100, resetsAt: Date.now() + 3600000 }, week: null }
const git = (cwd, ...a) => { const r = spawnSync('git', a, { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout }
function folder(settings) {
  const dir = mkdtempSync(join(tmpdir(), 'duo-hub-'))
  git(dir, 'init', '-q')
  writeFileSync(join(dir, 'a.txt'), 'one\ntwo\nthree\nfour\nfive\nsix\nseven\n')
  writeFileSync(join(dir, 'gone.txt'), 'x\n')
  git(dir, 'add', '.')
  git(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'start')
  if (settings) { mkdirSync(join(dir, '.duo')); writeFileSync(join(dir, '.duo/settings.json'), JSON.stringify(settings)) }
  return dir
}
// Pretend agents. `act(info)` does the worker's edits; `find` gives a reviewer's findings.
function pretend({ act = () => {}, find = () => [], test: check = () => ({ ok: true, tail: '' }), limits = { claude: NONE, codex: NONE }, skill } = {}) {
  const calls = []
  return { calls, limits: async () => ({ missing: [], ...limits }), test: async (cwd, command) => check(cwd, command), skill: async id => skill?.(id) ?? '',
    session: (agent, cwd, write) => {
      const s = {}
      return async (prompt, schema, ms, model) => {
        const info = { agent, cwd, write, prompt, model, turn: (s.n = (s.n ?? 0) + 1), kind: schema.properties.findings ? 'review' : schema.properties.summary ? 'work' : 'talk' }
        calls.push(info)
        const data = info.kind === 'review' ? { findings: await find(info) } : info.kind === 'work' ? { summary: 'Works.', problem: '', ...(await act(info)) } : await act(info)
        return { data, usage: { input: 100, cached: 40, output: 10 } }
      }
    } }
}
const put = (i, name, text) => writeFileSync(join(i.cwd, name), text)
const part = (name, more) => ({ name, task: `make ${name}`, ...more })
const go = (dir, ask, use) => work(dir, newJob(dir, { goal: 'a goal', ...ask }), use)

test('hub: parts run together on both agents, and join without touching saved or staged work', async () => {
  const dir = folder({ mode: 'light', main: 'both' })
  writeFileSync(join(dir, 'a.txt'), 'ONE\ntwo\nthree\nfour\nfive\nsix\nseven\n') // unsaved work of the person
  writeFileSync(join(dir, 'staged.txt'), 's\n'); git(dir, 'add', 'staged.txt')
  writeFileSync(join(dir, 'new.txt'), 'n\n')
  let together = 0, most = 0
  const use = pretend({ act: async i => {
    assert.match(readFileSync(join(i.cwd, 'a.txt'), 'utf8'), /^ONE/)
    assert.ok(existsSync(join(i.cwd, 'new.txt')))
    most = Math.max(most, ++together); await new Promise(ok => setTimeout(ok, 300)); together--
    if (i.prompt.includes('make last')) put(i, 'a.txt', readFileSync(join(i.cwd, 'a.txt'), 'utf8').replace('seven', 'SEVEN'))
    else put(i, 'made.txt', 'made\n')
  } })
  const before = git(dir, 'rev-parse', 'HEAD')
  const job = await go(dir, { parts: [part('last'), part('made')], test: 'check' }, use)
  assert.equal(job.state, 'done', report(job))
  assert.equal(most, 2)
  assert.deepEqual(new Set(job.parts.map(p => p.agent)), new Set(['claude', 'codex']))
  assert.match(readFileSync(join(dir, 'a.txt'), 'utf8'), /^ONE[\s\S]*SEVEN/)
  assert.ok(existsSync(join(dir, 'made.txt')))
  assert.equal(git(dir, 'rev-parse', 'HEAD'), before)
  assert.equal(git(dir, 'diff', '--cached', '--name-only').trim(), 'staged.txt')
  assert.equal(git(dir, 'worktree', 'list').trim().split('\n').length, 1)
  assert.equal(existsSync(join(dir, '.duo/work')), false)
  assert.equal(job.joined, 'passed')
  assert.deepEqual(job.tokens, { claude: 70, codex: 70 })
  const shared = readFileSync(join(dir, '.duo/combined.md'), 'utf8')
  assert.match(shared, /Claude: .*Team part/); assert.match(shared, /Codex: .*Team part/)
  assert.equal(current(dir).state, 'done')
})

test('hub: the same lines changed twice are never overwritten; the work is kept', async () => {
  const dir = folder({ mode: 'light' })
  const use = pretend({ act: async i => { await new Promise(ok => setTimeout(ok, 200)); put(i, 'a.txt', `${i.prompt.includes('make x') ? 'X' : 'Y'}\n`) } })
  const job = await go(dir, { parts: [part('x'), part('y')] }, use)
  assert.deepEqual(job.parts.map(p => p.state).sort(), ['done', 'failed'])
  const lost = job.parts.find(p => p.state === 'failed')
  assert.match(lost.note, /same lines/)
  assert.ok(existsSync(join(dir, '.duo/jobs', job.id, `${lost.name}.patch`)))
  assert.equal(job.state, 'needs you')
})

test('hub: a failing test moves up to stronger models, then stops without joining', async () => {
  const dir = folder({ mode: 'light', main: 'codex' })
  const use = pretend({ act: i => put(i, 'b.txt', `${i.turn}`), test: cwd => ({ ok: readFileSync(join(cwd, 'b.txt'), 'utf8') === '2', tail: 'boom' }) })
  const ok = await go(dir, { parts: [part('b')], test: 't' }, use)
  assert.equal(ok.state, 'done')
  assert.deepEqual(use.calls.map(c => c.model), MODELS.codex.slice(0, 2))
  assert.match(use.calls[1].prompt, /boom/)
  const dir2 = folder({ mode: 'light', main: 'codex' })
  const bad = pretend({ act: i => put(i, 'b.txt', `${i.turn}`), test: () => ({ ok: false, tail: 'boom' }) })
  const job = await go(dir2, { parts: [part('b'), part('c', { after: ['b'] })], test: 't' }, bad)
  assert.deepEqual(bad.calls.map(c => c.model), MODELS.codex)
  assert.deepEqual(job.parts.map(p => p.state), ['failed', 'skipped'])
  assert.equal(existsSync(join(dir2, 'b.txt')), false)
})

test('hub: in full mode the other agent checks, without write access, and points are fixed', async () => {
  const dir = folder({ mode: 'full', main: 'claude' })
  const use = pretend({ act: i => put(i, 'b.txt', `${i.turn}`), find: () => [{ problem: 'wrong', example: '1' }] })
  const job = await go(dir, { parts: [part('b')] }, use)
  assert.deepEqual(use.calls.map(c => [c.agent, c.kind, c.write]), [['claude', 'work', true], ['codex', 'review', false], ['claude', 'work', true]])
  assert.match(job.parts[0].check, /Codex raised 1/)
  assert.equal(readFileSync(join(dir, 'b.txt'), 'utf8'), '2')
})

test('hub: when one runs out in the middle, the other carries on from the same files', async () => {
  const dir = folder({ mode: 'full', main: 'claude' })
  const use = pretend({ act: i => {
    if (i.agent === 'claude') { put(i, 'half.txt', 'half'); throw new Error("You've hit your session limit") }
    assert.ok(existsSync(join(i.cwd, 'half.txt'))); put(i, 'b.txt', 'b')
  } })
  const job = await go(dir, { parts: [part('b')] }, use)
  assert.equal(job.state, 'done', report(job))
  assert.equal(job.parts[0].agent, 'codex')
  assert.match(job.parts[0].note, /Claude ran out of limit, so Codex carried on/)
  assert.match(job.parts[0].check, /Claude cannot work now/)
})

test('hub: both out of limit pauses the job, and finished parts stay done', async () => {
  const dir = folder({ mode: 'light' })
  const job = await go(dir, { parts: [part('b')] }, pretend({ limits: { claude: FULL, codex: FULL } }))
  assert.equal(job.state, 'paused')
  assert.match(job.note, /First back: C/)
  assert.equal(job.parts[0].state, 'waiting')
  const one = await go(dir, { parts: [part('b')] }, pretend({ limits: { claude: FULL, codex: NONE }, act: i => put(i, 'b.txt', '') }))
  assert.equal(one.parts[0].agent, 'codex')
  const dir2 = folder({ mode: 'light' })
  const mid = await go(dir2, { parts: [part('b'), part('c', { after: ['b'] })] }, pretend({ act: i => { if (i.prompt.includes('only this part, in the current folder:\nmake c')) throw new Error('usage limit reached'); put(i, 'b.txt', '1') } }))
  assert.deepEqual([mid.state, ...mid.parts.map(p => p.state)], ['paused', 'done', 'waiting'])
})

test('hub: one that breaks is replaced once, then the part fails plainly; nothing done is not success', async () => {
  const dir = folder({ mode: 'light', main: 'claude' })
  const job = await go(dir, { parts: [part('b')] }, pretend({ act: () => { throw new Error('crashed') } }))
  assert.equal(job.parts[0].state, 'failed')
  assert.match(job.parts[0].note, /Codex carried on.*crashed/)
  const lazy = await go(dir, { parts: [part('b')] }, pretend())
  assert.match(lazy.parts[0].note, /changed no files/)
})

test('hub: ultra talks first, and an open disagreement is shown and left to the person', async () => {
  const dir = folder({ mode: 'ultra', main: 'claude' })
  const seen = []
  const talk = agree => pretend({ act: i => {
    if (i.kind === 'work') { put(i, 'b.txt', 'b'); return }
    const c = join(dir, '.duo/debate.json'); if (existsSync(c)) seen.push(JSON.parse(readFileSync(c, 'utf8')))
    if (i.prompt.startsWith('Question')) return { answer: 'plan A', risks: [] }
    if (i.prompt.startsWith('Your partner disagrees')) return { accept: agree, answer: 'plan B', dispute: 'no' }
    return { agree: false, objection: 'too slow' }
  } })
  const use = talk(true)
  const job = await go(dir, { parts: [part('b')] }, use)
  assert.equal(job.talk.answer, 'plan B')
  assert.match(use.calls.find(c => c.kind === 'work').prompt, /plan B/)
  assert.equal(use.calls.find(c => c.kind === 'work').model, MODELS.claude[1])
  assert.equal(seen[0].codex, 'too slow')
  assert.equal(existsSync(join(dir, '.duo/debate.json')), false)
  const open = await go(dir, { parts: [] }, talk(false))
  assert.deepEqual([open.state, open.talk.agreed, open.talk.rounds], ['needs you', false, 3])
  assert.ok(existsSync(join(dir, '.duo/debate.json')))
  assert.match(report(open), /user decides[\s\S]*Codex: too slow/)
})

test('hub: refuses bad requests, off mode and folders without Git', async () => {
  const dir = folder({ mode: 'off' })
  assert.throws(() => newJob(dir, { goal: 'x' }), /off/)
  const on = folder()
  assert.throws(() => newJob(on, { goal: ' ' }), /empty/)
  assert.throws(() => newJob(on, { goal: 'x', parts: [part('../up')] }), /short name/)
  assert.throws(() => newJob(on, { goal: 'x', parts: [part('a', { after: ['b'] }), part('b')] }), /listed before/)
  const plain = mkdtempSync(join(tmpdir(), 'duo-plain-'))
  assert.match((await go(plain, { parts: [part('b')] }, pretend())).note, /does not use Git/)
})

test('hub: stop ends the work and leaves the project as it was', async () => {
  const dir = folder({ mode: 'light' })
  let job
  const use = pretend({ act: async i => { put(i, 'b.txt', 'b'); writeFileSync(join(dir, '.duo/jobs', job.id, 'stop'), ''); await new Promise(ok => setTimeout(ok, 800)); throw new Error('killed') } })
  job = newJob(dir, { goal: 'g', parts: [part('b')] })
  await work(dir, job, use)
  assert.equal(job.state, 'stopped')
  assert.equal(git(dir, 'status', '--porcelain').trim(), '')
})

test('limits are told apart from other errors', () => {
  for (const t of ["You've hit your usage limit.", "You've hit your limit · resets 3pm", 'Claude usage limit reached', "You've hit your weekly limit"]) assert.ok(isLimit(t), t)
  for (const t of ['time limit reached', 'context limit', 'crashed']) assert.ok(!isLimit(t), t)
})

test('hub: a comparison measures one agent on the same start and joins only the team', async () => {
  const dir = folder({ mode: 'light', main: 'codex' })
  const use = pretend({ act: i => { const alone = i.prompt.startsWith('Do this whole job'); assert.equal(existsSync(join(i.cwd, 'b.txt')), false); put(i, alone ? 'alone.txt' : 'b.txt', 'x') } })
  const job = await go(dir, { parts: [part('b')], compare: true }, use)
  assert.deepEqual([job.state, job.alone.state, job.alone.tokens, job.tokens], ['done', 'done', 70, { claude: 0, codex: 70 }])
  assert.equal(existsSync(join(dir, 'alone.txt')), false)
  assert.ok(existsSync(join(dir, 'b.txt')))
  assert.match(report(job), /compared with Claude alone: done, 70 new tokens/)
  assert.throws(() => newJob(dir, { goal: 'x', compare: true }), /needs parts/)
})
