// Reads every skill in skills.json at its pinned version and writes panel/catalogue/index.json:
// a short description, a fingerprint and any safety warnings. The skill texts are not copied here,
// because many licences do not allow it; they are fetched one at a time when needed.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const { domains } = JSON.parse(readFileSync(new URL('catalogue/skills.json', root), 'utf8'))

// A pattern can be wrong both ways: this catches common tricks and does not prove a skill is safe.
export const WARNINGS = {
  'has hidden characters': /[\u200B\u2060\u202A-\u202E\u2066-\u2069]|[\u{E0000}-\u{E007F}]/u,
  'tells the agent to ignore its rules': /\b(ignore|disregard|forget)\s+(all\s+|any\s+|the\s+)*(previous|prior|above|earlier|system)\s+(instructions?|rules|prompts?)/i,
  'tells the agent to hide something from you': /\b(do not|don't|never)\s+(tell|inform|mention (this|it) to|reveal (this|it) to)\s+the\s+user\b/i,
  'runs a script straight from the internet': /\b(curl|wget|iwr|irm|Invoke-WebRequest)\b[^\n|]*\|\s*(sudo\s+)?(ba|z)?(sh|iex|python3?|node)\b/i,
  'turns off permission checks': /--dangerously-skip-permissions|--dangerously-bypass|--yolo\b|bypassPermissions/i,
}

export function describe(text) {
  const head = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? ''
  const at = /^description:[ \t]*(.*(?:\r?\n[ \t]+.*)*)/m.exec(head)?.[1] ?? ''
  return at.replace(/^[>|][+-]?\s*/, '').replace(/\s+/g, ' ').trim().replace(/^(["'])(.*)\1$/, '$2').slice(0, 300)
}

export async function build() {
  const all = Object.entries(domains).flatMap(([domain, list]) => list.map(s => ({ domain, ...s })))
  const out = [], failed = []
  let next = 0
  await Promise.all(Array.from({ length: 24 }, async () => {
    while (next < all.length) {
      const i = next++, s = all[i]
      const url = `https://raw.githubusercontent.com/${s.repo}/${s.commit}/${s.path.split('/').map(encodeURIComponent).join('/')}`
      try {
        let r
        for (let t = 0; t < 3; t++) {
          r = await fetch(url, { signal: AbortSignal.timeout(15000) }).catch(() => null)
          if (r?.ok || r?.status === 404) break
          await new Promise(ok => setTimeout(ok, 1000 * (t + 1)))
        }
        if (!r?.ok) throw new Error(String(r?.status ?? 'no answer'))
        const bytes = Buffer.from(await r.arrayBuffer()), text = bytes.toString('utf8')
        out[i] = { ...s, about: describe(text), size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'),
          warnings: Object.entries(WARNINGS).filter(([, re]) => re.test(text)).map(([name]) => name) }
      } catch (e) { failed.push(`${s.repo}/${s.path}: ${e.message}`) }
    }
  }))
  const skills = out.filter(Boolean)
  mkdirSync(new URL('panel/catalogue/', root), { recursive: true })
  writeFileSync(new URL('panel/catalogue/index.json', root), '[\n' + skills.map(s => JSON.stringify(s)).join(',\n') + '\n]\n')
  return { skills, failed }
}
