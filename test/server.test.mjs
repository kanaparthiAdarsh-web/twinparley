import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import { scene } from '../panel/scripts/duo.mjs'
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

test('the server answers the way the apps ask', async () => {
  const child = spawn(process.execPath, [join(import.meta.dirname, '../panel/scripts/server.mjs')])
  const answers = {}
  createInterface({ input: child.stdout }).on('line', l => { const m = JSON.parse(l); answers[m.id] = m })
  const ask = (id, method, params) => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  child.stdin.write('not json\n')
  ask(1, 'initialize', { protocolVersion: '2025-06-18' })
  ask(2, 'tools/list')
  ask(3, 'tools/call', { name: 'find_skill', arguments: { task: 'slow postgres query' } })
  ask(4, 'tools/call', { name: 'open_skill', arguments: { id: 'no/such/skill' } })
  ask(5, 'tools/call', { name: 'dashboard', arguments: { project: 'relative' } })
  ask(6, 'tools/call', { name: 'other' })
  for (let i = 0; i < 100 && Object.keys(answers).length < 6; i++) await new Promise(ok => setTimeout(ok, 50))
  const closed = new Promise(ok => child.on('close', ok))
  child.stdin.end()
  assert.equal(await closed, 0)
  assert.deepEqual(answers[2].result.tools.map(t => t.name), ['find_skill', 'open_skill', 'team_start', 'team_status', 'dashboard'])
  assert.equal(answers[3].result.isError, undefined)
  assert.match(answers[3].result.content[0].text, /postgres/i)
  assert.ok(answers[4].result.isError && answers[5].result.isError)
  assert.ok(answers[6].error)
})

test('the scene shows who is really working, and forgets an app that closed', () => {
  const now = 1e9, c = pose => ({ pose, at: now }), x = { pose: 'works', at: now }
  assert.equal(scene(null, null, null, now), 'rest')
  assert.equal(scene(c('types'), null, null, now), 'claude-types')
  assert.equal(scene(c(null), x, null, now), 'codex-works')
  assert.equal(scene(c('thinks'), x, null, now), 'together')
  assert.equal(scene(c('thinks'), x, { at: now }, now), 'conflict')
  assert.equal(scene({ pose: 'types', at: 1 }, { pose: 'works', at: 1 }, { at: 1 }, now), 'rest')
})

test('dashboard: serves the setup page, its checks and the token records, only with the key', async t => {
  const project = mkdtempSync(join(tmpdir(), 'duo-server-'))
  const { url, close } = await dashboard(project, { ...agents, checks: async p => ({ node: true, project: p === project, scripts: null }) })
  t.after(close)
  const html = await (await fetch(url + 'setup')).text()
  assert.doesNotMatch(html, /{{\w+}}/, 'every name is filled in')
  const headers = { 'x-key': /KEY='([0-9a-f]{32})'/.exec(html)[1] }
  assert.deepEqual(await (await fetch(url + 'checks', { headers })).json(), { node: true, project: true, scripts: null })
  const s = await (await fetch(url + 'stats', { headers })).json()
  assert.deepEqual([s.jobs, s.change, s.days.length], [0, null, 14])
  assert.match(s.picture, /^<svg/)
  for (const path of ['checks', 'stats']) assert.equal((await fetch(url + path)).status, 403)
})
