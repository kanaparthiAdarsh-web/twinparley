// Checks research without a model: opens each source and looks for the words the agent says it read there.
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

const inside = ip => /^(0|10|127)\.|^169\.254\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|^(22[4-9]|2[3-5]\d)\.|^::1?$|^f[cde]|^::ffff:/i.test(ip)
// A page could point at this computer or the home network, so only public web addresses are opened.
async function open(url) {
  const u = new URL(url), host = u.hostname.replace(/^\[|\]$/g, '')
  if (!/^https?:$/.test(u.protocol) || u.port || u.username || (!host.includes('.') && !isIP(host))) throw new Error('not a public address')
  // shortcut: the name is looked up again by fetch, so a hostile DNS server could switch it in between; pin the address if results ever go beyond a yes or no
  if ((await lookup(host, { all: true })).some(a => inside(a.address))) throw new Error('not a public address')
  return u
}
export async function page(url) {
  const signal = AbortSignal.timeout(12000)
  for (let i = 0; i < 5; i++) {
    const r = await fetch(await open(url), { redirect: 'manual', signal, headers: { accept: 'text/html,text/plain', 'user-agent': 'Mozilla/5.0 (compatible; source-check)' } })
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = new URL(r.headers.get('location'), url).href; continue }
    if (!r.ok) throw new Error(`answered ${r.status}`)
    if (!/text\/|json|xml/.test(r.headers.get('content-type') ?? '')) throw new Error('not a text page')
    let text = ''
    const read = new TextDecoder()
    for await (const part of r.body) if ((text += read.decode(part, { stream: true })).length > 4e6) break
    return text
  }
  throw new Error('too many redirects')
}

const NAMED = { amp: '&', quot: '"', apos: "'", nbsp: ' ', rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: '-', mdash: '-', hellip: '...' }
const signs = t => t.replace(/&#(x?)([\da-f]+);/gi, (_, x, n) => { try { return String.fromCodePoint(parseInt(n, x ? 16 : 10)) } catch { return ' ' } }).replace(/&([a-z]+);/gi, (all, n) => NAMED[n.toLowerCase()] ?? all)
// Letters and digits only, so quotes, dashes and layout make no difference. A currency or percent sign counts.
const bare = t => signs(t).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}\p{Sc}%]+/gu, '')
const seen = html => bare(html.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' '))
// Also text that a page keeps in its scripts and shows later.
const holds = (html, quote) => { const q = bare(quote); return q.length >= 12 && (seen(html).includes(q) || bare(html.replace(/\\u([\da-f]{4})/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))).includes(q)) }

const each = async (list, many, work) => { const left = [...list]; await Promise.all(Array.from({ length: many }, async () => { while (left.length) await work(left.shift()) })) }

// Gives every point proof: 'checked' (the words are on the page), 'not found' or 'not opened'.
export async function prove(sections, get = page) {
  const points = sections.flatMap(s => s.points), pages = new Map()
  await each(new Set(points.map(p => p.url).filter(Boolean)), 8, async url => { try { pages.set(url, await get(url)) } catch { pages.set(url, null) } })
  for (const p of points) p.proof = !p.url ? 'no source' : pages.get(p.url) === null ? 'not opened' : holds(pages.get(p.url), p.quote ?? '') ? 'checked' : 'not found'
  const count = {}
  for (const p of points) count[p.proof] = (count[p.proof] ?? 0) + 1
  return count
}

// A copied report has no exact words to look for, so only its links are tried.
export async function links(text, get = page) {
  const all = [...new Set([...text.matchAll(/https?:\/\/[^\s<>()\[\]"']+/g)].map(m => m[0].replace(/[.,;:]+$/, '')))].slice(0, 60)
  let opened = 0
  await each(all, 8, async url => { try { await get(url); opened++ } catch {} })
  return { all: all.length, opened }
}
