import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { isLimit } from '../panel/scripts/agents.mjs'
import { carry, cutOff, cutOffCodex, taskFor } from '../panel/scripts/carry.mjs'
import { addGemini, again, newJob, report, work } from '../panel/scripts/hub.mjs'
import { page, prove } from '../panel/scripts/proof.mjs'
import { known } from '../panel/scripts/research.mjs'

const NONE = { fiveHour: null, week: null }, FULL = { fiveHour: { used: 100, resetsAt: Date.now() + 3600000 }, week: null }
function folder() {
  const dir = mkdtempSync(join(tmpdir(), 'duo-res-')), git = (...a) => assert.equal(spawnSync('git', a, { cwd: dir }).status, 0)
  git('init', '-q'); writeFileSync(join(dir, 'a.txt'), 'one\n'); git('add', '.'); git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'start')
  return dir
}
const Q = 'Best bike taxi app features in India'
const PAGE = '<p>The base fare is <b>&#8377;25</b> for&nbsp;the first 2&nbsp;km</p><script>var x="hidden"</script>'
const point = (text, quote, url = 'https://a.example/fare') => ({ text, url, date: '2026-12-01', quote })
function pretend({ limits = { claude: NONE, codex: NONE }, fail } = {}) {
  const calls = []
  return { calls, limits: async () => ({ missing: [], ...limits }), test: async () => ({ ok: true, tail: '' }), skill: async () => '',
    prove: s => prove(s, async url => { if (url.includes('gone')) throw new Error('404'); return PAGE }),
    session: (agent, cwd, write, title, project, web) => async (prompt, schema) => {
      calls.push({ agent, cwd, write, web, prompt }); fail?.(calls.at(-1))
      const data = schema.properties.text ? { one: 'Fixed fares win.', text: '**Pick:** fixed fares.' }
        : schema.properties.sections ? { sections: [{ title: 'Key facts', points: [point('Fare is 25', 'fare is ₹25 for the first 2 km'), point('Made up', 'fare is ₹99 for everybody today'), point('Lost', 'words words words', 'https://gone.example/')] }], gaps: '' }
          : { summary: 'TTL is how long a key lives.', problem: '' }
      return { data, usage: { input: 100, cached: 40, output: 10 } }
    } }
}
const study = (dir, use) => work(dir, newJob(dir, { goal: Q, research: true }), use)

test('research: both agents search apart from the project, and only real words on the page count as proof', async () => {
  const dir = folder(), use = pretend(), job = await study(dir, use)
  assert.equal(job.state, 'done', report(job))
  assert.deepEqual(use.calls.map(c => c.agent).slice(0, 2).sort(), ['claude', 'codex'])
  for (const c of use.calls) assert.ok(c.web && !c.write && !c.cwd.startsWith(dir))
  const root = join(dir, 'research.gemini'), topic = join(root, job.topic), facts = readFileSync(join(topic, 'facts.md'), 'utf8')
  assert.match(facts, /Fare is 25.*\[checked\] "fare is ₹25 for the first 2 km"/); assert.match(facts, /Made up.*\[not found\]/); assert.match(facts, /Lost.*\[not opened\]/)
  assert.match(readFileSync(join(root, 'INDEX.md'), 'utf8'), /Best bike taxi.*summary\.md\): Fixed fares win/)
  assert.match(readFileSync(join(topic, 'summary.md'), 'utf8'), /2 points proven on their page, 2 not found there, 2 could not be opened/)
  assert.equal(spawnSync('git', ['status', '--porcelain', 'research.gemini'], { cwd: dir, encoding: 'utf8' }).stdout.trim(), '', 'nothing for Git to publish')
  assert.match(known(dir, 'build the fare page of a bike taxi app for India'), /fixed fares/)
  assert.equal(known(dir, 'fix the login button colour'), '')
  // a worker's copy lacks the folder, so its brief must hold the summary
  const next = pretend()
  await work(dir, newJob(dir, { goal: 'bike taxi app India', parts: [{ name: 'b', task: 'fare page' }] }), next)
  assert.match(next.calls[0].prompt, /already found on the web[\s\S]*fixed fares/)
})

test('research: one out of limit, the other does both halves; Gemini is added without reading the notes again', async () => {
  const dir = folder()
  const job = await study(dir, pretend({ fail: c => { if (c.agent === 'codex') throw new Error('Codex failed: Your workspace is out of credits.') } }))
  assert.equal(job.state, 'done', report(job))
  assert.match(job.parts.find(p => p.name === 'doubts').note, /Codex ran out of limit, so Claude/)
  const tried = async () => ({ all: 3, opened: 2 }), long = `Bike taxi app features in India ${'and more '.repeat(300)}`
  await assert.rejects(addGemini(dir, 'short', again, tried), /long report/)
  await assert.rejects(addGemini(dir, 'my private letter to a friend '.repeat(100), again, tried), /does not look like/)
  const use = pretend(), more = await work(dir, await addGemini(dir, long, again, tried), use)
  assert.equal(more.state, 'done'); assert.equal(use.calls.length, 1)
  assert.match(use.calls[0].prompt, /already checked[\s\S]*Gemini Deep Research/); assert.doesNotMatch(use.calls[0].prompt, /Fare is 25/)
  assert.match(readFileSync(join(dir, 'research.gemini', job.topic, 'gemini.md'), 'utf8'), /2 of its 3 links open/)
  assert.equal(readFileSync(join(dir, 'research.gemini/INDEX.md'), 'utf8').match(/^- /gm).length, 1)
})

test('research: both out pauses; the proof check never opens this computer or the home network', async () => {
  assert.equal((await study(folder(), pretend({ limits: { claude: FULL, codex: FULL } }))).state, 'paused')
  for (const u of ['http://127.0.0.1/', 'http://localhost/', 'http://192.168.1.1/', 'http://[::1]/', 'http://169.254.169.254/x', 'file:///c:/x', 'http://2130706433/']) await assert.rejects(page(u), u)
})

const at = new Date().toISOString(), row = (type, text, more) => JSON.stringify({ type, uuid: `u${Math.random()}`, timestamp: at, message: { role: type, content: [{ type: 'text', text }], ...(more?.stop && { stop_reason: more.stop }) }, ...more })
const error = (text, more) => row('assistant', text, { isApiErrorMessage: true, stop: 'stop_sequence', ...more })
const chat = (...end) => [row('user', 'Make a shop'), row('assistant', 'Shop made.', { stop: 'end_turn' }), row('user', 'Now add a cart, key sk-abcdefghijklmnopqrstuv'), row('assistant', 'I started cart.js', { stop: 'tool_use' }), ...end].join('\n')
const HIT = "You've hit your 5-hour limit · resets 8:20pm (Asia/Kolkata)"

test('takeover: only a used-up limit counts, with the words the apps really use', () => {
  for (const t of [HIT, "You've hit your weekly limit · resets Oct 6", "You've hit your session limit · resets 1am", 'Your workspace is out of credits. Add credits to continue.', 'You’ve hit your usage limit. Upgrade to Plus']) assert.ok(isLimit(t), t)
  for (const t of ['this login reached its time limit and cannot be renewed', 'Server is temporarily limiting requests (not your usage limit)', 'unexpected status 404']) assert.ok(!isLimit(t), t)
  const found = cutOff(chat(error(HIT)))
  const task = taskFor('claude', found)
  assert.match(task, /The request:\nNow add a cart/); assert.match(task, /I started cart\.js/); assert.match(task, /Person: Make a shop/); assert.doesNotMatch(task, /sk-abcdef/)
  assert.equal(cutOff(chat()), null); assert.equal(cutOff(chat(error('Overloaded'))), null)
  assert.equal(cutOff(chat(error(HIT, { timestamp: '2026-10-01T00:00:00Z' }))), null)
})

test('takeover: a stopped Codex chat is found once; workers and old stops are left alone', async () => {
  const now = Date.now(), s = Math.floor(now / 1000), stop = when => [{ id: 't1', status: 'failed', completedAt: when, error: { message: 'x', codexErrorInfo: 'usageLimitExceeded' }, items: [{ type: 'userMessage', content: [{ type: 'text', text: 'Fix the menu' }] }] }]
  const server = (name, when) => ({ call: async m => ({ data: m === 'thread/list' ? [{ id: 'a', name, updatedAt: when }] : stop(when) }) })
  assert.equal((await cutOffCodex(server('Menu', s), 'x')).waiting[0].text, 'Fix the menu')
  assert.equal(await cutOffCodex(server('menu (twinparley)', s), 'x'), null)
  assert.equal(await cutOffCodex(server('Menu', s - 7200), 'x'), null)
})

test('takeover: starts the other agent once, also for a plain question, and respects off and used-up limits', async () => {
  const dir = folder(), found = { ...cutOff(chat(error(HIT))), id: 'one' }, started = []
  const use = { start: (p, ask, driver) => started.push([ask, driver]), codex: async () => ({ state: 'connected', limits: NONE }) }
  assert.match(await carry(dir, 'claude', found, use), /Codex is finishing/)
  assert.equal(await carry(dir, 'claude', found, use), ''); assert.equal(started.length, 1)
  const job = await work(dir, newJob(dir, ...started[0]), pretend())
  assert.equal(job.state, 'done', report(job)); assert.equal(job.parts[0].agent, 'codex')
  assert.match(readFileSync(join(dir, '.duo/combined.md'), 'utf8'), /TTL is how long a key lives/)
  assert.match(await carry(dir, 'claude', { ...found, id: 'two' }, { ...use, codex: async () => ({ state: 'connected', limits: FULL }) }), /cannot work now either/)
  mkdirSync(join(dir, '.duo'), { recursive: true }); writeFileSync(join(dir, '.duo/settings.json'), '{"mode":"off"}')
  assert.equal(await carry(dir, 'claude', { ...found, id: 'three' }, use), ''); assert.equal(started.length, 1)
  assert.equal(existsSync(join(dir, '.duo/carried/three')), false)
})
