import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fresh, talk } from '../panel/scripts/share.mjs'

const L = (type, content, more = {}) => JSON.stringify({ type, uuid: more.uuid ?? Math.random().toString(36), timestamp: 't', message: { content, ...(type === 'assistant' && { stop_reason: more.stop ?? 'end_turn' }) }, ...more })

test('share: only typed messages and final answers, without secrets or app notices', () => {
  const { title, messages } = talk([
    JSON.stringify({ type: 'custom-title', customTitle: 'Bakery' }), 'broken line',
    L('user', 'Make a page<system-reminder>hidden</system-reminder>'),
    L('assistant', [{ type: 'text', text: 'Let me look' }], { stop: 'tool_use' }),
    L('user', [{ type: 'tool_result', content: 'big output' }]),
    L('user', 'helper', { isSidechain: true }), L('user', 'summary', { isCompactSummary: true }), L('user', 'x', { isMeta: true }),
    L('user', '<command-name>/clear</command-name>'),
    JSON.stringify({ type: 'attachment', uuid: 'q', attachment: { type: 'queued_command', prompt: 'Also prices' } }),
    L('assistant', [{ type: 'text', text: `Done. key ${'sk-' + 'a'.repeat(30)}` }]),
    L('user', 'still being answered'),
  ].join('\n'))
  assert.equal(title, 'Bakery')
  assert.deepEqual(messages.map(m => m.text), ['Make a page', 'Also prices', 'Done. key [secret removed]'])
})

test('share: a chat nobody typed in is a helper; one typed message makes it the person\'s', () => {
  const by = turnOrigin => JSON.stringify({ type: 'user', uuid: turnOrigin, turnOrigin, message: { content: 'x' } })
  assert.equal(talk(by('host_synthetic')).helper, true)
  assert.equal(talk([by('scheduled'), by('human')].join('\n')).helper, false)
  assert.equal(talk(L('user', 'an older app')).helper, false)
})

test('share: adds only what is new, starts long chats short, and never repeats after a rewind', () => {
  const m = Array.from({ length: 60 }, (_, i) => ({ id: `m${i}`, role: i % 2 ? 'assistant' : 'user', text: 'x'.repeat(3000) }))
  assert.deepEqual(fresh(m.slice(0, 4), null), m.slice(0, 4))
  assert.deepEqual(fresh(m, 'm57').map(x => x.id), ['m58', 'm59'])
  assert.deepEqual(fresh(m, 'rewound'), [])
  const s = fresh(m, null)
  assert.equal(s[0].id, 'm0'); assert.equal(s[1].id, 'm0-gap'); assert.equal(s[2].role, 'user'); assert.equal(s.at(-1).id, 'm59')
  assert.ok(s.length < 25)
})
