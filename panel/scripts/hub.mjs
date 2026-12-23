// The hub: runs one team job in the background. The app you typed in splits the work; the hub gives each
// part to Claude or Codex, tests it, lets the other one check it, and joins it. "node hub.mjs <project> <id>".
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { claudeSession, codexSession, findCodex, isLimit, run, stopAll } from './agents.mjs'
import { codexStatus } from './codex.mjs'
import { openCopies } from './copies.mjs'
import { planTogether, talkItOver, TERSE } from './debate.mjs'
import { addReport, log, read as memory } from './memory.mjs'
import { open as openSkill } from './skills.mjs'
import { whoCanWork } from './who.mjs'

export const MODELS = {
  claude: ['claude-haiku-5-5', 'claude-sonnet-5-6', 'claude-opus-5-6'],
  codex: ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.3-astra'],
}
export const SIZES = ['small', 'normal', 'top']
const EFFORT = ['low', 'medium', 'high'] // how long each size may think
const NAME = { claude: 'Claude', codex: 'Codex' }, OTHER = { claude: 'codex', codex: 'claude' }
const AT_ONCE = 3, TRIES = 3, MINUTES = 10
const obj = props => ({ type: 'object', properties: props, required: Object.keys(props), additionalProperties: false })
const str = { type: 'string' }
const REPORT = obj({ summary: str, problem: str })
const REVIEW = obj({ findings: { type: 'array', items: obj({ problem: str, example: str }) } })
const NONE = { fiveHour: null, week: null }

const json = path => { try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null } }
const cut = (t, n) => (t.length > n ? t.slice(0, n - 3) + '...' : t)
const save = (path, value) => {
  writeFileSync(path + '.new', JSON.stringify(value, null, 1))
  for (let i = 0; ; i++) {
    try { return renameSync(path + '.new', path) } catch (e) {
      if (i > 20) throw e // on Windows a reader can hold the file for a moment
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25)
    }
  }
}
// Test output for a worker: lines about passing tests and repeats only cost tokens.
export const squeeze = text => text.replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/).map(l => l.trimEnd())
  .filter((l, i, all) => l && l !== all[i - 1] && !/^\s*(✔|✓|√|ok \d|PASS\b|\(pass\))/.test(l)).join('\n').slice(-1800)
const duoDir = project => join(project, '.duo')
const alive = pid => { try { process.kill(pid, 0); return true } catch (e) { return e.code === 'EPERM' } }

export function current(project) {
  const job = json(join(duoDir(project), 'team.json'))
  if (job?.state === 'working' && !(job.pid && alive(job.pid)) && Date.now() - job.at > 5000) return { ...job, state: 'stopped', note: 'The hub was closed before it finished.' }
  return job
}

export function settings(project) {
  const s = json(join(duoDir(project), 'settings.json'))
  return { mode: ['off', 'light', 'full', 'ultra'].includes(s?.mode) ? s.mode : 'full', lead: ['claude', 'codex', 'both'].includes(s?.main) ? s.main : 'both' }
}

// Says why these parts cannot be run, or null.
function wrong(parts) {
  if (!Array.isArray(parts) || parts.length > 12) return 'give at most 12 parts'
  const names = parts.map(p => p.name)
  for (const [i, p] of parts.entries()) {
    if (!/^[a-z0-9][a-z0-9-]{0,30}$/.test(p.name ?? '') || names.indexOf(p.name) !== i) return 'each part needs its own short name of small letters, digits and hyphens'
    if (OWN.includes(p.name)) return `the name ${p.name} is taken`
    if (typeof p.task !== 'string' || !p.task.trim()) return `part ${p.name} has no task`
    if (p.size !== undefined && !SIZES.includes(p.size)) return `part ${p.name}: size must be small, normal or top`
    if (!(p.after ?? []).every(a => names.indexOf(a) >= 0 && names.indexOf(a) < i)) return `part ${p.name}: "after" may only name parts listed before it`
  }
  return null
}
const OWN = ['fix-joined', 'final-check', 'fix-check'] // parts the hub adds itself
const toParts = parts => parts.map(p => ({ name: p.name, task: p.task, after: p.after ?? [], skill: p.skill ?? null, want: p.size ?? null, state: 'waiting' }))

export function newJob(project, { goal, parts = [], plan = false, test, compare = false, partner = false }, driver = 'claude') {
  let { mode, lead } = settings(project)
  if (mode === 'off') throw new Error('twinparley is off in this project. Do the work alone, or the user can choose another mode in the panel.')
  if (typeof goal !== 'string' || !goal.trim()) throw new Error('goal is empty')
  const bad = wrong(parts)
  if (bad) throw new Error(bad)
  if (plan && parts.length) throw new Error('give parts, or plan: true to let the agents make them, not both')
  if (compare && !parts.length && !plan) throw new Error('a comparison needs parts or a plan, not a debate')
  // The app you typed in is stuck: the other one does it, on its normal model. No second check, that one is watching.
  if (partner) {
    if (!parts.length) throw new Error('partner needs a part that says what to do')
    mode = 'light'; lead = OTHER[driver]; parts = parts.map(p => ({ ...p, size: p.size ?? 'normal' }))
  }
  if (current(project)?.state === 'working') throw new Error('A team job is already running here. Wait for it with team_status, or stop it.')
  const at = Date.now()
  return { id: new Date(at).toISOString().slice(0, 19).replace(/[:T]/g, '-'), goal, plan, test: test || null, mode, lead, driver, state: 'working', at, started: at, pid: 0, note: '', tokens: { claude: 0, codex: 0 }, cached: { claude: 0, codex: 0 },
    alone: compare ? { agent: driver, state: 'waiting', tokens: 0, cached: 0 } : null,
    parts: toParts(parts) }
}

export function start(project, ask, driver) {
  const job = newJob(project, ask, driver)
  launch(project, job)
  return job
}

// Runs the unfinished parts of a job that was stopped or ran out of limits.
export function goOn(project) {
  const job = current(project)
  if (!job || job.state === 'working') throw new Error(job ? 'It is still running.' : 'There is no team job here.')
  if (settings(project).mode === 'off') throw new Error('twinparley is off in this project.')
  for (const p of job.parts) if (p.state !== 'done') Object.assign(p, { state: 'waiting', now: null, note: '' })
  Object.assign(job, { state: 'working', note: '', at: Date.now() })
  launch(project, job)
  return job
}

function launch(project, job) {
  const dir = join(duoDir(project), 'jobs', job.id)
  mkdirSync(dir, { recursive: true })
  if (!existsSync(join(duoDir(project), '.gitignore'))) writeFileSync(join(duoDir(project), '.gitignore'), '*\n')
  rmSync(join(dir, 'stop'), { force: true })
  job.pid = 0 // the hub writes its own number when it starts
  save(join(dir, 'job.json'), job)
  save(join(duoDir(project), 'team.json'), job)
  // It runs on its own, so it finishes even if the chat that started it is closed.
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), project, job.id], { cwd: project, detached: true, stdio: 'ignore', windowsHide: true })
  child.on('error', () => {})
  child.unref()
}

export function stop(project) {
  const job = current(project)
  if (job?.state !== 'working') return false
  writeFileSync(join(duoDir(project), 'jobs', job.id, 'stop'), '')
  return true
}

export function report(job) {
  if (!job) return 'There is no team job in this project yet.'
  const k = n => (n >= 1000 ? `${Math.round(n / 1000)}k` : String(n))
  const lines = [`${job.state}: ${cut(job.goal, 100)}`]
  if (job.parts.length) lines[0] += ` (${job.parts.filter(p => p.state === 'done').length} of ${job.parts.length} parts done)`
  if (job.talk?.alone) lines.push(`${NAME[job.talk.lead]} planned alone, because ${NAME[OTHER[job.talk.lead]]} cannot work now: ${job.talk.answer}`)
  else if (job.talk) lines.push(job.talk.agreed ? `Both agreed${job.talk.rounds ? ` after ${job.talk.rounds} round(s)` : ' at once'}: ${job.talk.answer}` : `They still disagree after ${job.talk.rounds} rounds. The user decides.\n${NAME[job.talk.lead]}: ${job.talk.answer}\n${NAME[OTHER[job.talk.lead]]}: ${job.talk.objection}`)
  for (const p of job.parts) {
    lines.push(`${p.state} ${p.name}${p.agent ? ` (${NAME[p.agent]}, ${SIZES[p.size]})` : ''}${p.summary ? `: ${p.summary}` : ''}`)
    if (p.files) lines.push(`  files: ${p.files.slice(0, 12).join(', ')}${p.files.length > 12 ? ` and ${p.files.length - 12} more` : ''}. tests: ${p.tests}. check: ${p.check}.`)
    if (p.problem) lines.push(`  problem: ${p.problem}`)
    if (p.note) lines.push(`  note: ${p.note}`)
  }
  if (job.alone) {
    const team = job.tokens.claude + job.tokens.codex, a = job.alone
    lines.push(`compared with ${NAME[a.agent]} alone: ${a.state}${a.tests ? `, tests ${a.tests}` : ''}, ${k(a.tokens)} new tokens${a.state === 'done' && job.state === 'done' && a.tokens ? `. The team used ${Math.abs(Math.round((team / a.tokens - 1) * 100))}% ${team > a.tokens ? 'more' : 'less'}` : ''}${a.note ? `. ${a.note}` : ''}`)
  }
  if (job.joined) lines.push(`all joined: tests ${job.joined}`)
  if (job.note) lines.push(job.note)
  lines.push(`new tokens: Claude ${k(job.tokens.claude)}, Codex ${k(job.tokens.codex)}`)
  return lines.join('\n')
}

// The report kept in combined.md after the sessions are closed.
function inShort(job) {
  const left = job.parts.flatMap(p => [p.state !== 'done' && `${p.name} ${p.state}${p.note ? ` (${cut(p.note, 120)})` : ''}`, p.problem && `${p.name}: ${cut(p.problem, 120)}`].filter(Boolean))
  return cut([`Team job ${job.state}: ${cut(job.goal, 120)}.`, job.talk && (job.talk.agreed ? `Agreed: ${cut(job.talk.answer, 200)}` : 'They did not agree.'),
    ...job.parts.map(p => p.state === 'done' && `${p.name} (${p.agent ? `${NAME[p.agent]}, ${SIZES[p.size]}` : 'nobody'}): ${cut(p.summary || 'done', 120)}`),
    job.joined && `Tests together: ${job.joined}.`, `Left: ${left.join('; ') || 'nothing'}.`, `Tokens: Claude ${job.tokens.claude}, Codex ${job.tokens.codex}.`].filter(Boolean).join(' '), 1500)
}

class NobodyLeft extends Error {}
class Stopped extends Error {}

// Everything outside is passed in, so tests can use pretend agents that cost nothing.
export const real = {
  session: (agent, cwd, write) => (agent === 'claude' ? claudeSession : codexSession)(cwd, { write }),
  async limits(project) {
    const codex = await codexStatus(), seen = json(join(duoDir(project), 'claude.json'))
    return { claude: seen?.limits ?? NONE, codex: codex.limits, missing: codex.state === 'connected' ? [] : ['codex'] }
  },
  // Agent-written code runs in Codex's sandbox: it can write only in its own copy.
  async test(cwd, command) {
    const shell = process.platform === 'win32' ? ['cmd', '/d', '/s', '/c', command] : ['sh', '-c', command]
    let exe
    try { exe = findCodex() } catch { return { ok: null, tail: 'not run, because the sandbox comes with Codex' } }
    try {
      const r = await run(exe, ['sandbox', '-c', 'sandbox_mode="workspace-write"', '-c', 'windows.sandbox="elevated"', '--', ...shell], { cwd, timeoutMs: 5 * 60000 })
      return { ok: r.code === 0, tail: squeeze(`${r.out}\n${r.err}`) }
    } catch (e) { return { ok: false, tail: e.message } }
  },
  skill: id => openSkill(id),
}

export async function work(project, job, use = real) {
  const dir = join(duoDir(project), 'jobs', job.id), clash = join(duoDir(project), 'debate.json')
  mkdirSync(dir, { recursive: true })
  const note = () => { job.at = Date.now(); save(join(dir, 'job.json'), job); save(join(duoDir(project), 'team.json'), job) }
  const usedUp = {} // agent -> true when it said so itself in this job
  const load = { claude: 0, codex: 0 } // parts each one has now
  const opened = [] // every session of this job, closed at the end
  let halted = false
  const watch = setInterval(() => { if (!halted && existsSync(join(dir, 'stop'))) { halted = true; stopAll() } }, 500)
  // Something is written every few minutes, so the panels know the hub is alive.
  const beat = setInterval(note, 60000)

  let seen, seenAt = 0
  async function free() {
    if (Date.now() - seenAt > 60000) { seen = await use.limits(project); seenAt = Date.now() }
    const l = seen
    const { can, back } = whoCanWork(l.claude, l.codex, Date.now())
    const tight = x => Math.max(x.fiveHour?.used ?? 0, x.week?.used ?? 0)
    return { can: can.filter(a => !usedUp[a] && !l.missing.includes(a)), back, used: { claude: tight(l.claude), codex: tight(l.codex) } }
  }
  // The chosen lead, or with "both" the one with less to do, then the one with more limit left.
  let choosing = Promise.resolve()
  const choose = (not, take = false) => (choosing = choosing.catch(() => {}).then(() => pick(not, take)))
  async function pick(not, take) {
    const { can, used, back } = await free()
    const left = can.filter(a => a !== not)
    if (!left.length) throw new NobodyLeft(back ? `First back: ${back.name}, ${new Date(back.at).toLocaleString()}.` : '')
    const one = left.includes(job.lead) ? job.lead : left.sort((a, b) => load[a] - load[b] || used[a] - used[b])[0]
    if (take) load[one]++ // counted at once, so two parts starting together do not both take the same one
    return one
  }
  function person(agent, cwd, write, count) {
    const ask = use.session(agent, cwd, write)
    opened.push(ask)
    return async (prompt, schema, size) => {
      if (halted) throw new Stopped()
      try {
        const r = await ask(prompt, schema, (count ? 3 : 1) * MINUTES * 60000, MODELS[agent][size], EFFORT[size])
        const fresh = r.usage.input - r.usage.cached + r.usage.output
        if (count) { count.tokens += fresh; count.cached += r.usage.cached } else { job.tokens[agent] += fresh; job.cached[agent] += r.usage.cached }
        return r
      } catch (e) {
        if (halted) throw new Stopped()
        if (isLimit(e)) usedUp[agent] = true
        throw e
      }
    }
  }

  async function discuss(question) {
    const lead = await choose(), other = await choose(lead).catch(() => null)
    if (!other && !job.plan) return null // alone: nobody to talk to
    job.talking = true; note()
    try {
      const [a, b] = [person(lead, project, false), other && person(other, project, false)]
      const [mine, theirs] = [(p, s) => a(p, s, 1), b && ((p, s) => b(p, s, 1))]
      const show = v => save(clash, { at: Date.now(), topic: cut(job.goal, 80), [lead]: v.lead, [other]: v.other })
      const t = job.plan ? await planTogether(question, mine, theirs, x => (x?.length ? wrong(x) : 'there is no phase'), show) : await talkItOver(question, mine, theirs, show)
      if (!other) t.alone = true
      if (t.agreed) rmSync(clash, { force: true }) // otherwise it stays visible for the person to decide
      return { ...t, lead }
    } catch (e) {
      if (e instanceof Stopped || !isLimit(e)) throw e
      return await discuss(question) // the one with limit left goes on
    } finally { job.talking = false; note() }
  }

  // The newest ones, in whole lines.
  const decisions = () => {
    const all = /^## Decisions\s*([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(memory(project))?.[1].trim() ?? ''
    return all.length > 1200 ? all.slice(-1200).replace(/^.*\n/, '') : all
  }
  let copies, joining = Promise.resolve()

  async function check(part, copy, result) {
    if (!job.test) return { ok: null, tail: '' }
    const t = await use.test(copy.cwd, job.test)
    if (halted) throw new Stopped()
    copies.reset(copy, result.made)
    part.tests = t.ok === null ? t.tail : t.ok ? 'passed' : 'failed'
    return t
  }

  async function doPart(part, size) {
    let agent = await choose(undefined, true), ask, fails = 0
    let copy
    Object.assign(part, { state: 'working', agent, size, now: agent, tests: job.test ? 'not run' : 'none given', check: job.mode === 'light' || OWN.includes(part.name) ? 'not checked' : solo || job.mode === 'ultra' ? 'not checked yet' : 'at the end', summary: '', problem: '', note: '' })
    note()
    try {
      copy = copies.open(`${job.id}-${part.name}`)
      let skill = ''
      if (part.skill) {
        try { skill = await use.skill(part.skill) } catch (e) { part.note = `worked without its skill: ${e.message}` }
        if (skill.startsWith('This skill is held back')) { skill = ''; part.note = 'worked without its skill, which needs the user to approve it' }
      }
      const agreed = [decisions(), job.talk?.agreed ? `Plan both agents agreed on: ${job.talk.answer}` : ''].filter(Boolean).join('\n')
      const brief = () => [`You are one worker in a small team. The whole goal: ${cut(job.goal, 1500)}`, `Do only this part, in the current folder:\n${part.task}`,
        agreed && `Decisions so far:\n${agreed}`, skill,
        `Rules: make the smallest change that fully does this part; reuse what the project has, add no extras. Search before you open big files, and read none twice. Do not commit, push, install, or touch other folders. Never invent facts, prices or results; use a clear placeholder and say so. ${agent === 'claude' ? 'You cannot run commands; the tests are run for you afterwards, so do not report that they were not run.' : 'Run what you need to check your work.'}`,
        `Do not explain while you work. At the end, report: summary (one or two plain sentences on what now works) and problem (only what is still missing or needs the user; otherwise an empty text). ${TERSE}`].filter(Boolean).join('\n\n')
      // Asks the worker; if it runs out of limit or breaks, the other one carries on from the same files.
      const tell = async (prompt, takeover) => {
        for (;;) {
          const first = !ask
          ask ??= person(agent, copy.cwd, true)
          try { return (await ask(first ? brief() + (takeover ? `\n\n${takeover}` : '') : prompt, REPORT, part.size)).data } catch (e) {
            if (e instanceof Stopped) throw e
            if (!isLimit(e) && ++fails > 1) throw e
            const before = agent
            const next = await choose(isLimit(e) ? undefined : agent, true).catch(x => { if (isLimit(e)) throw x })
            if (next) { load[before]--; agent = next }
            ask = null
            takeover = `${NAME[before]} started this part and had to stop. Its unfinished changes are in the folder: check them and carry on.${first ? '' : `\n${prompt}`}`
            part.note = `${NAME[before]} ${isLimit(e) ? 'ran out of limit' : 'stopped answering'}${agent === before ? '' : `, so ${NAME[agent]} carried on`}`
            Object.assign(part, { agent, now: agent }); note()
          }
        }
      }
      const fill = r => { part.summary = cut(r.summary.trim(), 300); part.problem = cut(r.problem.trim().replace(/^(none|nothing|no problems?)\.?$/i, ''), 300) }
      fill(await tell(''))
      let result = copies.take(copy)
      if (!result) throw new Error('it changed no files')
      let t = await check(part, copy, result)
      const repair = async () => {
        for (let i = 1; t.ok === false && i < TRIES; i++) {
          part.size = Math.min(2, part.size + 1) // a stronger model each time
          // The last try goes to the other agent: it may see what this one keeps missing.
          const next = i === TRIES - 1 ? await choose(agent, true).catch(() => null) : null
          let from = ''
          if (next) {
            from = `${NAME[agent]} did this part, but could not make the tests pass. Its work is in the folder.\n`
            part.note = `${NAME[agent]} could not make the tests pass, so ${NAME[next]} tried`
            load[agent]--; agent = next; ask = null
            Object.assign(part, { agent, now: agent })
          }
          note()
          const words = `${from}The tests fail. Find the cause and fix it; do not weaken a test to make it pass. End of the output:\n${t.tail}`
          fill(await tell(words, next ? words : ''))
          result = copies.take(copy)
          if (!result) throw new Error('it changed no files')
          t = await check(part, copy, result)
        }
      }
      await repair()
      // With several parts, one check of everything at the end replaces a check of each: fewer sessions.
      if (t.ok !== false && (job.mode === 'ultra' || (job.mode === 'full' && solo))) {
        const reviewer = await choose(agent).catch(() => null)
        if (!reviewer) part.check = `not checked, ${NAME[OTHER[agent]]} cannot work now`
        else {
          part.now = reviewer; note()
          try {
            const look = result.diff.length > 60000 ? 'The change is long; read these files: ' + result.files.join(', ') : `The change:\n${result.diff}`
            const { findings } = (await person(reviewer, copy.cwd, false)(`Another agent did this part of a job. Check it against the task. You may read files; change nothing.\n\nTask:\n${part.task}\n\n${look}\n\nReport only failures against the task that a normal user could really meet, each with a concrete example. No style remarks and no far-fetched inputs. If there are none, return an empty list.`, REVIEW, 1)).data
            part.now = agent
            if (findings.length) {
              note()
              fill(await tell(`${NAME[reviewer]} checked your work and reports:\n${findings.map(f => `- ${f.problem} Example: ${f.example}`).join('\n')}\nCheck each one yourself. Fix the real ones and ignore the wrong ones.`))
              const next = copies.take(copy)
              if (!next) throw new Error('it undid its work')
              const changed = next.made !== result.made && next.diff !== result.diff
              result = next
              part.check = `${NAME[reviewer]} raised ${findings.length} point(s), ${changed ? 'files changed after that' : 'no change was needed'}`
              if (changed) { t = await check(part, copy, result); await repair() }
            } else part.check = `${NAME[reviewer]} found no problem`
          } catch (e) {
            if (e instanceof Stopped || e instanceof NobodyLeft || part.now !== reviewer) throw e
            part.check = `not checked, ${NAME[reviewer]} ${isLimit(e) ? 'ran out of limit' : 'did not answer'}`
          }
        }
      }
      part.files = result.files
      if (t.ok === false) {
        writeFileSync(join(dir, `${part.name}.patch`), result.diff + '\n')
        throw new Error(`tests still fail after ${TRIES} tries, so it was not joined. The work is kept in .duo/jobs/${job.id}/${part.name}.patch`)
      }
      // One at a time, and written in the shared memory under the right name.
      await (joining = joining.catch(() => {}).then(() => {
        if (halted) throw new Stopped()
        try { log(project, NAME[job.driver], 'Work from before a team part was joined.') } catch {}
        const { clash: files } = copies.join(copy, result.made)
        if (files) {
          writeFileSync(join(dir, `${part.name}.patch`), result.diff + '\n')
          throw new Error(`the same lines were changed elsewhere (${files.join(', ')}), so it was not joined. The work is kept in .duo/jobs/${job.id}/${part.name}.patch`)
        }
        try { log(project, NAME[agent], `Team part ${part.name}: ${part.summary}`) } catch {} // the turn-end note will still list the files
      }))
      writeFileSync(join(dir, `${part.name}.diff`), result.diff + '\n') // for the final check
      part.state = 'done'
    } catch (e) {
      if (e instanceof NobodyLeft || e instanceof Stopped) { part.state = 'waiting'; throw e }
      part.state = 'failed'
      part.note = [part.note, cut(e.message, 400)].filter(Boolean).join('. ')
    } finally {
      load[agent]--
      part.now = null
      try { if (copy) copies.close(copy) } catch {} // cleared when the job ends
      note()
    }
  }

  // One agent looks at everything together once. What is wrong or missing becomes one more part.
  async function finalCheck() {
    const done = job.parts.filter(p => p.state === 'done' && !OWN.includes(p.name))
    const made = p => { try { return readFileSync(join(dir, `${p.name}.diff`), 'utf8') } catch { return '' } }
    let part = job.parts.find(p => p.name === 'final-check')
    if (!part) job.parts.push(part = { name: 'final-check', after: [], skill: null, state: 'waiting' })
    // Whoever did less of the work looks at it with fresher eyes.
    const count = a => done.filter(p => p.agent === a).length
    const most = count('claude') > count('codex') ? 'claude' : 'codex'
    const agent = await choose(most).catch(() => choose())
    Object.assign(part, { state: 'working', agent, now: agent, size: Math.max(1, ...done.map(p => SIZES.indexOf(p.want))), summary: '', note: '' }); note()
    let copy
    try {
      copy = copies.open(`${job.id}-final`)
      const diffs = job.parts.filter(p => p.state === 'done').map(made).join('\n')
      const look = diffs.length > 60000 ? `The changes are long; read these files: ${[...new Set(done.flatMap(p => p.files ?? []))].join(', ')}` : `All changes:\n${diffs}`
      const { findings } = (await person(agent, copy.cwd, false)(`Several agents did this job in parts, now joined in the current folder. Check the whole against the goal. You may read files; change nothing.\n\nGoal: ${job.goal}\n\nParts:\n${done.map(p => `- ${p.name}: ${p.task}`).join('\n')}\n${job.joined ? `Tests: ${job.joined}.\n` : ''}\n${look}\n\nReport only what a normal user would really meet: a failure, parts that do not fit together, or something from the goal that is missing. Give a concrete example for each. No style remarks and no far-fetched inputs. If all is well, return an empty list. ${TERSE}`, REVIEW, part.size)).data
      part.state = 'done'
      part.summary = findings.length ? `${findings.length} point(s): ${cut(findings.map(f => f.problem).join('; '), 300)}` : 'found no problem'
      return findings
    } catch (e) {
      if (e instanceof Stopped || isLimit(e)) part.state = 'waiting'
      if (e instanceof Stopped) throw e
      if (isLimit(e)) return finalCheck() // the other one, or a pause if nobody is left
      Object.assign(part, { state: 'failed', note: cut(e.message, 300) })
      return []
    } finally { part.now = null; try { if (copy) copies.close(copy) } catch {} note() }
  }

  // The same job by one agent with its normal model, from the same starting point. Never joined: it is only measured.
  async function doAlone(copy) {
    const a = job.alone
    Object.assign(a, { state: 'working', tokens: 0, cached: 0, note: '' })
    try {
      const ask = person(a.agent, copy.cwd, true, a)
      let prompt = `Do this whole job in the current folder: ${job.goal}\n\n${job.plan ? '' : job.parts.map(p => `- ${p.task}`).join('\n')}\n\nDo not commit, push, install, or touch other folders. Check your own work before you finish. At the end, report: summary and problem.`
      for (let i = 0; ; i++) {
        await ask(prompt, REPORT, 1)
        const result = copies.take(copy)
        if (!result) throw new Error('it changed no files')
        writeFileSync(join(dir, 'alone.patch'), result.diff + '\n') // kept, so both results can be compared
        if (!job.test) break
        const t = await use.test(copy.cwd, job.test)
        copies.reset(copy, result.made)
        a.tests = t.ok === null ? t.tail : t.ok ? 'passed' : 'failed'
        if (t.ok !== false) break
        if (i === TRIES - 1) throw new Error('its tests still fail')
        prompt = `The tests fail. Find the cause and fix it. End of the output:\n${t.tail}`
      }
      a.state = 'done'
    } catch (e) { a.state = 'failed'; a.note = halted ? 'stopped' : cut(e.message, 200) } finally { try { copies.close(copy) } catch {} }
  }

  const usual = job.mode === 'ultra' ? 1 : 0
  let solo = false
  try {
    note()
    if (!job.parts.length && !job.plan) {
      job.talk = await discuss(job.goal)
      if (!job.talk) job.note = 'Only one agent can work now, so there was no discussion.'
    } else {
      copies = openCopies(project)
      copies.clear(); mkdirSync(join(duoDir(project), 'work'), { recursive: true })
      if (job.plan && !job.parts.length) {
        const { phases, ...talk } = await discuss(job.goal)
        job.talk = talk
        if (!talk.agreed) throw new Error('The plan is not fixed, so no work has started. Decide between the two views, then start again with your decision in the goal.')
        job.parts = toParts(phases); note()
      }
      solo = job.parts.filter(p => !OWN.includes(p.name)).length === 1
      if (job.mode === 'ultra' && !job.talk) job.talk = await discuss(`We will do this job together: ${job.goal}\nParts:\n${job.parts.map(p => `- ${p.name}: ${p.task}`).join('\n')}\nWhat is the best way to do it, and what is easy to get wrong?`)
      const alone = job.alone && job.alone.state !== 'done' && job.parts.every(p => p.state === 'waiting') ? doAlone(copies.open(`${job.id}-alone`)) : null
      const going = new Map()
      let stopErr
      for (;;) {
        for (const p of job.parts) {
          if (stopErr || p.name === 'final-check' || p.state !== 'waiting' || going.has(p.name) || going.size >= AT_ONCE) continue
          const needs = p.after.map(a => job.parts.find(x => x.name === a))
          if (needs.some(n => n.state === 'failed' || n.state === 'skipped')) { p.state = 'skipped'; p.note = 'a part it needs failed'; continue }
          if (!needs.every(n => n.state === 'done')) continue
          going.set(p.name, doPart(p, p.want ? SIZES.indexOf(p.want) : usual).catch(e => { stopErr ??= e }).finally(() => going.delete(p.name)))
          await new Promise(ok => setTimeout(ok, 0))
        }
        if (!going.size) break
        await Promise.race(going.values())
      }
      await alone
      if (stopErr) throw stopErr
      // Parts that pass alone can still fail together, so the joined project is tested once more.
      if (job.test && job.parts.filter(p => p.state === 'done').length > 1) {
        const all = copies.open(`${job.id}-joined`)
        const t = await use.test(all.cwd, job.test)
        copies.close(all)
        job.joined = t.ok === null ? t.tail : t.ok ? 'passed' : 'failed'
        if (t.ok === false && !job.parts.some(p => p.name === 'fix-joined')) {
          const fix = { name: 'fix-joined', task: `Every part passed alone, but together the tests fail. Find the cause and fix it. End of the output:\n${t.tail}`, after: [], skill: null, want: 'top', state: 'waiting' }
          job.parts.push(fix)
          await doPart(fix, 2)
          if (fix.state === 'done') job.joined = 'passed after a fix'
        }
      }
      const parts = job.parts.filter(p => !OWN.includes(p.name))
      if (!solo && job.mode !== 'light' && parts.every(p => p.state === 'done') && !job.parts.some(p => p.name === 'final-check' && p.state === 'done')) {
        const findings = await finalCheck()
        if (findings.length) {
          const fix = { name: 'fix-check', task: `The finished job was checked as a whole. Points:\n${findings.map(f => `- ${f.problem} Example: ${f.example}`).join('\n')}\nCheck each one yourself. Fix the real ones and do what is missing. If none is real, change nothing and say why.`, after: [], skill: null, want: SIZES[job.parts.find(p => p.name === 'final-check').size], state: 'waiting' }
          job.parts.push(fix)
          await doPart(fix, SIZES.indexOf(fix.want))
          if (fix.state === 'failed' && fix.note.endsWith('it changed no files')) Object.assign(fix, { state: 'done', note: 'no change was needed' })
        }
      }
    }
    job.state = job.parts.every(p => p.state === 'done') ? 'done' : 'needs you'
    if (job.talk && !job.talk.agreed && !job.parts.length) job.state = 'needs you'
  } catch (e) {
    if (e instanceof NobodyLeft) { job.state = 'paused'; job.note = `Both agents have used up their limits, or only one is set up. Finished parts are kept. ${e.message} Continue later with team_status and action "continue".` }
    else if (e instanceof Stopped) { job.state = 'stopped'; job.note = 'Stopped. Finished parts are kept.' }
    else { job.state = 'needs you'; job.note = cut(e.message, 400) }
  } finally {
    clearInterval(watch); clearInterval(beat)
    if (job.state !== 'needs you') rmSync(clash, { force: true })
    try { copies?.clear() } catch {} // tried again when the next job starts
    for (const p of job.state === 'done' ? job.parts : []) rmSync(join(dir, `${p.name}.diff`), { force: true })
    try { addReport(project, inShort(job)) } catch {}
    for (const ask of opened) try { ask.close?.() } catch {}
    note()
  }
  return job
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , project, id] = process.argv
  let job
  for (let i = 0; i < 40 && !job; i++) { job = json(join(duoDir(project), 'jobs', id, 'job.json')); if (!job) await new Promise(ok => setTimeout(ok, 50)) }
  if (job) { job.pid = process.pid; await work(project, job) }
  process.exit(0)
}
