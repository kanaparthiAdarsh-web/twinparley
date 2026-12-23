import assert from 'node:assert/strict'
import { getEventListeners } from 'node:events'
const wait = (ms, v) => new Promise(r => setTimeout(r, ms, v))
export default ({ runAll: r }) => [
  ['results in order', async () => assert.deepEqual(await r([() => wait(30, 'a'), () => 'b', async () => 'c']), ['a', 'b', 'c'].map(value => ({ status: 'ok', value, attempts: 1 })))],
  ['no jobs', async () => assert.deepEqual(await r([]), [])],
  ['limit is kept and used', async () => { let n = 0, max = 0; await r(Array.from({ length: 9 }, () => async () => { max = Math.max(max, ++n); await wait(10); n-- }), { limit: 3 }); assert.equal(max, 3) }],
  ['throwing at once is a failure', async () => { const e = new Error('x'); const [a, b] = await r([() => { throw e }, () => 1]); assert.deepEqual(a, { status: 'failed', error: e, attempts: 1 }); assert.equal(b.value, 1) }],
  ['odd errors', async () => { const [a] = await r([() => Promise.reject(undefined)]); assert.equal(a.status, 'failed'); assert.equal(a.attempts, 1) }],
  ['retries then works', async () => { const seen = []; const [a] = await r([({ attempt }) => { seen.push(attempt); if (attempt < 3) throw new Error('no'); return 'yes' }], { retries: 5 }); assert.deepEqual(a, { status: 'ok', value: 'yes', attempts: 3 }); assert.deepEqual(seen, [1, 2, 3]) }],
  ['last error is kept', async () => { const [a] = await r([({ attempt }) => { throw new Error('e' + attempt) }], { retries: 2 }); assert.equal(a.error.message, 'e3'); assert.equal(a.attempts, 3) }],
  ['keeps its place while retrying', async () => { const order = []; await r([({ attempt }) => { order.push('a' + attempt); if (attempt === 1) throw 1 }, () => { order.push('b1') }], { limit: 1, retries: 1 }); assert.deepEqual(order, ['a1', 'a2', 'b1']) }],
  ['timeout', async () => { let s; const [a] = await r([x => { s = x.signal; return wait(500) }], { timeoutMs: 20 }); assert.equal(a.status, 'failed'); assert.equal(a.error.name, 'TimeoutError'); assert.equal(s.aborted, true) }],
  ['fresh signal after timeout', async () => { const [a] = await r([({ attempt, signal }) => attempt === 1 ? wait(200) : signal.aborted ? 'old' : 'new'], { timeoutMs: 20, retries: 1 }); assert.equal(a.value, 'new'); assert.equal(a.attempts, 2) }],
  ['abort stops everything', async () => {
    const c = new AbortController(); let started = 0, inner; const e = new Error('f')
    const jobs = [() => 'done', () => { throw e }, x => { started++; inner = x.signal; return wait(2000) }, () => { started++ }]
    setTimeout(() => c.abort(), 30); const t = Date.now(); const out = await r(jobs, { limit: 1, signal: c.signal })
    assert.ok(Date.now() - t < 500, 'waited for a job that ignores its signal'); assert.equal(inner.aborted, true); assert.equal(started, 1)
    assert.deepEqual(out, [{ status: 'ok', value: 'done', attempts: 1 }, { status: 'failed', error: e, attempts: 1 }, { status: 'aborted', attempts: 1 }, { status: 'aborted', attempts: 0 }])
  }],
  ['no retry after abort', async () => { const c = new AbortController(); let n = 0; const [a] = await r([({ signal }) => { n++; return new Promise((_, no) => signal.addEventListener('abort', () => no(new Error('stop')))) }], { retries: 3, signal: c.signal, ...(setTimeout(() => c.abort(), 20), {}) }); await wait(20); assert.equal(n, 1); assert.deepEqual(a, { status: 'aborted', attempts: 1 }) }],
  ['a job that aborts the outer signal itself', async () => { const c = new AbortController(); let n = 0; const out = await r([() => { c.abort(); return 1 }, () => { n++ }], { limit: 1, signal: c.signal }); assert.equal(n, 0); assert.equal(out[1].status, 'aborted'); assert.equal(out[1].attempts, 0) }],
  ['already aborted', async () => { let n = 0; assert.deepEqual(await r([() => { n++ }], { signal: AbortSignal.abort() }), [{ status: 'aborted', attempts: 0 }]); assert.equal(n, 0) }],
  ['bad options', async () => { for (const o of [{ limit: 0 }, { limit: 1.5 }, { limit: NaN }, { retries: -1 }, { retries: 0.5 }]) await assert.rejects(async () => r([], o), RangeError) }],
  ['no listeners or timers left', async () => { const c = new AbortController(); const before = process.getActiveResourcesInfo().filter(x => x === 'Timeout').length; await r([() => 1, () => { throw 1 }, () => 2], { signal: c.signal, timeoutMs: 60000, retries: 1 }); assert.equal(getEventListeners(c.signal, 'abort').length, 0); assert.ok(process.getActiveResourcesInfo().filter(x => x === 'Timeout').length <= before, 'timer left running') }],
  ['many jobs', async () => assert.equal((await r(Array.from({ length: 20000 }, (_, i) => () => i), { limit: 50 })).at(-1).value, 19999)],
]
