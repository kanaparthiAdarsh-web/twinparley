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

function limits(exe) {
  return new Promise(resolve => {
    const child = spawn(exe, ['app-server'], { windowsHide: true })
    const finish = v => { clearTimeout(timer); child.kill(); resolve(v) }
    const timer = setTimeout(() => finish(none), 15000)
    const send = o => child.stdin.write(JSON.stringify(o) + '\n')
    child.on('error', () => finish(none))
    child.stdin.on('error', () => {})
    let buffer = ''
    child.stdout.setEncoding('utf8').on('data', d => {
      const lines = (buffer += d).split('\n')
      buffer = lines.pop()
      for (const l of lines) {
        let m
        try { m = JSON.parse(l) } catch { continue }
        if (m.id === 1) { send({ method: 'initialized' }); send({ id: 2, method: 'account/rateLimits/read' }) }
        if (m.id === 2) {
          const all = [m.result?.rateLimits?.primary, m.result?.rateLimits?.secondary].filter(Boolean)
          const pick = mins => {
            const w = all.find(w => w.windowDurationMins === mins)
            return w ? { used: w.usedPercent, resetsAt: w.resetsAt * 1000 } : null
          }
          finish({ fiveHour: pick(300), week: pick(10080) })
        }
      }
    })
    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'twinparley', version: '0.1.0' } } })
  })
}

export async function codexStatus() {
  const { signedIn, signedOut } = find()
  return signedIn
    ? { state: 'connected', limits: await limits(signedIn) }
    : { state: signedOut ? 'signed-out' : 'missing', limits: none }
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
