Write `index.mjs` exporting `async runAll(jobs, { limit = 4, retries = 0, timeoutMs, signal } = {})`.

`jobs` is an array of functions. Each is called as `job({ signal, attempt })`, with `attempt` starting at 1, and may return a value or a promise, or throw. At most `limit` jobs run at the same time, and they start in order.

It resolves, and never rejects because of a job, to one result per job in the same order:
- `{ status: 'ok', value, attempts }`
- `{ status: 'failed', error, attempts }`, with the last error
- `{ status: 'aborted', attempts }`

Rules:
- A failed job is tried again up to `retries` more times, and keeps its place while it does.
- If an attempt takes longer than `timeoutMs`, it fails with an error whose `name` is `'TimeoutError'`, and the `signal` given to that attempt is aborted. It may then be tried again. Each attempt gets its own signal.
- When the outer `signal` aborts, no new job or attempt starts, the signals of running attempts are aborted, and `runAll` resolves without waiting for jobs that ignore their signal. Jobs that had not finished are `aborted`, with the number of attempts started. Finished jobs keep their result.
- If the outer signal is already aborted, no job is called.
- Throw (reject with) `RangeError` if `limit` is not a whole number of at least 1, or `retries` is not a whole number of at least 0.
- Leave no timers running and no listeners on the outer signal afterwards.

Use no packages.
