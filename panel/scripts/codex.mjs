// Prints {"state","limits"} for Codex as JSON. Makes no model call. "login" opens Codex's own sign-in.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const bin = join(process.env.LOCALAPPDATA ?? '', 'OpenAI', 'Codex', 'bin')
const copies = existsSync(bin) ? readdirSync(bin).map(d => join(bin, d, 'codex.exe')).filter(existsSync) : []
const tried = ['codex', ...copies].map(exe => ({
  exe, r: spawnSync(exe, ['login', 'status'], { encoding: 'utf8', timeout: 15000, windowsHide: true }),
})).filter(t => !t.r.error)
const signedIn = tried.find(t => t.r.status === 0)
// An old copy can fail for other reasons, so only this message means "signed out".
const signedOut = tried.find(t => /not logged in/i.test(t.r.stdout + t.r.stderr))
const none = { fiveHour: null, week: null }

if (process.argv[2] === 'login') {
  const exe = (signedOut ?? signedIn)?.exe
  if (!exe) process.exit(1)
  process.exit(spawnSync(exe, ['login'], { stdio: 'ignore', timeout: 300000 }).status ?? 1)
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

console.log(JSON.stringify(signedIn
  ? { state: 'connected', limits: await limits(signedIn.exe) }
  : { state: signedOut ? 'signed-out' : 'missing', limits: none }))
