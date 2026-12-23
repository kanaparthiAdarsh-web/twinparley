import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { dashboard } from '../panel/scripts/server.mjs'

const none = { fiveHour: null, week: null }
const agents = { codexStatus: async () => ({ state: 'connected', limits: none }), claudeState: () => 'signed-out' }
const withHost = (url, host) => new Promise(ok => request(url, { headers: { host } }, r => { r.resume(); ok(r.statusCode) }).end())

test('dashboard: shows status, saves choices, refuses other pages', async t => {
  const project = mkdtempSync(join(tmpdir(), 'duo-server-'))
  const { url, close } = await dashboard(project, agents)
  t.after(close)
  const html = await (await fetch(url)).text()
  const key = /'x-key':'([0-9a-f]{32})'/.exec(html)[1]
  const headers = { 'x-key': key }
  assert.ok(!html.includes('{{'))
  assert.match(url, /^http:\/\/127\.0\.0\.1:/)

  let s = await (await fetch(url + 'status', { headers })).json()
  assert.equal(s.claude, 'signed-out')
  assert.equal(s.seen, null)
  assert.deepEqual(s.choices, { mode: 'full', main: 'both' })
  assert.ok(!JSON.stringify(s).includes(tmpdir()), 'the full path is not shown')

  await fetch(url + 'choose', { method: 'POST', headers, body: JSON.stringify({ main: 'codex', mode: 'nonsense', extra: 1 }) })
  assert.deepEqual(JSON.parse(readFileSync(join(project, '.duo', 'settings.json'))), { mode: 'full', main: 'codex' })
  assert.equal(readFileSync(join(project, '.duo', '.gitignore'), 'utf8'), '*\n')

  writeFileSync(join(project, '.duo', 'claude.json'), '{half written')
  assert.equal((await (await fetch(url + 'status', { headers })).json()).seen, null)

  assert.equal((await fetch(url + 'status')).status, 403)
  assert.equal((await fetch(url + 'choose', { method: 'POST', body: '{"main":"claude"}' })).status, 403)
  assert.equal((await fetch(url + 'connect/codex', { method: 'POST' })).status, 403)
  assert.equal(await withHost(url, 'evil.example'), 403)
  assert.equal((await fetch(url + 'choose', { method: 'POST', headers, body: 'not json' })).status, 400)
  assert.equal((await fetch(url + 'choose', { method: 'POST', headers, body: 'x'.repeat(2000) })).status, 413)
  assert.ok(existsSync(join(project, '.duo')))
})
