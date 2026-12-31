// Prints {"state","limits"} for Codex as JSON. Makes no model call. "login" opens Codex's own sign-in.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const none = { fiveHour: null, week: null }

function find() {
  const bin = join(process.env.LOCALAPPDATA ?? '', 'OpenAI', 'Codex', 'bin')
  const copies = existsSync(bin) ? readdirSync(bin).map(d => join(bin, d, 'codex.exe')).filter(existsSync) : []
  const tried = ['codex', ...copies].map(exe => ({
    exe, r: spawnSync(exe, ['login', 'status'], { encoding: 'utf8', timeout: 15000, windowsHide: true }),
  })).filter(t => !t.r.error)
  return {
    signedIn: tried.find(t => t.r.status === 0)?.exe,
    // An old copy can fail for other reasons, so only this message means "signed out".
    signedOut: tried.find(t => /not logged in/i.test(t.r.stdout + t.r.stderr))?.exe,
  }
}

// Talks to Codex's own local server. No model call is made.
export async function appServer(exe, env = {}, args = []) {
  const child = spawn(exe, ['app-server', ...args], { windowsHide: true, env: { ...process.env, ...env } })
  const waiting = new Map(), told = [], always = []
  let id = 0, buffer = '', gone
  const fail = e => { gone = e; for (const w of [...waiting.values(), ...told]) w.no(e) }
  child.on('error', fail).on('close', () => fail(new Error('Codex closed')))
  child.stdin.on('error', () => {})
  child.stderr.resume()
  child.stdout.setEncoding('utf8').on('data', d => {
    const lines = (buffer += d).split('\n')
    buffer = lines.pop()
    for (const l of lines) {
      let m
      try { m = JSON.parse(l) } catch { continue }
      if (m.method) { for (const f of always) f(m.method, m.params); for (const t of told) if (t.method === m.method) t.ok(m.params) } else if (waiting.has(m.id)) {
        const w = waiting.get(m.id)
        waiting.delete(m.id)
        if (m.error) w.no(new Error(m.error.message)); else w.ok(m.result)
      }
    }
  })
  const timed = (start, ms = 15000) => new Promise((ok, no) => {
    if (gone) return no(gone)
    const timer = setTimeout(() => no(new Error('Codex did not answer')), ms)
    start({ ok: v => { clearTimeout(timer); ok(v) }, no: e => { clearTimeout(timer); no(e) } })
  })
  const write = o => child.stdin.write(JSON.stringify(o) + '\n')
  const call = (method, params) => timed(w => { waiting.set(++id, w); write({ id, method, params }) })
  const heard = (method, ms) => timed(w => told.push({ method, ...w }), ms)
  const close = () => { child.kill() }
  try {
    await call('initialize', { clientInfo: { name: 'twinparley', version: '0.11.0' }, capabilities: { experimentalApi: true } })
  } catch (e) { close(); throw e }
  write({ method: 'initialized' })
  return { call, heard, close, child, listen: f => always.push(f) }
}

async function limits(exe) {
  let server
  try {
    server = await appServer(exe)
    const { rateLimits } = await server.call('account/rateLimits/read')
    const pick = mins => {
      const w = [rateLimits?.primary, rateLimits?.secondary].find(w => w?.windowDurationMins === mins)
      return w ? { used: w.usedPercent, resetsAt: w.resetsAt * 1000 } : null
    }
    return { fiveHour: pick(300), week: pick(10080) }
  } catch { return none } finally { server?.close() }
}

export async function codexStatus() {
  const { signedIn, signedOut } = find()
  return signedIn
    ? { state: 'connected', limits: await limits(signedIn) }
    : { state: signedOut ? 'signed-out' : 'missing', limits: none }
}

// For the setup page: is the plugin in Codex, and did the person approve its scripts?
export async function codexSetup(cwd) {
  const { signedIn } = find()
  if (!signedIn) return null
  let server
  try {
    server = await appServer(signedIn)
    const [plugins, hooks] = await Promise.all([server.call('plugin/installed', {}), server.call('hooks/list', { cwds: [cwd] })])
    const mine = plugins.marketplaces.flatMap(m => m.plugins).some(p => p.name === 'twinparley' && p.installed && p.enabled)
    const all = new Map(hooks.data.flatMap(d => d.hooks).filter(h => h.pluginId?.startsWith('twinparley@')).map(h => [h.key, h]))
    return { installed: mine, scripts: all.size, approved: [...all.values()].filter(h => h.trustStatus === 'trusted').length }
  } catch { return null } finally { server?.close() }
}

// Opens Codex's own sign-in page. The person signs in there; nothing passes through here.
export function codexLogin() {
  const { signedIn, signedOut } = find()
  const exe = signedOut ?? signedIn
  if (exe) spawn(exe, ['login'], { stdio: 'ignore', windowsHide: true, timeout: 300000 }).on('error', () => {})
  return Boolean(exe)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === 'login') process.exitCode = codexLogin() ? 0 : 1
  else console.log(JSON.stringify(await codexStatus()))
}
