export async function runAll(jobs, { limit = 4, retries = 0, timeoutMs, signal } = {}) {
  if (!Number.isInteger(limit) || limit < 1) throw new RangeError('limit')
  if (!Number.isInteger(retries) || retries < 0) throw new RangeError('retries')
  const out = jobs.map(() => ({ status: 'aborted', attempts: 0 })), running = new Set()
  let next = 0, stop
  const stopped = new Promise(r => { stop = r })
  const onAbort = () => { for (const c of running) c.abort(signal.reason); stop() }
  if (signal?.aborted) return out
  signal?.addEventListener('abort', onAbort, { once: true })
  const attempt = async (job, n) => {
    const c = new AbortController()
    let timer
    running.add(c)
    try {
      const late = timeoutMs === undefined ? [] : [new Promise((_, no) => { timer = setTimeout(() => { const e = new DOMException('Timed out', 'TimeoutError'); no(e); c.abort(e) }, timeoutMs) })]
      return await Promise.race([(async () => job({ signal: c.signal, attempt: n }))(), ...late])
    } finally { clearTimeout(timer); running.delete(c) }
  }
  const worker = async () => {
    while (next < jobs.length && !signal?.aborted) {
      const i = next++
      for (let n = 1; n <= retries + 1 && !signal?.aborted; n++) {
        out[i] = { status: 'aborted', attempts: n }
        try { const value = await attempt(jobs[i], n); if (!signal?.aborted) out[i] = { status: 'ok', value, attempts: n }; break } catch (error) { if (!signal?.aborted) out[i] = { status: 'failed', error, attempts: n } }
      }
    }
  }
  try { await Promise.race([Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker)), stopped]) } finally { signal?.removeEventListener('abort', onAbort) }
  return [...out]
}
