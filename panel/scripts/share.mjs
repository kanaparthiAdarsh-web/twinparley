// Shows this Claude Code chat in Codex, under the same folder. It uses Codex's own import, which
// adds only new messages to the same chat and leaves a chat alone once the person continued it there.
// Only the person's messages and the final answers go in: a whole chat with its steps can be 20 times larger.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { findCodex } from './agents.mjs'
import { appServer } from './codex.mjs'

const ONE = 6000, START = 60000 // characters: the longest message, and how much of an old chat goes in at first
const SECRET = /\b(?:sk-[\w-]{16,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|AKIA[A-Z0-9]{16}|xox[abpr]-[\w-]{10,}|AIza[\w-]{30,}|eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]+)|-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g

export const clean = t => {
  const plain = t.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '').replace(SECRET, '[secret removed]').trim()
  return plain.length > ONE ? `${plain.slice(0, ONE)}\n[shortened]` : plain
}
const textOf = c => (typeof c === 'string' ? c : Array.isArray(c) ? c.filter(b => b.type === 'text').map(b => b.text).join('\n') : '')

// The person's messages and the last answer of each finished turn, oldest first. waiting: messages with no answer yet;
// doing: what the agent said on the way to it.
export function talk(jsonl) {
  const out = []
  let doing = ''
  let title, all = 0, typed = false, marked = false // all: characters of every message, as a full copy would hold
  for (const l of jsonl.split('\n')) {
    let m
    try { m = JSON.parse(l) } catch { continue }
    if (m.type === 'ai-title' || m.type === 'custom-title') title = m.customTitle ?? m.aiTitle ?? title
    if (m.isSidechain || m.isMeta || m.isCompactSummary || !m.uuid) continue
    // Newer apps say who began a turn. A chat nobody typed in was opened by an agent or a schedule.
    if (m.turnOrigin) { marked = true; typed ||= m.turnOrigin === 'human' }
    if (m.type === 'user' || m.type === 'assistant') all += textOf(m.message?.content).length
    const later = m.type === 'attachment' && m.attachment?.type === 'queued_command' && !m.attachment.isMeta && m.attachment.commandMode !== 'task-notification'
    if (m.type === 'user' || later) {
      const text = clean(later ? textOf(m.attachment.prompt) : textOf(m.message?.content))
      // Commands, their output and notices are written by the app, not typed as a message.
      if (text && !/^(<(command-|local-command|task-notification|bash-)|\[Request interrupted|Caveat:)/.test(text)) out.push({ id: m.uuid, role: 'user', text, at: m.timestamp }), doing = ''
    } else if (m.type === 'assistant' && m.message?.stop_reason === 'tool_use') {
      doing += clean(textOf(m.message.content)).replace(/$/, '\n')
    } else if (m.type === 'assistant' && m.message?.stop_reason === 'end_turn') {
      const text = clean(textOf(m.message.content))
      if (text) out.push({ id: m.uuid, role: 'assistant', text, at: m.timestamp })
    }
  }
  const waiting = []
  while (out.at(-1)?.role === 'user') waiting.unshift(out.pop()) // still being answered
  return { title, all, waiting, doing: doing.trim(), messages: out, helper: marked && !typed }
}

// What to add now. A long old chat starts with its first message and its newest part.
export function fresh(messages, lastId) {
  const at = messages.findIndex(m => m.id === lastId)
  if (at >= 0) return messages.slice(at + 1)
  if (lastId) return [] // the chat was rewound; adding here would repeat or mix messages
  let size = 0, from = messages.length
  while (from > 0 && (size += messages[from - 1].text.length) <= START) from--
  if (from === 0) return messages
  while (from < messages.length && messages[from].role !== 'user') from++
  const [first] = messages
  return [first, { id: `${first.id}-gap`, role: 'assistant', text: '(Older messages are left out to save tokens. See .duo/combined.md for decisions and changes.)', at: first.at }, ...messages.slice(Math.max(1, from))]
}

export function chatFile(sessionId, home = homedir()) {
  if (!/^[\w-]+$/.test(sessionId)) throw new Error('not a chat id')
  const projects = join(home, '.claude', 'projects')
  return readdirSync(projects).map(d => join(projects, d, `${sessionId}.jsonl`)).find(existsSync)
}

export async function share(sessionId, cwd, { home = homedir(), exe = findCodex(), codexHome = process.env.CODEX_HOME ?? join(home, '.codex') } = {}) {
  const source = chatFile(sessionId, home)
  if (!source) return 'no chat yet'
  const { title, all, messages, helper } = talk(readFileSync(source, 'utf8'))
  if (helper) return 'a helper chat, not copied' // it would stay in Codex after the helper is closed
  // Codex takes chats only from a Claude folder in the home folder. A private one keeps the short
  // copy out of Claude Code's own list of chats.
  const ours = join(home, '.twinparley', 'home'), folder = join(ours, '.claude', 'projects', 'chats'), copy = join(folder, `${sessionId}.jsonl`)
  let last = null
  try { last = JSON.parse(readFileSync(copy, 'utf8').trim().split('\n').at(-1)).uuid } catch {} // first time
  const add = fresh(messages, last)
  if (!add.length) return 'nothing new'
  let parent = last
  const lines = add.map(m => {
    const line = JSON.stringify({ parentUuid: parent, isSidechain: false, userType: 'external', cwd, sessionId, version: '2', type: m.role,
      message: m.role === 'user' ? { role: 'user', content: m.text } : { role: 'assistant', id: m.id, type: 'message', model: 'claude', content: [{ type: 'text', text: m.text }] },
      uuid: m.id, timestamp: m.at })
    parent = m.id
    return line + '\n'
  })
  mkdirSync(folder, { recursive: true })
  appendFileSync(copy, lines.join(''))
  // For the graph. About 4 characters make a token, so both numbers are estimates.
  const kept = readFileSync(copy, 'utf8').trim().split('\n').reduce((n, l) => n + textOf(JSON.parse(l).message.content).length, 0)
  writeFileSync(join(folder, `${sessionId}.size.json`), JSON.stringify({ cwd, at: Date.now(), full: Math.round(all / 4), short: Math.round(kept / 4) }))
  const server = await appServer(exe, { CODEX_HOME: codexHome, USERPROFILE: ours, HOME: ours })
  try {
    const finished = server.heard('externalAgentConfig/import/completed', 40000)
    finished.catch(() => {})
    const none = { plugins: [], skills: [], mcpServers: [], hooks: [], subagents: [], commands: [] }
    await server.call('externalAgentConfig/import', { source: 'twinparley', migrationItems: [{ itemType: 'SESSIONS', description: 'This Claude Code chat', cwd: null, details: { ...none, sessions: [{ path: copy, cwd, title: title ?? null }] } }] })
    const [r] = (await finished).itemTypeResults
    if (r?.failures?.length) throw new Error(r.failures[0].message ?? 'Codex could not add the chat')
    const thread = r?.successes?.[0]?.target
    if (thread && !last && title) await server.call('thread/name/set', { threadId: thread, name: `${title} (from Claude)` }).catch(() => {}) // only a nicer name
    return thread ? 'shared' : 'continued in Codex'
  } finally { server.close() }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(await share(process.argv[2] ?? '', process.cwd())) } catch (e) { console.error(e.message); process.exitCode = 1 }
}
