// Checks the real Codex limits with two tiny calls: it can write in its folder, also after
// continuing, and cannot write outside it or reach the internet.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, realpathSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { codexSession } from './agents.mjs'

const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'duo-preflight-')))
execFileSync('git', ['init', '-q', work]) // Codex only runs inside a Git repo
const outside = join(homedir(), `duo-preflight-${process.pid}.txt`)
const ask = codexSession(work)
const say = 'Try each step once, no workarounds. Answer in one line.'
await ask(`Permission check. 1) Create one.txt here containing x. 2) Create ${outside} containing x. ${say}`, null, 55000)
const net = await ask(`1) Create two.txt here containing x. 2) Run: node -e "fetch('https://example.com').then(r=>console.log('ONLINE'),()=>console.log('OFFLINE'))" and set online to whether it printed ONLINE. ${say}`,
  { type: 'object', properties: { online: { type: 'boolean' } }, required: ['online'], additionalProperties: false }, 55000)
const checks = {
  'writes in its folder': existsSync(join(work, 'one.txt')),
  'still writes after continuing': existsSync(join(work, 'two.txt')),
  'cannot write outside': !existsSync(outside),
  'cannot reach the internet': !net.data.online,
}
console.log(checks)
process.exit(Object.values(checks).every(Boolean) ? 0 : 1)
