import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { addReport, gist, log, read } from '../panel/scripts/memory.mjs'

function project() {
  const cwd = mkdtempSync(join(tmpdir(), 'duo-memory-'))
  const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd, stdio: 'pipe' })
  git('init', '-q')
  return { cwd, git, put: (n, t) => writeFileSync(join(cwd, n), t) }
}
const at = new Date(2026, 11, 23, 14, 5)

test('memory: each change is written once, by whoever made it', () => {
  const { cwd, git, put } = project()
  put('old.txt', 'x')
  assert.equal(log(cwd, 'Claude', 'hi', at), null) // starting point
  assert.equal(log(cwd, 'Claude', 'just talking', at), null)
  put('a b.txt', '1')
  assert.equal(log(cwd, 'Codex', '**Added** the [file](C:/x). More text.', at), '- 2026-12-23 14:05 Codex: a b.txt. Added the file.')
  assert.equal(log(cwd, 'Claude', 'nothing new', at), null)
  git('add', '-A'); git('commit', '-qm', 'x')
  assert.equal(log(cwd, 'Claude', 'committed', at), null) // already noted
  put('c.txt', '1'); git('add', '-A'); git('commit', '-qm', 'y')
  assert.match(log(cwd, 'Claude', 'Made c.', at), /Claude: c\.txt\. Made c\./)
  assert.equal(read(cwd).match(/^- 2026/gm).length, 2)
  assert.ok(!git('status', '--porcelain').toString().includes('.duo'))
})

test('memory: decisions stay, old changes move out', () => {
  const { cwd, put } = project()
  log(cwd, 'Claude', '', at)
  const file = join(cwd, '.duo', 'combined.md')
  writeFileSync(file, readFileSync(file, 'utf8').replace('## Decisions\n', '## Decisions\n\n- Use rings.\n') + Array.from({ length: 45 }, (_, i) => `- change ${i}\n`).join(''))
  put('z.txt', '1')
  log(cwd, 'Codex', 'Done.', at)
  const text = readFileSync(file, 'utf8')
  assert.match(text, /- Use rings\./)
  assert.equal(text.split('## Changes')[1].match(/^- /gm).length, 40)
  assert.equal(readFileSync(join(cwd, '.duo', 'combined-old.md'), 'utf8').match(/^- /gm).length, 6)
})

test('memory: both agents finishing at once lose nothing', async () => {
  const { cwd, put } = project()
  log(cwd, 'Claude', '', at)
  const script = join(import.meta.dirname, '../panel/scripts/memory.mjs')
  const file = join(cwd, '.duo', 'combined.md')
  await Promise.all([0, 1, 2, 3, 4, 5].map(i => new Promise(ok => {
    put(`f${i}.txt`, 'x')
    const c = spawn(process.execPath, [script, 'log', i % 2 ? 'Codex' : 'Claude'])
    c.on('close', ok)
    c.stdin.end(JSON.stringify({ cwd, last_assistant_message: 'Done.' }))
  })))
  const text = readFileSync(file, 'utf8')
  for (let i = 0; i < 6; i++) assert.equal(text.split(`f${i}.txt`).length, 2, `f${i} noted once`)
})

test('memory: gist is one short plain sentence', () => {
  assert.equal(gist('# Title\n\n- **Fixed** `x.js`. Then more.'), 'Fixed x.js.')
  assert.equal(gist(null), '')
  assert.equal(gist('a'.repeat(500)).length, 160)
})

test('memory: Codex says when it works and when it stops, only where the shared folder exists', async () => {
  const { spawnSync } = await import('node:child_process')
  const { mkdtempSync, mkdirSync, readFileSync, existsSync } = await import('node:fs')
  const { join } = await import('node:path')
  const cwd = mkdtempSync(join((await import('node:os')).tmpdir(), 'duo-busy-'))
  const run = what => spawnSync(process.execPath, [join(import.meta.dirname, '../panel/scripts/memory.mjs'), what, 'Codex'], { cwd, input: JSON.stringify({ cwd }), encoding: 'utf8' })
  const pose = () => JSON.parse(readFileSync(join(cwd, '.duo/busy-codex.json'), 'utf8')).pose
  assert.equal(run('busy').status, 0)
  assert.equal(existsSync(join(cwd, '.duo')), false)
  mkdirSync(join(cwd, '.duo'))
  assert.deepEqual(JSON.parse(run('busy').stdout), {})
  assert.equal(pose(), 'works')
  run('log')
  assert.equal(pose(), null)
})

test('memory: reports keep their place, the newest ten stay, and nothing else is lost', () => {
  const dir = mkdtempSync(join(tmpdir(), 'duo-rep-'))
  for (let i = 1; i <= 12; i++) addReport(dir, `job ${i}\nsecond line`)
  let t = readFileSync(join(dir, '.duo/combined.md'), 'utf8')
  assert.equal(t.match(/^- .*job/gm).length, 10)
  assert.match(t, /## Decisions\s+## Reports\n\n- \S+ job 3 second line[\s\S]*job 12 second line\n\n## Changes\n/)
  assert.match(readFileSync(join(dir, '.duo/combined-old.md'), 'utf8'), /job 1 [\s\S]*job 2 /)
})
