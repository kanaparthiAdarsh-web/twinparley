import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { isLimit } from '../panel/scripts/agents.mjs'
import { talkItOver } from '../panel/scripts/debate.mjs'
import { again, current, MODELS, newJob, report, squeeze, work } from '../panel/scripts/hub.mjs'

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
  assert.deepEqual(bad.calls.map(c => c.model), [...MODELS.codex.slice(0, 2), MODELS.claude[2]], 'the last try goes to the other agent')
  assert.match(bad.calls[2].prompt, /make b[\s\S]*Codex did this part[\s\S]*boom/)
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
  const mid = await go(dir2, { parts: [part('b'), part('c', { after: ['b'] })] }, pretend({ act: i => { if (i.prompt.includes('\nmake c')) throw new Error('usage limit reached'); put(i, 'b.txt', '1') } }))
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

const phase = (name, size, after = []) => ({ name, task: `make ${name}`, after, size })
// Pretend planning: `plan(info)` answers the lead, `view(info)` the partner.
const planning = (plan, view, more = {}) => pretend({ ...more, act: i => {
  if (i.kind === 'work') return more.act ? more.act(i) : put(i, `${/^make (\S+)/m.exec(i.prompt)?.[1] ?? 'fixed'}.txt`, 'x')
  return i.prompt.startsWith('Plan this job') || /whole (corrected|new) plan/.test(i.prompt) ? { dispute: '', ...plan(i) } : view(i)
} })

test('hub: the agents argue until they agree, then phases get fitting models, one final check, a report, and all sessions close', async () => {
  const dir = folder({ mode: 'full', main: 'claude' })
  let views = 0, closed = 0
  const use = planning(i => i.prompt.startsWith('Plan') ? { plan: 'first', phases: [phase('a', 'top')] } : { plan: 'second', phases: [phase('a', 'small'), phase('b', 'top', ['a'])] },
    () => (++views < 2 ? { understood: 'one phase', agree: false, objection: 'too big a model' } : { understood: 'two phases', agree: true, objection: '' }))
  const session = use.session
  use.session = (...a) => Object.assign(session(...a), { close: () => closed++ })
  const job = await go(dir, { plan: true }, use)
  assert.equal(job.state, 'done', report(job))
  assert.deepEqual([job.talk.agreed, job.talk.rounds, job.talk.answer], [true, 1, 'second'])
  const work = use.calls.filter(c => c.kind === 'work'), checks = use.calls.filter(c => c.kind === 'review')
  assert.deepEqual(work.map(c => c.model), [MODELS.claude[0], MODELS.claude[2]])
  assert.deepEqual(checks.map(c => [c.agent, c.write, c.model]), [['codex', false, MODELS.codex[2]], ['claude', false, MODELS.claude[2]]], 'both bosses check everything, Codex first')
  assert.match(report(job), /Codex and Claude both agree it is finished/)
  assert.match(checks[0].prompt, /a\.txt[\s\S]*b\.txt/)
  assert.equal(closed, 6) // two planners, two workers, two checkers
  const shared = readFileSync(join(dir, '.duo/combined.md'), 'utf8')
  assert.match(shared, /## Reports\n\n- .*Team job done: a goal\. Agreed: second.*Left: nothing\..*\n\n## Changes/)
})

test('hub: what the final check finds is given out as new work', async () => {
  const dir = folder({ mode: 'full' })
  const use = pretend({ act: i => put(i, /^make (\S+)/m.exec(i.prompt)?.[1] ?? 'missing.txt', 'x'), find: i => existsSync(join(dir, 'missing.txt')) ? [] : [{ problem: 'no missing.txt', example: 'open it' }] })
  const job = await go(dir, { parts: [part('b'), part('c')] }, use)
  assert.deepEqual(job.parts.map(p => [p.name, p.state]), [['b', 'done'], ['c', 'done'], ['final-check', 'done'], ['fix-check', 'done']])
  assert.ok(existsSync(join(dir, 'missing.txt')))
  assert.equal(job.state, 'done')
  const wrongPoint = await go(folder({ mode: 'full' }), { parts: [part('b'), part('c')] }, pretend({ act: i => { const m = /^make (\S+)/m.exec(i.prompt); if (m) put(i, m[1], 'x') }, find: () => [{ problem: 'p', example: 'e' }] }))
  assert.deepEqual([wrongPoint.state, wrongPoint.parts.at(-1).name, wrongPoint.parts.at(-1).note], ['needs you', 'fix-check-2', 'no change was needed'])
  assert.match(report(wrongPoint), /do not both agree yet[\s\S]*- p Example: e/)
})

test('hub: no agreement means no work; bad phases are sent back; one agent left plans alone', async () => {
  const no = planning(() => ({ plan: 'p', phases: [phase('a', 'small')] }), () => ({ understood: 'u', agree: false, objection: 'risky' }))
  const job = await go(folder({ mode: 'full' }), { plan: true }, no)
  assert.deepEqual([job.state, job.talk.rounds, job.parts.length], ['needs you', 5, 0])
  assert.match(report(job), /risky[\s\S]*no work has started/)
  assert.equal(no.calls.some(c => c.kind === 'work'), false)

  let tries = 0
  const fixed = planning(() => ({ plan: 'p', phases: [phase(tries++ ? 'a' : 'Bad Name', 'small')] }), () => ({ understood: '', agree: true, objection: '' }))
  assert.equal((await go(folder({ mode: 'full' }), { plan: true }, fixed)).state, 'done')

  const alone = planning(() => ({ plan: 'p', phases: [phase('a', 'small')] }), () => { throw new Error('usage limit reached') })
  const one = await go(folder({ mode: 'full', main: 'claude' }), { plan: true }, alone)
  assert.equal(one.state, 'done', report(one))
  assert.match(report(one), /Claude planned alone, because Codex cannot work now/)
})

test('test output for workers keeps failures and drops passing and repeated lines', () => {
  const out = squeeze(`${'✔ fine\n'.repeat(500)}\x1b[31m✖ broken\x1b[0m\nexpected 1\nexpected 1\n\nnot ok 4 - x\nok 5 - y`)
  assert.equal(out, '✖ broken\nexpected 1\nnot ok 4 - x')
})

test('hub: a stuck agent hands one part to the other, on its normal model and without a second check', async () => {
  const dir = folder({ mode: 'full', main: 'claude' })
  const use = pretend({ act: i => put(i, 'b.txt', 'x') })
  const job = await work(dir, newJob(dir, { goal: 'g', parts: [part('b')], partner: true }, 'claude'), use)
  assert.deepEqual([job.state, ...use.calls.map(c => c.model)], ['done', MODELS.codex[1]])
  assert.throws(() => newJob(dir, { goal: 'g', partner: true }), /needs a part/)
  // With nobody else left, the same agent keeps its last try.
  const one = pretend({ act: i => put(i, 'c.txt', `${i.turn}`), limits: { claude: FULL, codex: NONE }, test: cwd => ({ ok: readFileSync(join(cwd, 'c.txt'), 'utf8') === '3', tail: 'boom' }) })
  const last = await go(folder({ mode: 'light' }), { parts: [part('c')], test: 't' }, one)
  assert.deepEqual([last.state, ...one.calls.map(c => c.model)], ['done', ...MODELS.codex])
})

test('hub: one boss who still objects is enough to go on fixing; one boss alone is said plainly', async () => {
  const dir = folder({ mode: 'full' })
  const claudeOnly = pretend({ act: i => put(i, /^make (\S+)/m.exec(i.prompt)?.[1] ?? 'more.txt', 'x'), find: i => i.agent === 'claude' && i.turn === 1 ? [{ problem: 'more is missing', example: 'e' }] : [] })
  const job = await go(dir, { parts: [part('b'), part('c')] }, claudeOnly)
  assert.equal(job.state, 'done', report(job))
  assert.deepEqual(claudeOnly.calls.filter(c => c.kind === 'review').map(c => [c.agent, c.turn]), [['codex', 1], ['claude', 1], ['codex', 2], ['claude', 2]])
  const alone = await go(folder({ mode: 'full' }), { parts: [part('b'), part('c')] }, pretend({ act: i => put(i, /^make (\S+)/m.exec(i.prompt)[1], 'x'), limits: { claude: NONE, codex: FULL } }))
  assert.match(report(alone), /only Claude checked, and found no problem[\s\S]*Codex cannot work now/)
})

test('hub: the boss picks fitting skills for each phase, and its worker gets their text', async () => {
  const use = planning(() => ({ plan: 'p', phases: [{ ...phase('a', 'small'), work: ['forms', 'css'] }, phase('b', 'small')] }), i => /Pick 2 to 5/.test(i.prompt) ? { picks: [{ phase: 'a', skills: ['x/css', 'x/forms', 'made/up', 'x/css'] }] } : { understood: '', agree: true, objection: '' },
    { skill: id => id === 'x/forms' ? 'This skill is held back' : `TEXT OF ${id}` })
  use.find = w => [{ id: `x/${w}`, about: w }]
  const job = await go(folder({ mode: 'full' }), { plan: true }, use)
  assert.equal(job.state, 'done', report(job))
  assert.deepEqual(job.parts.slice(0, 2).map(p => p.skills), [['x/css', 'x/forms'], []])
  const [a, b] = ['a', 'b'].map(n => use.calls.find(c => c.kind === 'work' && c.prompt.includes(`make ${n}`)).prompt)
  assert.match(a, /TEXT OF x\/css/); assert.doesNotMatch(b, /TEXT OF/)
  assert.match(job.parts[0].note, /x\/forms \(needs the user/)
})

test('hub: a split plan builds nothing, tells what to give out, and is checked by both afterwards', async () => {
  const dir = folder({ mode: 'full' })
  writeFileSync(join(dir, 'mine.txt'), 'from before\n')
  const use = planning(() => ({ plan: 'p', phases: [phase('a', 'small'), phase('b', 'top', ['a'])] }), () => ({ understood: '', agree: true, objection: '' }))
  const split = await go(dir, { plan: true, split: true }, use)
  assert.deepEqual([split.state, split.parts.length, use.calls.some(c => c.kind === 'work')], ['done', 0, false])
  assert.match(report(split), new RegExp(`- a \\(small, can start now; model ${MODELS.claude[0]}\\)[\\s\\S]*- b \\(top, after a; model ${MODELS.claude[2]}\\)`))
  assert.equal((await go(dir, { check: true }, pretend())).state, 'needs you') // nothing was made yet
  writeFileSync(join(dir, 'a.new'), 'made by a session\n')
  const both = pretend(), checked = await go(dir, { check: true }, both)
  assert.equal(checked.state, 'done', report(checked))
  assert.deepEqual(both.calls.map(c => [c.agent, c.write]), [['codex', false], ['claude', false]])
  assert.match(both.calls[0].prompt, /made by a session/); assert.doesNotMatch(both.calls[0].prompt, /from before/)
  assert.throws(() => newJob(dir, { goal: 'g', split: true }), /plan: true/)
})

test('hub: a limit during a fix never ends as done; after continue both bosses look again', async () => {
  const dir = folder({ mode: 'full' })
  let out = true
  const use = pretend({ act: i => { const m = /^make (\S+)/m.exec(i.prompt)?.[1]; if (!m && out) throw new Error('usage limit reached'); put(i, m ?? 'more.txt', 'x') },
    find: () => existsSync(join(dir, 'more.txt')) ? [] : [{ problem: 'more is missing', example: 'e' }] })
  const cut = await go(dir, { parts: [part('b'), part('c')] }, use)
  assert.equal(cut.state, 'paused', report(cut))
  out = false
  const before = use.calls.length, done = await work(dir, again(dir), use)
  assert.equal(done.state, 'done', report(done))
  assert.deepEqual(use.calls.slice(before).filter(c => c.kind === 'review').map(c => c.agent), ['codex', 'claude', 'codex', 'claude'])
})

test('hub: a plan with one phase is checked by both bosses too', async () => {
  const use = planning(() => ({ plan: 'p', phases: [phase('a', 'small')] }), () => ({ understood: '', agree: true, objection: '' }))
  await go(folder({ mode: 'full' }), { plan: true }, use)
  assert.deepEqual(use.calls.filter(c => c.kind === 'review').map(c => c.agent), ['codex', 'claude'])
})

test('hub: a finished part closes its chat before the job ends, the next part takes its place, and steps in a row are shared', async () => {
  const dir = folder({ mode: 'light', main: 'both' }), log = []
  const base = pretend({ act: async i => { const n = /\nmake (\w+)/.exec(i.prompt)[1]; log.push(`start ${n}`); put(i, `${n}.txt`, n) } })
  const use = { ...base, session: (agent, cwd, write, title) => Object.assign(base.session(agent, cwd, write), { close: () => log.push(`close ${title}`) }) }
  const job = await go(dir, { parts: [part('a'), part('b', { after: ['a'] }), part('c', { after: ['b'] })] }, use)
  assert.equal(job.state, 'done', report(job))
  assert.deepEqual(log.slice(0, 6), ['start a', 'close a', 'start b', 'close b', 'start c', 'close c'])
  assert.equal(new Set(job.parts.map(p => p.agent)).size, 2)
})
