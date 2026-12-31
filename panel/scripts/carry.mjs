// When a normal chat stops because its agent used up its limit, the other agent finishes the last request.
// "carry.mjs claude <chat id>" runs when a Claude turn ends with an error; "carry.mjs codex" looks for a Codex chat
// in this project that just stopped. It prints one line for the person, or nothing.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { findCodex, isLimit } from './agents.mjs'
import { appServer, codexStatus } from './codex.mjs'
import { current, settings, start } from './hub.mjs'
import { chatFile, clean, talk } from './share.mjs'
import { whoCanWork } from './who.mjs'

const NAME = { claude: 'Claude', codex: 'Codex' }, NONE = { fiveHour: null, week: null }
const FRESH = 30 * 60000 // an older stop is not picked up; the person has moved on

// The request that a used-up limit cut off, or null if the chat did not end that way.
export function cutOff(jsonl, now = Date.now()) {
  let last
  for (const l of jsonl.split('\n')) {
    let m
    try { m = JSON.parse(l) } catch { continue }
    if (!m.isSidechain && !m.isMeta && m.uuid && (m.type === 'user' || m.type === 'assistant')) last = m
  }
  const said = last?.message?.content?.[0]?.text ?? ''
  if (!last?.isApiErrorMessage || !isLimit(said) || now - Date.parse(last.timestamp) > FRESH) return null
  const { messages, waiting, doing, helper } = talk(jsonl)
  return helper || !waiting.length ? null : { id: last.uuid, messages, waiting, doing }
}

export async function cutOffCodex(server, cwd, now = Date.now()) {
  const { data } = await server.call('thread/list', { cwd, limit: 10, sortKey: 'updated_at' })
  for (const t of data) {
    if (/\(twinparley\)$/.test(t.name ?? '') || t.parentThreadId || now - t.updatedAt * 1000 > FRESH) continue // a team worker has its own takeover
    const turns = (await server.call('thread/turns/list', { threadId: t.id, limit: 4, itemsView: 'full' })).data
    const e = turns[0]?.error
    if (turns[0]?.status !== 'failed' || !(e?.codexErrorInfo === 'usageLimitExceeded' || isLimit(e?.message ?? ''))) continue
    if (now - (turns[0].completedAt ?? t.updatedAt) * 1000 > FRESH) continue
    const said = turn => turn.items.flatMap(i => i.type === 'userMessage' ? [{ role: 'user', text: clean(i.content.filter(c => c.type === 'text').map(c => c.text).join('\n')) }]
      : i.type === 'agentMessage' ? [{ role: 'assistant', text: clean(i.text) }] : []).filter(m => m.text)
    const now4 = said(turns[0]), waiting = now4.filter(m => m.role === 'user')
    if (waiting.length) return { id: turns[0].id, messages: turns.slice(1).reverse().flatMap(said), waiting, doing: now4.filter(m => m.role === 'assistant').map(m => m.text).join('\n') }
  }
  return null
}

export function taskFor(from, { messages, waiting, doing }) {
  const before = messages.slice(-6).map(m => `${m.role === 'user' ? 'Person' : NAME[from]}: ${m.text.slice(0, 1500)}`).join('\n\n')
  return [`${NAME[from]} was working on this request in a chat and ran out of its limit. Finish the request. Files it changed are already in the folder: check them first and do not start again.`,
    `The request:\n${waiting.map(m => m.text).join('\n\n')}`, doing && `What ${NAME[from]} said while working:\n${doing.slice(-3000)}`, before && `Earlier in the chat:\n${before}`,
    'If finishing needs something only the person may do or approve, such as publishing, paying, installing, sending or deleting, do the rest and name that as the problem.'].filter(Boolean).join('\n\n')
}

export async function carry(project, from, found, use = { start, codex: codexStatus }) {
  if (!found || settings(project).mode === 'off') return ''
  const shared = join(project, '.duo'), to = from === 'claude' ? 'codex' : 'claude'
  if (current(project)?.state === 'working') return '' // a running team job has its own takeover
  mkdirSync(join(shared, 'carried'), { recursive: true })
  // Each stopped request is taken once, also when several windows notice it.
  try { writeFileSync(join(shared, 'carried', found.id.replace(/[^\w-]/g, '')), '', { flag: 'wx' }) } catch { return '' }
  let seen = null
  try { seen = JSON.parse(readFileSync(join(shared, 'claude.json'), 'utf8')) } catch {}
  const codex = await use.codex()
  const { can, back } = whoCanWork(seen?.limits ?? NONE, codex.limits, Date.now())
  if ((to === 'codex' && codex.state !== 'connected') || !can.includes(to)) return `${NAME[from]} is out of limit and ${NAME[to]} cannot work now either.${back ? ` First back: ${back.name}, ${new Date(back.at).toLocaleString()}.` : ''}`
  use.start(project, { goal: `Finish what ${NAME[from]} started: ${found.waiting.at(-1).text.replace(/\s+/g, ' ').slice(0, 200)}`, partner: true, carry: true, parts: [{ name: 'carry-on', task: taskFor(from, found) }] }, from)
  return `${NAME[from]} is out of limit. ${NAME[to]} is finishing your last request. The result goes in .duo/combined.md.`
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , from, id] = process.argv, project = process.cwd()
  let server
  try {
    let found = null
    if (from === 'claude') {
      // The last line can reach the file a moment after the turn ends.
      for (let i = 0; i < 6 && !found; i++) { if (i) await new Promise(ok => setTimeout(ok, 700)); const file = chatFile(id); found = file && cutOff(readFileSync(file, 'utf8')) }
    } else {
      server = await appServer(findCodex())
      found = await cutOffCodex(server, project)
    }
    const words = await carry(project, from, found)
    if (words) console.log(words)
  } catch (e) { console.error(e.message); process.exitCode = 1 } finally { server?.close() }
}
