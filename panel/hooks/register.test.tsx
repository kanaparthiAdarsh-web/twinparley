import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'twinparley', component: 'AbovePrompt', requestId: 'twinparley',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 120, scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const
const limits = { fiveHour: { used: 21, resetsAt: 7200000 }, week: { used: 96, resetsAt: 0 } }

test('shows Codex limits, and unknown when Claude has none', async ($, on) => {
  on('state.get', (_, e) => ({ value: { value: e.key === 'codex' ? { state: 'connected', limits } : undefined, version: 1 } }))
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect((await ui.find({ type: 'Text', text: /^21% used/ }))?.text).toBe('21% used')
    expect((await ui.find({ type: 'Text', text: /^unknown/ }))?.text).toBe('unknown')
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
