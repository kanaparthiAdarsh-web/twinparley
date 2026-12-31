// The MCP server both apps start: finds and opens skills, and serves the dashboard on this computer only.
import { createHash, randomBytes } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { basename, isAbsolute, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { codexLogin, codexSetup, codexStatus } from './codex.mjs'
import { columns } from './chart.mjs'
import { change, stats } from './stats.mjs'
import { answer, open as openSkill, wider } from './skills.mjs'
import { duo, SAYS, scene, withTeam } from './duo.mjs'
import { addGemini, current, goOn, report, start, stop } from './hub.mjs'
import { whoCanWork } from './who.mjs'
import { CLAUDE, CODEX } from '../hooks/logos.mjs'

const MODES = ['off', 'light', 'full', 'ultra'], MAINS = ['claude', 'codex', 'both']
const PAGES = { '/': 'index.html', '/setup': 'setup.html' }
const json = path => { try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null } }

function claudeState() {
  const r = spawnSync('claude', ['auth', 'status'], { encoding: 'utf8', timeout: 15000, windowsHide: true })
  if (r.error) return 'missing'
  try { return JSON.parse(r.stdout).loggedIn ? 'connected' : 'signed-out' } catch { return 'signed-out' }
}

// true, false, or null when it could not be read. Nothing is changed.
async function checks(project) {
  const works = (...cmd) => spawnSync(cmd[0], cmd.slice(1), { cwd: project, timeout: 10000, windowsHide: true }).status === 0
  const [codex, inCodex] = await Promise.all([codexStatus(), codexSetup(project)])
  const file = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'), 'plugins', 'installed_plugins.json')
  const plugins = existsSync(file) ? json(file) : {} // no file: nothing is installed
  return {
    node: Number(process.versions.node.split('.')[0]) >= 22, git: works('git', '--version'), project: works('git', 'rev-parse', '--git-dir'),
    claude: claudeState() === 'connected', codex: codex.state === 'connected',
    inClaude: plugins && Object.keys(plugins.plugins ?? {}).some(p => p.startsWith('twinparley@')),
    inCodex: inCodex && inCodex.installed, scripts: inCodex && inCodex.scripts > 0 && inCodex.approved === inCodex.scripts,
  }
}

export function dashboard(project, agents = { codexStatus, claudeState, checks }) {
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
      if (req.method === 'GET' && Object.hasOwn(PAGES, req.url)) {
        return reply(200, readFileSync(fileURLToPath(new URL(`../web/${PAGES[req.url]}`, import.meta.url)), 'utf8').replace('{{KEY}}', key).replace('{{CLAUDE}}', CLAUDE).replace('{{CODEX}}', CODEX), 'text/html')
      }
      if (req.headers['x-key'] !== key) return reply(403, { error: 'open the page again' })
      if (req.method === 'GET' && req.url === '/status') {
        const s = await status()
        const seen = json(join(shared, 'claude.json')), none = { fiveHour: null, week: null }
        return reply(200, { project: basename(project), ...s, seen, choices: choices(), now: Date.now(), who: whoCanWork(seen?.limits ?? none, s.codex.limits, Date.now()) })
      }
      if (req.method === 'GET' && req.url === '/scene') {
        const part = name => json(join(shared, name)), debate = part('debate.json')
        const name = scene(...withTeam(part('busy-claude.json'), part('busy-codex.json'), current(project)), debate, Date.now())
        return reply(200, { name, team: current(project) && report(current(project)), says: SAYS[name], picture: duo(name, 144), debate: name === 'conflict' ? debate : null })
      }
      if (req.method === 'GET' && req.url === '/stats') {
        const s = stats(project)
        return reply(200, { ...s, change: change(s.compares), picture: columns(s.days, 700, 120) })
      }
      if (req.method === 'GET' && req.url === '/checks') return reply(200, await agents.checks(project))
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

const text = (properties, required) => ({ type: 'object', properties, required, additionalProperties: false })
const TOOLS = [{
  name: 'find_skill',
  description: 'Find the right skill for one kind of work, from a hand-made map, the installed skills and 1,223 more (design, frontend, backend, motion, 3D, testing, security, marketing, trading and others). Use once per kind of work, before specialised work.',
  inputSchema: text({ task: { type: 'string', description: 'One kind of work in 2 to 4 plain English words, like scroll animation. No names or private details' }, wider: { type: 'boolean', description: 'Also search the public skills.sh directory with these words. Only if a normal search had nothing useful' } }, ['task']),
}, {
  name: 'open_skill',
  description: 'Read one skill found with find_skill. Open only the one that fits the job.',
  inputSchema: text({ id: { type: 'string' }, user_approved: { type: 'boolean', description: 'True only if the user approved this held or unchecked skill in the chat' } }, ['id']),
}, {
  name: 'team_start',
  description: 'Let Claude and Codex work as a team on this project, in the background. Give 1 to 12 parts; parts that do not need each other run at the same time, each in its own copy, then get tested, checked by the other agent and joined. With plan: true and no parts, both agents debate a plan until they agree, split it into phases and pick a model for each. Without either, they debate the goal as a question and return one answer: nothing gets built, so use that only if the user wants just an answer. Each phase gets 2 to 5 fitting skills. At the end Codex and Claude both check everything until both agree, a short report goes in .duo/combined.md and all worker sessions close. With research: true and a goal, both search the web and save it in research.gemini/. By default both agents work at the same time on every job bigger than a small edit: give the other agent half of the pieces as parts with partner: true, and do your own meanwhile, in different files. Only if .duo/settings.json names one main agent, work alone unless the user asks for a team. Also use partner: true for one part if tests still fail after you tried three times. Then call team_status.',
  inputSchema: text({
    project: { type: 'string', description: 'Full path of the open project folder' },
    goal: { type: 'string', description: 'The whole job, or the question to debate' },
    parts: { type: 'array', items: text({ name: { type: 'string', description: 'Short, like menu-page' }, task: { type: 'string', description: 'Everything the worker must know; it cannot see this chat' }, after: { type: 'array', items: { type: 'string' }, description: 'Parts that must finish first' }, skills: { type: 'array', items: { type: 'string' }, description: '2 to 5 ids from find_skill that fit, best first' }, size: { type: 'string', enum: ['small', 'normal', 'top'], description: 'Model size. Leave out for the smallest that the mode allows; top only for hard work' } }, ['name', 'task']) },
    partner: { type: 'boolean', description: 'The other agent alone does the given parts: its share of a split job, or one part you are stuck on (say what fails and what you tried)' },
    plan: { type: 'boolean', description: 'The agents plan and split a big job themselves. Leave parts out' },
    research: { type: 'boolean', description: 'Web research on the goal by both agents. First read research.gemini/INDEX.md; it may be there already' },
    split: { type: 'boolean', description: 'With plan: true. Stop after the plan and return its phases, so you can open visible sessions for them' },
    check: { type: 'boolean', description: 'After a split job: Codex, then Claude, check everything changed since the plan. Finished only if both agree' },
    test: { type: 'string', description: 'Command that must pass, such as npm test' },
    compare: { type: 'boolean', description: 'Only if the user asks: one agent also does the whole job alone, to measure which uses fewer tokens. Costs extra' },
  }, ['project', 'goal']),
}, {
  name: 'team_status',
  description: 'Waits for the team job, then gives a short report. Call again while it says working. Tell the user the result, open problems and questions. Never settle a disagreement for the user.',
  inputSchema: text({ project: { type: 'string' }, action: { type: 'string', enum: ['wait', 'stop', 'continue', 'gemini'], description: 'continue: run the unfinished parts again. gemini: only when the user says the Gemini report is copied; saves the clipboard to the last research' } }, ['project']),
}, {
  name: 'dashboard',
  description: 'Opens the twinparley dashboard: Claude and Codex connection, 5-hour and weekly limits, token graphs, mode and main agent; or its setup page. Returns a local address; open it in the in-app browser beside the chat.',
  inputSchema: text({ project: { type: 'string', description: 'Full path of the project folder that is open' }, page: { type: 'string', enum: ['dashboard', 'setup'] } }, ['project']),
}]

function serve() {
  const open = new Map()
  let driver = 'claude'
  const send = o => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n')
  const lines = createInterface({ input: process.stdin })
  lines.on('close', () => process.exit(0))
  lines.on('line', async message => {
    let m
    try { m = JSON.parse(message) } catch { return }
    if (m.id === undefined) return
    if (m.method === 'initialize' && /codex/i.test(m.params?.clientInfo?.name ?? '')) driver = 'codex'
    if (m.method === 'initialize') return send({ id: m.id, result: { protocolVersion: m.params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'twinparley', version: '0.11.0' } } })
    if (m.method === 'ping') return send({ id: m.id, result: {} })
    if (m.method === 'tools/list') return send({ id: m.id, result: { tools: TOOLS } })
    if (m.method !== 'tools/call' || !TOOLS.some(t => t.name === m.params?.name)) return send({ id: m.id, error: { code: -32601, message: 'not found' } })
    const say = words => send({ id: m.id, result: { content: [{ type: 'text', text: words }] } })
    try {
      const args = m.params.arguments ?? {}
      if (m.params.name === 'find_skill') return say(args.wider === true ? await wider(String(args.task ?? '')) : answer(String(args.task ?? '')))
      if (m.params.name === 'open_skill') return say(await openSkill(String(args.id ?? ''), { userApproved: args.user_approved === true }))
      const given = args.project
      if (typeof given !== 'string' || !isAbsolute(given) || !statSync(given).isDirectory()) throw new Error('project must be the full path of an existing folder')
      const project = resolve(given)
      if (m.params.name === 'team_start') {
        const job = start(project, args, driver)
        return say(`Started (mode ${job.mode}, lead ${job.lead}). Call team_status with this project to wait for the result.`)
      }
      if (m.params.name === 'team_status') {
        if (args.action === 'continue') goOn(project)
        if (args.action === 'gemini') await addGemini(project)
        if (args.action === 'stop' && !stop(project)) return say('Nothing is running.')
        // Codex gives a tool one minute, so this answers earlier and is called again.
        for (const end = Date.now() + 50000; current(project)?.state === 'working' && Date.now() < end;) await new Promise(ok => setTimeout(ok, 500))
        return say(report(current(project)))
      }
      if (!open.has(project)) open.set(project, await dashboard(project))
      say(`${args.page === 'setup' ? `Setup: ${open.get(project).url}setup` : `Dashboard: ${open.get(project).url}`}\nOpen this address in the in-app browser. It works while this session is open.`)
    } catch (e) {
      send({ id: m.id, result: { isError: true, content: [{ type: 'text', text: e.message }] } })
    }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) serve()
