// Runs a task's hidden tests against a finished folder. Started by score() with file writes,
// child processes and other folders switched off, because it executes code an agent wrote.
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

const [taskDir, workDir] = process.argv.slice(2)
const results = []
try {
  const mod = await import(pathToFileURL(join(workDir, 'index.mjs')).href)
  const { default: tests } = await import(pathToFileURL(join(taskDir, 'check.mjs')).href)
  for (const [name, fn] of tests(mod)) {
    let timer
    try {
      await Promise.race([
        // Timer first: one test counts running timers from the moment it starts.
        new Promise((_, no) => { timer = setTimeout(() => no(new Error('too slow')), 3000) }),
        (async () => fn())(),
      ])
      results.push({ name, ok: true })
    } catch (e) {
      results.push({ name, ok: false, why: String(e?.message ?? e).split('\n')[0].slice(0, 200) })
    } finally { clearTimeout(timer) }
  }
} catch (e) {
  results.push({ name: 'loads', ok: false, why: String(e?.message ?? e).slice(0, 200) })
}
console.log('\nRESULT ' + JSON.stringify(results))
process.exit(0)
