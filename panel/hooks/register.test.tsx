import { expect, mock, test } from 'claude-code/testing'

import { arrange, optimizerFacts, ponytailFacts, ring } from './register'

const BAND = {
  plugin: 'twinparley', component: 'AbovePrompt', requestId: 'twinparley',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 120, scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const
const limits = { fiveHour: { used: 21, resetsAt: 7200000 }, week: { used: 96, resetsAt: 0 } }

test('shows Codex limits, and unknown when Claude has none', async ($, on) => {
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
  on('state.get', (_, e) => ({ value: { value: e.key === 'codex' ? { state: 'signed-out', limits: { fiveHour: null, week: null } } : undefined, version: 1 } }))
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Button', key: 'connect' })).toBeTruthy()
  await ui.unmount()
})

test('choosing a main agent saves it in the shared folder', async ($, on) => {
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

test('shows the exact figures of other panels, and Open remembers the press', async ($, on) => {
  let list: string[] = []
  on('state.get', (_, e) => ({ value: { value: e.key === 'opened' ? list : BANDS[e.key], version: 1 } }))
  on('state.set', (_, e) => { if (e.key === 'opened') list = e.value as string[]; return { value: { isSet: true, version: 2 } } })
  for (const surface of ['terminal', 'desktop'] as const) {
    list = []
    const ui = await $.ui.mount({ ...BAND, surface })
    for (const text of [/^\$10\.92 cost/, /^15\.0M tokens/, /^16 passed tests/, /^79 \(B\) quality/]) expect(await ui.find({ type: 'Text', text })).toBeTruthy()
    await ui.press({ key: 'open-ponytail' })
    expect(list).toEqual(['ponytail'])
    await ui.unmount()
  }
})

test('hides only panels whose figures we show, and only while ours is there', () => {
  const rows = ['ponytail', 'mystery', 'twinparley'].map(plugin => ({ plugin }))
  const names = (r: { plugin: string }[]) => r.map(x => x.plugin)
  expect(names(arrange(rows, ['ponytail'], []))).toEqual(['twinparley', 'mystery'])
  expect(names(arrange(rows, ['ponytail'], ['ponytail']))).toEqual(['twinparley', 'ponytail', 'mystery'])
  expect(names(arrange(rows.slice(0, 2), ['ponytail'], []))).toEqual(['ponytail', 'mystery'])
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
