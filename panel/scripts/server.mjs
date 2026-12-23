// The Codex side: an MCP server with one tool, which serves the dashboard on this computer only.
import { createHash, randomBytes } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { basename, isAbsolute, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { codexLogin, codexStatus } from './codex.mjs'
import { whoCanWork } from './who.mjs'
import { CLAUDE, CODEX } from '../hooks/logos.mjs'

const MODES = ['off', 'light', 'full', 'ultra'], MAINS = ['claude', 'codex', 'both']
const page = fileURLToPath(new URL('../web/index.html', import.meta.url))
const json = path => { try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null } }

function claudeState() {
  const r = spawnSync('claude', ['auth', 'status'], { encoding: 'utf8', timeout: 15000, windowsHide: true })
  if (r.error) return 'missing'
  try { return JSON.parse(r.stdout).loggedIn ? 'connected' : 'signed-out' } catch { return 'signed-out' }
}

export function dashboard(project, agents = { codexStatus, claudeState }) {
  const shared = join(project, '.duo')
  mkdirSync(shared, { recursive: true })
  // Keeps private work out of Git, whatever the project's own rules are.
  if (!existsSync(join(shared, '.gitignore'))) writeFileSync(join(shared, '.gitignore'), '*\n')
  const key = randomBytes(16).toString('hex') // only the page we serve can change anything
  let cached, checkedAt = 0
  const status = () => {
    if (Date.now() - checkedAt > 60000) {
      checkedAt = Date.now()
      cached = agents.codexStatus().then(codex => ({ codex, claude: agents.claudeState() }))
    }
    return cached
  }
  const choices = () => {
    const s = json(join(shared, 'settings.json'))
    return { mode: MODES.includes(s?.mode) ? s.mode : 'full', main: MAINS.includes(s?.main) ? s.main : 'both' }
  }
  const server = createServer(async (req, res) => {
    const reply = (code, body, type = 'application/json') => {
      res.writeHead(code, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'" })
      res.end(type === 'application/json' ? JSON.stringify(body) : body)
    }
    try {
      // Another website could point its own name at this computer, so only our address is answered.
      if (req.headers.host !== `127.0.0.1:${server.address().port}`) return reply(403, { error: 'wrong address' })
      if (req.method === 'GET' && req.url === '/') {
        return reply(200, readFileSync(page, 'utf8').replace('{{KEY}}', key).replace('{{CLAUDE}}', CLAUDE).replace('{{CODEX}}', CODEX), 'text/html')
      }
      if (req.headers['x-key'] !== key) return reply(403, { error: 'open the page again' })
      if (req.method === 'GET' && req.url === '/status') {
        const s = await status()
        const seen = json(join(shared, 'claude.json')), none = { fiveHour: null, week: null }
        return reply(200, { project: basename(project), ...s, seen, choices: choices(), now: Date.now(), who: whoCanWork(seen?.limits ?? none, s.codex.limits, Date.now()) })
      }
      if (req.method === 'POST' && req.url === '/choose') {
        let body = ''
        for await (const d of req) if ((body += d).length > 1000) return reply(413, { error: 'too long' })
        const ask = JSON.parse(body)
        const next = { ...choices(), ...(MODES.includes(ask.mode) && { mode: ask.mode }), ...(MAINS.includes(ask.main) && { main: ask.main }) }
        writeFileSync(join(shared, 'settings.json'), JSON.stringify(next, null, 2) + '\n')
        return reply(200, next)
      }
      if (req.method === 'POST' && (req.url === '/connect/codex' || req.url === '/connect/claude')) {
        checkedAt = 0
        if (req.url.endsWith('codex')) return reply(200, { opened: codexLogin() })
        spawn('claude', ['auth', 'login'], { stdio: 'ignore', windowsHide: true, timeout: 300000 }).on('error', () => {})
        return reply(200, { opened: true })
      }
      reply(404, { error: 'not found' })
    } catch (e) {
      if (!res.headersSent) reply(400, { error: String(e.message) })
    }
  })
  return new Promise((ok, fail) => {
    // The same project gets the same address each time; if it is taken, any free one will do.
    const usual = 47000 + createHash('sha256').update(project.toLowerCase()).digest().readUInt16BE(0) % 1000
    server.once('error', () => server.once('error', fail).listen(0, '127.0.0.1'))
    server.once('listening', () => ok({ url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() }))
    server.listen(usual, '127.0.0.1')
  })
}

const TOOL = {
  name: 'dashboard',
  description: 'Opens the twinparley dashboard: Claude and Codex connection, 5-hour and weekly limits, mode and main agent. Returns a local address; open it in the in-app browser beside the chat.',
  inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'Full path of the project folder that is open' } }, required: ['project'], additionalProperties: false },
}

function serve() {
  const open = new Map()
  const send = o => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n')
  const lines = createInterface({ input: process.stdin })
  lines.on('close', () => process.exit(0))
  lines.on('line', async line => {
    let m
    try { m = JSON.parse(line) } catch { return }
    if (m.id === undefined) return
    if (m.method === 'initialize') return send({ id: m.id, result: { protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'twinparley', version: '0.2.0' } } })
    if (m.method === 'ping') return send({ id: m.id, result: {} })
    if (m.method === 'tools/list') return send({ id: m.id, result: { tools: [TOOL] } })
    if (m.method !== 'tools/call' || m.params?.name !== 'dashboard') return send({ id: m.id, error: { code: -32601, message: 'not found' } })
    try {
      const given = m.params.arguments?.project
      if (typeof given !== 'string' || !isAbsolute(given) || !statSync(given).isDirectory()) throw new Error('project must be the full path of an existing folder')
      const project = resolve(given)
      if (!open.has(project)) open.set(project, await dashboard(project))
      send({ id: m.id, result: { content: [{ type: 'text', text: `Dashboard: ${open.get(project).url}\nOpen this address in the in-app browser. It works while this Codex session is open.` }] } })
    } catch (e) {
      send({ id: m.id, result: { isError: true, content: [{ type: 'text', text: e.message }] } })
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) serve()
