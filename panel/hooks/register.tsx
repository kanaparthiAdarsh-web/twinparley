import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderChildren } from 'claude-code'

import type { Choices, Claude, Codex, Limit, Limits, Tiles } from '../types'

const SETTINGS = '.duo/settings.json' // the folder both agents share
const NONE: Limits = { fiveHour: null, week: null }
const CHOICES: Choices = { mode: 'full', main: 'both' }
const TILES: Tiles = { limits: true, session: true, picture: true }
const MODES = ['off', 'light', 'full', 'ultra'] as const
const MAINS = ['claude', 'codex', 'both'] as const
const NAMES = { claude: 'Claude', codex: 'Codex', both: 'Both' }
const STATES = {
  checking: 'checking…',
  connected: 'connected',
  'signed-out': 'signed out',
  missing: 'not installed',
  'signing-in': 'finish signing in, in your browser',
}

const codex = atom({ plugin: 'twinparley', key: 'codex' } as const, { state: 'checking', limits: NONE } as Codex)
const claude = atom({ plugin: 'twinparley', key: 'claude' } as const, { limits: NONE, context: null, cost: null, now: 0 } as Claude)
const choices = atom({ plugin: 'twinparley', key: 'choices' } as const, CHOICES)
const tiles = atom({ plugin: 'twinparley', key: 'tiles' } as const, TILES)
const isCustomizing = atom({ plugin: 'twinparley', key: 'isCustomizing' } as const, false)
const isHidden = atom({ plugin: 'twinparley', key: 'isHidden' } as const, false)

async function refreshClaude($: EngineInterface) {
  const [usage, now] = [await $.session.usage(), await $.clock.now()]
  const pick = (kind: string): Limit | null => {
    const w = usage.rateLimits.find(r => r.kind === kind)
    return w ? { used: w.percentUsed, resetsAt: w.resetsAt ? Date.parse(w.resetsAt) : 0 } : null
  }
  await update($, claude, () => ({
    limits: { fiveHour: pick('five_hour'), week: pick('seven_day') },
    context: usage.context.percent ?? null,
    cost: usage.cost?.usd ?? null,
    now,
  }))
}

async function refreshCodex($: EngineInterface) {
  let next: Codex = { state: 'missing', limits: NONE }
  try {
    const { stdout } = await $.process.run(['node', `${$.plugin.root}/scripts/codex.mjs`], { timeoutMs: 60000 })
    next = JSON.parse(stdout)
  } catch {
    // Node or Codex could not run, which is what "not installed" says.
  }
  await update($, codex, () => next)
}

async function connect($: EngineInterface) {
  await update($, codex, c => ({ ...c, state: 'signing-in' as const }))
  try {
    await $.process.run(['node', `${$.plugin.root}/scripts/codex.mjs`, 'login'], { timeoutMs: 330000 })
  } catch {
    // Closed or timed out: the check below shows the true state.
  }
  await refreshCodex($)
}

async function choose($: EngineInterface, change: Partial<Choices>) {
  const next = { ...(await read($, choices)), ...change }
  await $.fs.write(SETTINGS, JSON.stringify(next, null, 2) + '\n')
  await update($, choices, () => next)
}

async function toggleTile($: EngineInterface, name: keyof Tiles) {
  const now = await read($, tiles)
  const next = { ...now, [name]: !now[name] }
  await $.store.set('tiles', next)
  await update($, tiles, () => next)
}

export function left(ms: number) {
  if (ms <= 0) return 'resetting'
  const m = Math.ceil(ms / 60000)
  if (m < 60) return `resets in ${m}m`
  if (m < 1440) return `resets in ${Math.floor(m / 60)}h ${m % 60}m`
  return `resets in ${Math.floor(m / 1440)}d ${Math.floor((m % 1440) / 60)}h`
}

// Compares the limit each agent is closest to, since that is the one that stops it.
export function moreRoom(a: Limits, b: Limits) {
  if (!a.fiveHour || !a.week || !b.fiveHour || !b.week) return null
  const c = Math.max(a.fiveHour.used, a.week.used), x = Math.max(b.fiveHour.used, b.week.used)
  if (Math.abs(c - x) < 5) return 'Claude and Codex have about the same room left.'
  return `${c < x ? 'Claude' : 'Codex'} has more room left right now.`
}

// Two heads arguing. They only move while Claude is working.
const picture = (isWorking: boolean) => {
  const face = (x: number, fill: string, eye: number) =>
    `<rect x="${x}" y="24" width="34" height="28" rx="8" fill="${fill}"/><rect x="${x + eye}" y="33" width="4" height="7" fill="#1a1a1a"/><rect x="${x + eye + 10}" y="33" width="4" height="7" fill="#1a1a1a"/>`
  const bubble = (x: number, fill: string, dots: number) =>
    `<rect x="${x}" y="4" width="26" height="14" rx="5" fill="${fill}"/>` +
    [0, 1, 2].map(i => `<circle cx="${dots + i * 6}" cy="11" r="1.6" fill="#fff"/>`).join('')
  const move = isWorking
    ? `<style>.a{animation:p 1.2s ease-in-out infinite}.b{animation:q 1.2s ease-in-out infinite}.s{animation:o 2.4s steps(1) infinite}.t{animation:o 2.4s steps(1) -1.2s infinite}@keyframes p{50%{transform:translateX(5px)}}@keyframes q{50%{transform:translateX(-5px)}}@keyframes o{50%{opacity:0}}@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>`
    : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" width="112" height="56" viewBox="0 0 112 56">${move}<g class="a">${face(8, '#d97757', 14)}</g><g class="b">${face(70, '#3f9e8f', 6)}</g><g class="s">${bubble(18, '#a8553a', 25)}</g><g class="t">${bubble(68, '#2c7367', 75)}</g></svg>`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    await $.command.register({ name: 'twinparley', description: 'Show or hide the Claude and Codex panel' })
    const kept = (await $.store.get('tiles')) as Partial<Tiles> | undefined
    if (kept) await update($, tiles, () => ({ ...TILES, ...kept }))
    try {
      const saved = JSON.parse(await $.fs.read(SETTINGS))
      await update($, choices, () => ({
        mode: MODES.find(m => m === saved.mode) ?? CHOICES.mode,
        main: MAINS.find(m => m === saved.main) ?? CHOICES.main,
      }))
    } catch {
      // Nothing chosen in this project yet.
    }
    void refreshClaude($)
    void refreshCodex($)
    $.clock.every(60000, () => refreshClaude($))
    $.clock.every(180000, async () => {
      if ((await read($, codex)).state !== 'signing-in') await refreshCodex($)
    })
    return started
  })

  on('turn.complete', async ($, e, next) => {
    void refreshClaude($)
    return next(e)
  })

  on('command.run', { command: 'twinparley' }, async $ => {
    const hide = !(await read($, isHidden))
    await update($, isHidden, () => hide)
    return { text: hide ? 'Panel hidden. Type /twinparley to show it again.' : 'Panel shown.' }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey || (await read($, isHidden))) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)
    const [cx, cl, picked, show, custom] = [
      await read($, codex), await read($, claude), await read($, choices), await read($, tiles), await read($, isCustomizing),
    ]
    const isTerminal = e.surface === 'terminal'

    const meter = (name: string, l: Limit | null) => (
      <Box flexDirection="column" flexGrow={1} minWidth={18}>
        <Text>{name} <Text bold color={!l ? 'inactive' : l.used >= 95 ? 'error' : l.used >= 80 ? 'warning' : 'text'}>{l ? `${Math.round(l.used)}% used` : 'unknown'}</Text></Text>
        <Box width="100%" height={isTerminal ? 1 : 0.3} backgroundColor={isTerminal ? 'userMessageBackground' : 'promptBorder'}>
          {l && l.used >= 1 && <Box width={`${Math.min(100, Math.round(l.used))}%`} height={isTerminal ? 1 : 0.3} backgroundColor={l.used >= 95 ? 'error' : l.used >= 80 ? 'warning' : 'success'} />}
        </Box>
        <Text dimColor size="caption">{l && l.resetsAt ? left(l.resetsAt - cl.now) : ' '}</Text>
      </Box>
    )
    const agent = (name: string, isOn: boolean, state: string, limits: Limits, button?: RenderChildren) => (
      <Box flexDirection="column" flexGrow={1} minWidth={38} gap="xs">
        <Box gap="sm" alignItems="center">
          <Text color={isOn ? 'success' : 'inactive'}>●</Text>
          <Text bold>{name}</Text>
          <Text dimColor>{state}</Text>
          {button}
        </Box>
        {show.limits && <Box gap="md">{meter('5 hours', limits.fiveHour)}{meter('Week', limits.week)}</Box>}
      </Box>
    )
    const pick = (key: string, label: string, isOn: boolean, onPress: () => Promise<unknown>) => (
      <Button key={key} label={isOn ? `✓ ${label}` : label} variant={isOn ? 'primary' : 'secondary'} onPress={onPress} />
    )
    const canConnect = cx.state === 'signed-out'
    const room = moreRoom(cl.limits, cx.limits)

    return (
      <Box flexDirection="column" gap="sm" width="100%">
        <Box justifyContent="space-between" flexWrap="wrap" gap="sm">
          <Box gap="xs" alignItems="center">
            <Text dimColor>Mode</Text>
            {MODES.map(m => pick(`mode-${m}`, m, picked.mode === m, () => choose($, { mode: m })))}
          </Box>
          <Box gap="xs" alignItems="center">
            <Text dimColor>Main agent</Text>
            {MAINS.map(m => pick(`main-${m}`, NAMES[m], picked.main === m, () => choose($, { main: m })))}
          </Box>
        </Box>
        <Box gap="md" flexWrap="wrap" alignItems="center">
          {show.picture && e.surface !== 'terminal' && (() => {
            const { Svg } = $.ui.resolve(e)
            return <Svg source={picture(e.props.isWorking)} alt="Claude and Codex talking to each other" width={112} height={56} isInteractive={e.props.isWorking} />
          })()}
          {agent('Claude', true, 'connected', cl.limits)}
          {agent('Codex', cx.state === 'connected', STATES[cx.state], cx.limits, canConnect
            ? <Button key="connect" label="Connect" variant="primary" onPress={() => { void connect($) }} />
            : cx.state === 'missing'
              ? <Button key="recheck" label="Check again" onPress={() => refreshCodex($)} />
              : null)}
        </Box>
        <Box justifyContent="space-between" flexWrap="wrap" gap="sm" alignItems="center">
          <Text dimColor size="caption">
            {show.session ? `This chat: ${cl.context === null ? 'unknown' : `${Math.round(cl.context)}%`} context${cl.cost === null ? '' : `, $${cl.cost.toFixed(2)}`}. ` : ''}
            {room ? `${room} ` : ''}Preview: mode and main agent are saved, but nothing acts on them yet.
          </Text>
          <Box gap="xs">
            {custom && (Object.keys(TILES) as (keyof Tiles)[]).map(t => pick(`tile-${t}`, t, show[t], () => toggleTile($, t)))}
            <Button key="customize" label={custom ? 'Done' : 'Customize'} onPress={() => update($, isCustomizing, v => !v)} />
          </Box>
        </Box>
      </Box>
    )
  })
}
