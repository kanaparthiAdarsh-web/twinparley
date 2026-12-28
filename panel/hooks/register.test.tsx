import { expect, mock, test } from 'claude-code/testing'

import { arrange, optimizerFacts, ponytailFacts, ring } from './register'

const BAND = {
  plugin: 'twinparley', component: 'AbovePrompt', requestId: 'twinparley',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 120, scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const
const limits = { fiveHour: { used: 21, resetsAt: 7200000 }, week: { used: 96, resetsAt: 0 } }

test('shows Codex limits, and unknown when Claude has none', async ($, on) => {
  mock.clock(on)
  on('state.get', (_, e) => ({ value: { value: e.key === 'codex' ? { state: 'connected', limits } : undefined, version: 1 } }))
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect((await ui.find({ type: 'Text', text: /^21%$/ }))?.text).toBe('21%')
    expect((await ui.find({ type: 'Text', text: /^\?$/ }))?.text).toBe('?')
    expect(await ui.find({ type: 'Button', key: 'connect' })).toBeFalsy()
    await ui.unmount()
  }
})

test('offers Connect when Codex is signed out', async ($, on) => {
  mock.clock(on)
  on('state.get', (_, e) => ({ value: { value: e.key === 'codex' ? { state: 'signed-out', limits: { fiveHour: null, week: null } } : undefined, version: 1 } }))
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'connect' })).toBeTruthy()
  await ui.unmount()
})

test('choosing a main agent saves it in the shared folder', async ($, on) => {
  mock.clock(on)
  const writes: string[] = []
  on('fs.write', (_, e) => { writes.push(JSON.stringify(e)); return { value: undefined } })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'main-codex' })
  expect(writes.length).toBe(1)
  expect(writes[0]).toContain('settings.json')
  expect(writes[0]).toContain('codex')
  await ui.unmount()
})

const BANDS: Record<string, unknown> = {
  band: { level: 'full', cost: 10.916, tokens: { input: 1e6, output: 1e6, cacheRead: 13e6, cacheWrite: 0 }, turns: 12, tests: { state: 'pass', passed: 16 } },
  session: { quality: { score: 79, grade: 'B' }, contextPercent: 36, cacheLifetime: '1h', savings: null },
}

test('other plugins show as exact figures, or hidden until they have an alert', async ($, on) => {
  mock.clock(on)
  let views: Record<string, string> = {}, tests: unknown = { state: 'pass', passed: 16 }
  on('state.get', (_, e) => ({ value: { version: 1, value: e.key === 'views' ? views : e.key === 'isCustomizing' ? true : (e.key as string) === 'band' ? { ...(BANDS.band as object), tests } : BANDS[e.key] } }))
  on('state.set', (_, e) => { if (e.key === 'views') views = e.value as Record<string, string>; return { value: { isSet: true, version: 2 } } })
  on('store.set', () => ({ value: undefined }) as any)
  const see = async (text: RegExp) => {
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    const found = Boolean(await ui.find({ type: 'Text', text }))
    await ui.unmount()
    return found
  }
  for (const text of [/^cost \$10\.92/, /^tokens 15\.0M/, /^tests 16 passed/, /^quality 79 \(B\)/]) expect(await see(text)).toBe(true)
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'view-ponytail-hidden' })
  await ui.unmount()
  expect(views).toEqual({ ponytail: 'hidden' })
  expect(await see(/^cost/)).toBe(false)
  tests = { state: 'fail', failed: 2 }
  expect(await see(/^tests are failing/)).toBe(true)
  expect(await see(/^tests 2 failed/)).toBe(true)
})

test('panels: figures replace the ones we can read, others stay whole, and choices win', () => {
  const rows = ['ponytail', 'mystery', 'twinparley'].map(plugin => ({ plugin }))
  const names = (views: any, r = rows) => arrange(r, ['ponytail'], views).map(x => x.plugin)
  expect(names({})).toEqual(['twinparley', 'mystery'])
  expect(names({ ponytail: 'full' })).toEqual(['twinparley', 'ponytail', 'mystery'])
  expect(names({ mystery: 'hidden' })).toEqual(['twinparley'])
  expect(names({ mystery: 'hidden' }, rows.slice(0, 2))).toEqual(['ponytail', 'mystery'])
})

test('a ring draws nothing for unknown and never more than full', () => {
  expect(ring(null)).not.toContain('dasharray')
  expect(ring(130)).toContain('dasharray="100 100"')
})

test('fields another plugin drops or changes are left out', () => {
  expect(ponytailFacts({ cost: 'a lot', tests: null })).toBe(null)
  expect(optimizerFacts(BANDS.session)?.facts).toEqual([['quality', '79 (B)'], ['context', '36%'], ['cache', '1h']])
  expect(optimizerFacts(undefined)).toBe(null)
})

test('says who carries on when a limit is used up, and stops when both are', async ($, on) => {
  mock.clock(on)
  const full = { fiveHour: { used: 100, resetsAt: 7200000 }, week: null }
  let both = false
  on('state.get', (_, e) => ({ value: { version: 1, value:
    e.key === 'codex' ? { state: 'connected', limits: both ? full : { fiveHour: null, week: null } }
    : e.key === 'claude' ? { limits: full, context: 10, cost: null, now: 1 } : undefined } }))
  let ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /used up/ }))?.text).toBe('Claude has used up its limit. Codex can carry on. Claude resets in 2h 0m.')
  await ui.unmount()
  both = true
  ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /used up/ }))?.text).toContain('Both limits are used up, so work stops.')
  await ui.unmount()
})

for (const [percent, times] of [[49, 0], [50, 1]] as const) {
  test(`at ${percent}% full, a finished turn compresses ${times} times and always updates the memory`, async ($, on) => {
    const clock = mock.clock(on), ran: string[] = [], logged: string[] = []
    mock.store(on)
    on('session.usage', () => ({ value: { startedAt: 0, context: { window: 100, percent }, rateLimits: [] } }))
    on('command.run', (_, e) => { ran.push(e.command); return { text: '' } })
    on('process.run', (_, e) => { logged.push(JSON.stringify(e)); return { value: { exitCode: 0, stdout: '{}', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } } })
    on('turn.complete', () => ({ text: '' }) as any)
    on('ui.toast', () => ({ value: undefined }))
    await $.turn.complete({ answer: 'Done.', durationMs: 1, isAborted: false, turnId: 't', reason: 'answer' } as any)
    await clock.advance(4000)
    await clock.settle()
    expect(ran.filter(c => c === 'compact').length).toBe(times)
    expect(logged.filter(l => l.includes('memory.mjs') && l.includes('Done.')).length).toBe(1)
  })
}

test('the picture follows real work: thinking, then typing while a tool runs, then rest', async ($, on) => {
  const clock = mock.clock(on)
  mock.store(on)
  on('process.run', () => ({ value: { exitCode: 0, stdout: '{}', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { window: 100, percent: 1 }, rateLimits: [] } }))
  on('prompt.submit', (_, e) => ({ text: e.text }) as any)
  on('turn.complete', () => ({ text: '' }) as any)
  const alt = async (isWorking: boolean) => {
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop', props: { ...BAND.props, isWorking } })
    const found = await ui.find({ type: 'Svg', props: { width: 96 } } as any)
    await ui.unmount()
    return (found?.props as any)?.alt
  }
  let during: string | undefined
  on('tool.call', async () => { during = await alt(true); return { result: {} } as any })
  expect(await alt(false)).toBe('Claude and Codex are ready')
  await $.prompt.submit({ text: 'hi' } as any)
  expect(await alt(true)).toBe('Claude is thinking')
  await $.tool.call({ tool: 'Bash', command: 'ls' } as any)
  expect(during).toBe('Claude is working on files')
  await clock.advance(2000)
  await clock.settle()
  expect(await alt(true)).toBe('Claude is thinking')
})

test('a team job shows its parts and can be stopped', async ($, on) => {
  mock.clock(on)
  const job = { id: 'j1', state: 'working', at: 0, note: '', parts: [{ name: 'menu', state: 'done', agent: 'codex' }, { name: 'prices', state: 'working', agent: 'claude', now: 'claude' }] }
  on('state.get', (_, e) => ({ value: { version: 1, value: (e.key as string) === 'team' ? job : undefined } }))
  let wrote = ''
  on('fs.write', (_, e) => { wrote = (e as any).path; return { value: undefined } as any })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /menu/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /prices/ })).toBeTruthy()
  await ui.press({ key: 'stop-team' })
  await ui.unmount()
  expect(wrote.replaceAll('\\', '/')).toContain('.duo/jobs/j1/stop')
})

test('graphs open on a press, show more as more, and close again', async ($, on) => {
  mock.clock(on)
  const days = [{ day: '2026-12-22', claude: 0, codex: 0 }, { day: '2026-12-23', claude: 1000, codex: 3000 }]
  let kept: unknown = null, answer = { days, jobs: 1, compares: [{ alone: 2000, claude: 1000, codex: 3000 }], chat: null } as any
  on('state.get', (_, e) => ({ value: { version: 1, value: (e.key as string) === 'stats' ? kept : undefined } }))
  on('state.set', (_, e) => { if ((e.key as string) === 'stats') kept = e.value; return { value: { isSet: true, version: 2 } } })
  on('process.run', () => ({ value: { exitCode: 0, stdout: JSON.stringify(answer), stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }))
  const press = async () => { const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }); await ui.press({ key: 'graphs' }); await ui.unmount() }
  const has = async (text: RegExp) => { const ui = await $.ui.mount({ ...BAND, surface: 'desktop' }); const f = await ui.find({ type: 'Text', text }); await ui.unmount(); return Boolean(f) }
  await press()
  expect(await has(/100% more/)).toBe(true)
  await press()
  expect(kept).toBe(null)
  answer = { days, jobs: 0, compares: [], chat: null }
  await press()
  expect(await has(/No team jobs yet/)).toBe(true)
  expect(await has(/not measured yet/)).toBe(true)
})

test('Antigravity shows only two logos and four limits; every other app keeps the whole panel', async ($, on) => {
  mock.clock(on)
  let path = 'C:\\Users\\me\\AppData\\Roaming\\Antigravity IDE\\CachedData\\1', state = 'connected'
  let rows: string[] = []
  on('env.get', () => ({ value: path }))
  // The limits tile is off, since this view has no button to turn it on again.
  on('state.get', (_, e) => ({ value: { version: 1, value:
    e.key === 'codex' ? { state, limits }
    : e.key === 'claude' ? { limits, context: 10, cost: null, now: 1 }
    : e.key === 'tiles' ? { limits: false, animation: true, 'auto-compress': true, 'chat in Codex': true }
    : BANDS[e.key] } }))
  on('ui.render', { component: 'AbovePromptList' }, (_, e, next) => {
    rows = e.props.rows.map(r => r.plugin)
    return next(e)
  })
  const see = async (surface: 'vscode' | 'desktop') => {
    const ui = await $.ui.mount({ ...BAND, surface } as any)
    const count = async (what: any) => (await ui.findAll(what)).length
    const seen = {
      logos: (await ui.findAll({ type: 'Svg' })).filter(s => ['Claude', 'Codex'].includes((s.props as any).alt)).length,
      limits: await count({ type: 'Text', text: /^(21|96)%$/ }),
      buttons: await count({ type: 'Button' }),
      others: await count({ type: 'Text', text: /^(Ponytail|Token Optimizer)$/ }),
    }
    await ui.unmount()
    const list = await $.ui.mount({ ...BAND, component: 'AbovePromptList', surface, props: { ...BAND.props, rows: ['ponytail', 'mystery', 'twinparley'].map(plugin => ({ plugin })) } } as any)
    await list.unmount()
    return seen
  }
  expect(await see('vscode')).toEqual({ logos: 2, limits: 4, buttons: 0, others: 0 })
  expect(rows).toEqual(['twinparley'])
  state = 'signed-out'
  expect((await see('vscode')).buttons).toBe(1)
  state = 'connected'
  for (const [surface, where] of [['desktop', path], ['vscode', 'C:\\Users\\antigravity\\AppData\\Roaming\\Code\\CachedData\\1']] as const) {
    path = where
    const seen = await see(surface)
    expect(seen.logos).toBe(0)
    expect(seen.buttons).toBeGreaterThan(5)
    expect(seen.others).toBe(2)
    expect(rows).toEqual(['twinparley', 'mystery'])
  }
})
