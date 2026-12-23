// Talks to the real Codex and Claude command-line tools. Each session exposes ask(prompt, schema).
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

// Fixed within a comparison. DUO_CODEX_MODEL tests another worker, such as gpt-6-luna.
export const MODELS = { codex: process.env.DUO_CODEX_MODEL || 'gpt-6.2-sol', claude: 'claude-sonnet-5-6' }

function run(cmd, args, { input, cwd, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, windowsHide: true })
    let out = '', err = '', timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      // On Windows, kill() would leave the agent's own child processes running.
      if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'])
      else child.kill('SIGKILL')
    }, timeoutMs)
    child.stdout.setEncoding('utf8').on('data', d => (out += d))
    child.stderr.setEncoding('utf8').on('data', d => (err += d))
    child.on('error', e => { clearTimeout(timer); reject(e) })
    child.on('close', code => {
      clearTimeout(timer)
      if (timedOut) reject(new Error('time limit reached'))
      else resolve({ code, out, err })
    })
    child.stdin.on('error', () => {}) // the process may exit before reading everything
    child.stdin.end(input)
  })
}

// The desktop app keeps Codex in folders whose names change, and an old copy may not read
// the current settings, so take the first copy that reports it is signed in.
let codexPath
export function findCodex() {
  if (codexPath) return codexPath
  const bin = join(process.env.LOCALAPPDATA ?? '', 'OpenAI', 'Codex', 'bin')
  const copies = existsSync(bin)
    ? readdirSync(bin).map(d => join(bin, d, 'codex.exe')).filter(existsSync)
    : []
  for (const exe of ['codex', ...copies]) {
    const r = spawnSync(exe, ['login', 'status'], { encoding: 'utf8', timeout: 20000, windowsHide: true })
    if (r.status === 0) return (codexPath = exe)
  }
  throw new Error('No signed-in Codex found. Open Codex and sign in, then try again.')
}

export function parseCodex(jsonl) {
  const events = jsonl.split('\n').flatMap(l => { try { return [JSON.parse(l)] } catch { return [] } })
  const usage = events.findLast(e => e.usage)?.usage
  return {
    id: events.find(e => e.thread_id)?.thread_id,
    usage: usage && { input: usage.input_tokens, cached: usage.cached_input_tokens, output: usage.output_tokens },
  }
}

const minus = (a, b) => ({ input: a.input - b.input, cached: a.cached - b.cached, output: a.output - b.output })

export function codexSession(cwd) {
  let id, before = { input: 0, cached: 0, output: 0 }
  return async function ask(prompt, schema, timeoutMs) {
    const dir = mkdtempSync(join(tmpdir(), 'duo-io-'))
    try {
      const last = join(dir, 'last.txt')
      const args = ['exec', '-s', 'workspace-write', '-C', cwd, '-m', MODELS.codex, '--ignore-user-config',
        '--disable', 'plugins', '--disable', 'apps', '--json', '-o', last]
      // Without a named sandbox type, Codex on Windows quietly becomes read-only.
      if (process.platform === 'win32') args.push('-c', 'windows.sandbox="elevated"')
      if (schema) {
        writeFileSync(join(dir, 'schema.json'), JSON.stringify(schema))
        args.push('--output-schema', join(dir, 'schema.json'))
      }
      args.push(...(id ? ['resume', id, '-'] : ['-']))
      const r = await run(findCodex(), args, { input: prompt, cwd, timeoutMs })
      const parsed = parseCodex(r.out)
      if (r.code !== 0 || !parsed.usage) throw new Error(`Codex failed (${r.code}): ${(r.err || r.out).trim().slice(-400)}`)
      id ??= parsed.id
      // Codex reports a running total for the whole session, so subtract what was counted already.
      const usage = minus(parsed.usage, before)
      before = parsed.usage
      const text = readFileSync(last, 'utf8')
      return { data: schema ? JSON.parse(text) : text, usage, raw: r.out }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
}

export function claudeSession(cwd) {
  let id
  return async function ask(prompt, schema, timeoutMs) {
    // Read-only tools: Claude reviews, and has no sandbox for commands on Windows.
    const args = ['-p', '--model', MODELS.claude, '--tools', 'Read,Glob,Grep', '--setting-sources', '',
      '--strict-mcp-config', '--output-format', 'json']
    if (schema) args.push('--json-schema', JSON.stringify(schema))
    if (id) args.push('--resume', id)
    const r = await run('claude', args, { input: prompt, cwd, timeoutMs })
    let j
    try { j = JSON.parse(r.out) } catch { throw new Error(`Claude failed (${r.code}): ${(r.err || r.out).trim().slice(-400)}`) }
    if (j.is_error) throw new Error(`Claude failed: ${String(j.result).slice(0, 400)}`)
    if (schema && !j.structured_output) throw new Error('Claude did not return the required format')
    id = j.session_id
    const u = j.usage, cached = u.cache_read_input_tokens ?? 0
    return {
      data: schema ? j.structured_output : j.result,
      usage: { input: u.input_tokens + (u.cache_creation_input_tokens ?? 0) + cached, cached, output: u.output_tokens },
      raw: r.out,
    }
  }
}
