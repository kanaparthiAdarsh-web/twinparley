// node proof/run.mjs <task|all> [way,way] [--times 1]
import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { MODELS, claudeSession, codexSession, findCodex } from './agents.mjs'
import { LIMITS, meter } from './meter.mjs'
import { ways } from './ways.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const TASKS = join(ROOT, 'tasks')
export const taskNames = () => readdirSync(TASKS)

export function score(task, workDir) {
  const check = join(ROOT, 'proof', 'check.mjs')
  const taskDir = join(TASKS, task)
  const r = spawnSync(process.execPath, ['--permission', `--allow-fs-read=${check}`, `--allow-fs-read=${taskDir}`,
    `--allow-fs-read=${workDir}`, check, taskDir, workDir], { encoding: 'utf8', timeout: 60000, windowsHide: true })
  const line = r.stdout?.split('\n').findLast(l => l.startsWith('RESULT '))
  return line ? JSON.parse(line.slice(7)) : [{ name: 'finishes', ok: false, why: (r.stderr || 'no result').slice(0, 200) }]
}

export async function runOne(task, way, { open, limits = LIMITS, log } = {}) {
  // A throwaway copy outside this repo, so the hidden tests are not beside the agents.
  const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'duo-work-')))
  try {
    cpSync(join(TASKS, task, 'start'), work, { recursive: true })
    const git = (...a) => execFileSync('git', ['-C', work, '-c', 'user.name=duo', '-c', 'user.email=duo@localhost', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    git('init', '-q'); git('add', '-A'); git('commit', '-qm', 'start')
    const text = readFileSync(join(TASKS, task, 'task.md'), 'utf8')
    let peeked = false
    const m = meter(open(work), limits, e => {
      // The sandbox limits writing, not reading, so notice an agent opening the hidden tests.
      if (/tasks[\\/]+\w+[\\/]+check\.mjs|test[\\/]+solutions/.test(e.raw ?? '')) peeked = true
      log?.({ task, way, ...e })
    })
    let info = {}, error = null
    try { info = await ways[way](m.agents, text) } catch (e) { error = e.message }
    const tests = score(task, work)
    git('add', '-A')
    const diff = git('diff', '--cached', '--stat').trim().split('\n').at(-1).trim()
    // Every task needs a change, so none means the setup failed, not the way of working.
    if (!error && !diff) error = 'invalid run: no files were changed'
    return {
      task, way, passed: tests.filter(t => t.ok).length, total: tests.length,
      accepted: !error && !peeked && tests.every(t => t.ok),
      failed: tests.filter(t => !t.ok), error, peeked, ...info,
      seconds: Math.round(m.elapsed() / 1000), fresh: m.fresh(), ...m.total,
      diff,
    }
  } finally {
    try { rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch { /* a temp folder still in use is harmless */ }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const at = args.indexOf('--times')
  const times = at < 0 ? 1 : Number(args.splice(at, 2)[1])
  const tasks = args[0] === 'all' ? taskNames() : [args[0]]
  const chosen = args[1]?.split(',') ?? Object.keys(ways)
  if (!Number.isInteger(times) || times < 1 || !tasks.every(t => t && existsSync(join(TASKS, t, 'task.md'))) || !chosen.every(w => ways[w])) {
    console.error(`Use: node proof/run.mjs <${taskNames().join('|')}|all> [${Object.keys(ways).join(',')}] [--times 1]`)
    process.exit(2)
  }
  findCodex()
  mkdirSync(join(ROOT, 'results', 'logs'), { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const open = cwd => ({ codex: codexSession(cwd), claude: claudeSession(cwd) })
  for (let i = 0; i < times; i++) for (const task of tasks) {
    // The ways run side by side in separate folders, so none gets a quieter moment than another.
    await Promise.all(chosen.map(async way => {
      const r = await runOne(task, way, { open, log: e => appendFileSync(join(ROOT, 'results', 'logs', `${stamp}.jsonl`), JSON.stringify(e) + '\n') })
      appendFileSync(join(ROOT, 'results', 'runs.jsonl'), JSON.stringify({ at: stamp, models: MODELS, ...r }) + '\n')
      console.log(`${task} / ${way}: ${r.passed}/${r.total} tests, ${r.calls} calls, ${r.fresh} new + ${r.cached} cached tokens, ${r.seconds}s${r.error ? ', ERROR ' + r.error : ''}${r.peeked ? ', PEEKED' : ''}`)
    }))
  }
}
