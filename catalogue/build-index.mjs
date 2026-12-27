// Reads every skill in skills.json at its pinned version and writes panel/catalogue/index.json:
// a short description, a fingerprint and any safety warnings. The skill texts are not copied here,
// because many licences do not allow it; they are fetched one at a time when needed.
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { WARNINGS, describe, warningsIn } from '../panel/scripts/skills.mjs'

const root = new URL('../', import.meta.url)
const { domains } = JSON.parse(readFileSync(new URL('catalogue/skills.json', root), 'utf8'))

export { WARNINGS }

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
          warnings: warningsIn(text) }
      } catch (e) { failed.push(`${s.repo}/${s.path}: ${e.message}`) }
    }
  }))
  const skills = out.filter(Boolean)
  mkdirSync(new URL('panel/catalogue/', root), { recursive: true })
  writeFileSync(new URL('panel/catalogue/index.json', root), '[\n' + skills.map(s => JSON.stringify(s)).join(',\n') + '\n]\n')
  return { skills, failed }
}
