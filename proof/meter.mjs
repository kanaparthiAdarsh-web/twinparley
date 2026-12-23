// Counts tokens and stops a job before it goes over a limit.
export const LIMITS = { calls: 14, tokens: 400_000, ms: 12 * 60_000 }

export function meter(sessions, limits = LIMITS, log = () => {}) {
  const start = Date.now()
  const total = { calls: 0, input: 0, cached: 0, output: 0, by: {} }
  // Cached input is cheap but not free, so it is recorded separately and left out of the limit.
  const fresh = () => total.input - total.cached + total.output
  const agents = Object.fromEntries(Object.entries(sessions).map(([name, ask]) => [name, async (prompt, schema) => {
    const left = limits.ms - (Date.now() - start)
    if (total.calls >= limits.calls) throw new Error('call limit reached')
    if (fresh() >= limits.tokens) throw new Error('token limit reached')
    if (left <= 0) throw new Error('time limit reached')
    total.calls++
    const t = Date.now()
    const { data, usage, raw } = await ask(prompt, schema, left)
    const by = (total.by[name] ??= { calls: 0, input: 0, cached: 0, output: 0 })
    by.calls++
    for (const k of ['input', 'cached', 'output']) { total[k] += usage[k]; by[k] += usage[k] }
    log({ agent: name, ms: Date.now() - t, usage, prompt, data, raw })
    return data
  }]))
  return { agents, total, fresh, elapsed: () => Date.now() - start }
}
