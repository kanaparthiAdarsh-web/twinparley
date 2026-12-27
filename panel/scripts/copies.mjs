// Gives each worker its own copy of the project and joins finished work back. Uses Git, but never
// touches the person's commits, branches or staged files; joined work arrives as ordinary unsaved changes.
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const FIXED = ['-c', 'core.hooksPath=.no-hooks', '-c', 'core.longpaths=true', '-c', 'core.quotePath=false', '-c', 'core.safecrlf=false',
  '-c', 'user.name=twinparley', '-c', 'user.email=twinparley@localhost', '-c', 'commit.gpgsign=false']
function raw(cwd, args, index, ok = [0]) {
  const r = spawnSync('git', [...FIXED, ...args], { cwd, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 28, env: { ...process.env, ...(index && { GIT_INDEX_FILE: index }) } })
  if (r.error || !ok.includes(r.status)) throw new Error(`Git: ${(r.error?.message ?? r.stderr).trim().slice(0, 300)}`)
  return r
}
const git = (...a) => raw(...a).stdout.trim()

export function openCopies(project) {
  let top
  try { top = resolve(git(project, ['rev-parse', '--show-toplevel'])) } catch {
    throw new Error('This folder does not use Git, so workers cannot get their own safe copies. Ask the user before running "git init".')
  }
  const inside = git(project, ['rev-parse', '--show-prefix'])
  const work = join(project, '.duo', 'work'), index = join(project, '.duo', 'work.index')
  mkdirSync(work, { recursive: true })
  const ignore = join(project, '.duo', '.gitignore') // without it, copies would hold copies of copies
  if (!existsSync(ignore)) writeFileSync(ignore, '*\n')

  // The project as it is now, with unsaved and new files, as a loose commit nobody else sees.
  function snapshot() {
    const own = resolve(top, git(top, ['rev-parse', '--git-path', 'index']))
    rmSync(index, { force: true })
    if (existsSync(own)) copyFileSync(own, index) // so unchanged files need not be read again
    git(top, ['add', '-A'], index)
    const tree = git(top, ['write-tree'], index)
    const head = git(top, ['rev-parse', '-q', '--verify', 'HEAD'], undefined, [0, 1])
    return git(top, ['commit-tree', tree, ...(head ? ['-p', head] : []), '-m', 'twinparley copy'])
  }

  return {
    now: snapshot,
    between(a, b) { return { files: git(top, ['diff', '--name-only', '--no-renames', a, b]).split('\n').filter(Boolean), diff: git(top, ['diff', '--no-ext-diff', a, b]) } },
    // A copy sits inside .duo so tools still find the project's installed packages above it.
    open(name) {
      const base = snapshot(), path = join(work, name)
      git(top, ['worktree', 'add', '-q', '--detach', path, base])
      return { path, base, cwd: join(path, inside) }
    },
    // What the worker made. Taken before tests run, so files made by tests are not included.
    take(copy) {
      git(copy.path, ['add', '-A'])
      const tree = git(copy.path, ['write-tree'])
      if (tree === git(copy.path, ['rev-parse', `${copy.base}^{tree}`])) return null
      const made = git(copy.path, ['commit-tree', tree, '-p', copy.base, '-m', 'twinparley work'])
      return { made, files: git(copy.path, ['diff', '--name-only', '--no-renames', copy.base, made]).split('\n'), diff: git(copy.path, ['diff', '--no-ext-diff', copy.base, made]) }
    },
    // Puts the copy back to the worker's result after a test run.
    reset(copy, made) { git(copy.path, ['reset', '-q', '--hard', made]); git(copy.path, ['clean', '-fdq']) },
    // Three-way join with whatever the project holds by now. Nothing is written if the same lines differ.
    join(copy, made) {
      const ours = snapshot()
      const m = raw(top, ['merge-tree', '--write-tree', '--name-only', '--no-messages', `--merge-base=${copy.base}`, ours, made], undefined, [0, 1])
      const [tree, ...clash] = m.stdout.trim().split('\n')
      if (m.status) return { clash: clash.filter(Boolean) }
      // Changes only the joined files, and refuses if one was edited in this very moment.
      git(top, ['read-tree', '-m', '-u', ours, tree], index)
      return { clash: null }
    },
    close(copy) {
      try { git(top, ['worktree', 'remove', '--force', '--force', copy.path]) } catch {
        rmSync(copy.path, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
        git(top, ['worktree', 'prune'])
      }
    },
    // Left by a hub that was cut off. Everything in this folder was made here.
    clear() {
      rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
      rmSync(index, { force: true })
      git(top, ['worktree', 'prune'])
    },
  }
}
