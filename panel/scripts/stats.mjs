// The numbers behind the graphs. Only what was really measured or recorded; anything else is left out.
import { readdirSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const json = path => { try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return null } }
const list = dir => { try { return readdirSync(dir) } catch { return [] } }
const num = v => (Number.isFinite(v) && v > 0 ? v : 0)
const day = ms => { const d = new Date(ms), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` }
const DAYS = 14

export function stats(project, { now = Date.now(), home = homedir() } = {}) {
  const jobs = list(join(project, '.duo', 'jobs')).map(d => json(join(project, '.duo', 'jobs', d, 'job.json'))).filter(j => Number.isFinite(j?.started) && j.tokens)
  const today = new Date(now)
  const days = Array.from({ length: DAYS }, (_, i) => ({ day: day(new Date(today.getFullYear(), today.getMonth(), today.getDate() - DAYS + 1 + i, 12)), claude: 0, codex: 0 }))
  for (const j of jobs) {
    const d = days.find(d => d.day === day(j.started))
    if (d) for (const a of ['claude', 'codex']) d[a] += num(j.tokens[a]) + (j.alone?.agent === a ? num(j.alone.tokens) : 0)
  }
  // Counted only when both sides finished the same job, so a cheap failure never looks like a saving.
  const compares = jobs.filter(j => j.alone?.state === 'done' && j.state === 'done').sort((a, b) => b.started - a.started).map(j => ({
    goal: String(j.goal).slice(0, 90), day: day(j.started), alone: num(j.alone.tokens), agent: j.alone.agent, claude: num(j.tokens.claude), codex: num(j.tokens.codex), tests: Boolean(j.test),
  }))
  const chats = join(home, '.twinparley', 'home', '.claude', 'projects', 'chats')
  const chat = list(chats).filter(f => f.endsWith('.size.json')).map(f => json(join(chats, f)))
    .filter(c => c?.cwd?.toLowerCase() === project.toLowerCase() && num(c.full) && num(c.short)).sort((a, b) => b.at - a.at)[0]
  return { days, jobs: jobs.length, compares, chat: chat ? { full: chat.full, short: chat.short } : null }
}

/** @param {{ alone: number, claude: number, codex: number }[]} compares How much more (+) or less (-) the team used, in percent; null if never measured. */
export function change(compares) {
  const alone = compares.reduce((n, c) => n + c.alone, 0), team = compares.reduce((n, c) => n + c.claude + c.codex, 0)
  return alone ? Math.round((team / alone - 1) * 100) : null
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(JSON.stringify(stats(process.cwd())))
