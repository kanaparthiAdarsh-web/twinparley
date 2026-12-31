// Talks to the real Codex and Claude command-line tools. Each session exposes ask(prompt, schema).
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { appServer } from './codex.mjs'

// The default when no model is named. DUO_CODEX_MODEL tests another worker, such as gpt-6-luna.
export const MODELS = { codex: process.env.DUO_CODEX_MODEL || 'gpt-6.2-sol', claude: 'claude-sonnet-5-6' }

const running = new Set()
// On Windows, kill() would leave the agent's own child processes running.
const end = child => {
  if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true })
  else child.kill('SIGKILL')
}
export const stopAll = () => { for (const child of running) end(child) }

// The messages both apps give when the 5-hour or weekly limit is used up.
export const isLimit = e => {
  const words = String(e?.message ?? e)
  return /usage.?limit|hit your (\S+ ){0,2}limit|(session|weekly|5-hour) limit|out of credits/i.test(words) && !/not your usage limit/i.test(words) // a short pause for everyone is not a used-up limit
}

export function run(cmd, args, { input = '', cwd, timeoutMs }) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, windowsHide: true })
    running.add(child)
    let out = '', err = '', timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      end(child)
    }, timeoutMs)
    child.stdout.setEncoding('utf8').on('data', d => (out += d))
    child.stderr.setEncoding('utf8').on('data', d => (err += d))
    child.on('error', e => { clearTimeout(timer); running.delete(child); reject(e) })
    child.on('close', code => {
      clearTimeout(timer)
      running.delete(child)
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

// Codex adds every new work folder to the person's settings as trusted. Naming the folder here
// prevents that; "untrusted" also means it ignores Codex settings kept inside the project.
function noTrustEntry(cwd) {
  const git = spawnSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd, encoding: 'utf8', windowsHide: true })
  // For a worker's copy, Codex looks at the project the copy came from.
  const roots = new Set([resolve(cwd), ...(git.status === 0 ? [resolve(git.stdout.trim(), '..')] : [])])
  return ['-c', `projects={${[...roots].map(r => `${JSON.stringify(r)}={trust_level="untrusted"}`).join(',')}}`]
}

// web: may search the internet. Such a session gets an empty folder, so no page can make it leak the project.
export function codexSession(cwd, { write = true, web = false } = {}) {
  let id, before = { input: 0, cached: 0, output: 0 }
  return async function ask(prompt, schema, timeoutMs, model = MODELS.codex, effort) {
    const dir = mkdtempSync(join(tmpdir(), 'duo-io-'))
    try {
      const last = join(dir, 'last.txt')
      const args = ['exec', '-s', write ? 'workspace-write' : 'read-only', '-C', cwd, '-m', model, '--ignore-user-config', ...noTrustEntry(cwd),
        '--disable', 'plugins', '--disable', 'apps', '--json', '-o', last]
      // Without a named sandbox type, Codex on Windows quietly becomes read-only.
      if (process.platform === 'win32') args.push('-c', 'windows.sandbox="elevated"')
      if (web) args.push('--skip-git-repo-check', '-c', 'web_search="live"')
      if (effort) args.push('-c', `model_reasoning_effort="${effort}"`)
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

// The same worker as a chat the person can see in the Codex app, under their project. Closing it
// moves the chat to Codex's archive. If Codex cannot open one, the hidden kind does the work.
export function codexChat(cwd, title, project) {
  let server, id, hidden, before = { input: 0, cached: 0, output: 0 }, onEvent = () => {}
  const minutes = ms => new Promise((_, no) => setTimeout(() => no(new Error('time limit reached')), ms).unref())
  async function begin(model) {
    server = await appServer(findCodex(), {}, ['--disable', 'plugins', '--disable', 'apps', ...noTrustEntry(cwd), ...(process.platform === 'win32' ? ['-c', 'windows.sandbox="elevated"'] : [])])
    running.add(server.child)
    server.child.on('close', () => { running.delete(server?.child); onEvent('closed') })
    server.listen((method, p) => onEvent(method, p))
    // The person's own tool servers are not for workers.
    const { config } = await server.call('config/read', { includeLayers: false, cwd })
    const off = Object.fromEntries(Object.keys(config.mcp_servers ?? {}).map(n => [`mcp_servers.${n}.enabled`, false]))
    const { thread } = await server.call('thread/start', { cwd: project, model, sandbox: 'workspace-write', approvalPolicy: 'never', config: off })
    id = thread.id
    await server.call('thread/name/set', { threadId: id, name: title })
  }
  async function ask(prompt, schema, timeoutMs, model = MODELS.codex, effort) {
    if (!id && !hidden) try { await begin(model) } catch { ask.close(); id = undefined; hidden = codexSession(cwd) }
    if (hidden) return hidden(prompt, schema, timeoutMs, model, effort)
    let text = '', total
    const finished = new Promise((ok, no) => {
      onEvent = (method, p) => {
        if (method === 'closed') return no(new Error('Codex closed'))
        if (p?.threadId !== id) return
        if (method === 'item/completed' && p.item.type === 'agentMessage') text = p.item.text
        if (method === 'thread/tokenUsage/updated') total = p.tokenUsage.total
        if (method === 'turn/completed') p.turn.status === 'completed' ? ok() : no(new Error(`Codex failed: ${p.turn.error?.codexErrorInfo === 'usageLimitExceeded' ? 'usage limit reached. ' : ''}${p.turn.error?.message ?? p.turn.status}`))
      }
    })
    finished.catch(() => {})
    await server.call('turn/start', { threadId: id, cwd, runtimeWorkspaceRoots: [cwd], sandboxPolicy: { type: 'workspaceWrite', writableRoots: [], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false }, input: [{ type: 'text', text: prompt, text_elements: [] }], model, effort: effort ?? null, outputSchema: schema ?? null })
    try { await Promise.race([finished, minutes(timeoutMs)]) } catch (e) { if (e.message === 'time limit reached') end(server.child); throw e }
    if (!total) throw new Error('Codex did not report its tokens')
    const now = { input: total.inputTokens, cached: total.cachedInputTokens, output: total.outputTokens }
    const usage = minus(now, before)
    before = now
    return { data: schema ? JSON.parse(text) : text, usage, raw: text }
  }
  ask.close = async () => {
    const s = server
    server = undefined
    onEvent = () => {}
    if (!s) return
    const done = async srv => { try { await srv.call('thread/archive', { threadId: id }) } finally { srv.close() } }
    try {
      if (!id) return s.close()
      // After a stop its server is gone, so a new one tidies up.
      await done(s).catch(async () => done(await appServer(findCodex())))
    } catch {} // the chat then stays in the list; nothing is lost
  }
  return ask
}

export function claudeSession(cwd, { write = false, web = false } = {}) {
  let id
  async function ask(prompt, schema, timeoutMs, model = MODELS.claude, effort) {
    // Never a command tool: Claude has no sandbox for commands on Windows. It edits only inside cwd.
    const args = ['-p', '--model', model, '--tools', web ? 'WebSearch,WebFetch' : write ? 'Read,Glob,Grep,Edit,Write' : 'Read,Glob,Grep', '--setting-sources', '',
      ...(write ? ['--permission-mode', 'acceptEdits'] : web ? ['--allowedTools', 'WebSearch,WebFetch'] : []),
      '--strict-mcp-config', '--output-format', 'json']
    if (schema) args.push('--json-schema', JSON.stringify(schema))
    if (effort) args.push('--effort', effort)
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
  // Removes only this session's own chat file. Codex keeps such sessions out of its chat list by itself.
  ask.close = () => {
    if (!id) return
    const dir = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'projects', resolve(cwd).replace(/[^a-zA-Z0-9]/g, '-'))
    rmSync(join(dir, `${id}.jsonl`), { force: true })
    try { rmdirSync(dir) } catch {} // stays if it holds other chats
  }
  return ask
}
