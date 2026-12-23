// The small animated picture, and the rule for which scene to show. Used by both dashboards.
import { CLAUDE, CODEX } from '../hooks/logos.mjs'

const STALE = 30 * 60000 // an app that was closed in the middle of work never says it stopped

/** @typedef {{ pose?: string, at?: number } | null} Busy */
/** @typedef {'rest' | 'claude-thinks' | 'claude-types' | 'codex-works' | 'together' | 'conflict'} Scene */

/** Workers of the hub count as their agent working. @typedef {{ state?: string, at?: number, talking?: boolean, parts?: { now?: string | null }[] } | null} Team
 * @param {Busy} claude @param {Busy} codex @param {Team} team @returns {[Busy, Busy]} */
export function withTeam(claude, codex, team) {
  const has = (/** @type {string} */ a) => team?.state === 'working' && (team.talking || team.parts?.some(p => p.now === a))
  return [has('claude') ? { pose: 'types', at: team?.at } : claude, has('codex') ? { pose: 'works', at: team?.at } : codex]
}

/** @param {Busy} claude @param {Busy} codex @param {{ at?: number } | null} debate @param {number} now @returns {Scene} */
export function scene(claude, codex, debate, now) {
  const fresh = (/** @type {{ at?: number } | null} */ x) => typeof x?.at === 'number' && now - x.at < STALE
  const c = fresh(claude) && (claude?.pose === 'thinks' || claude?.pose === 'types') ? claude.pose : null
  const x = fresh(codex) && codex?.pose === 'works'
  if (fresh(debate)) return 'conflict'
  if (c && x) return 'together'
  if (c) return c === 'types' ? 'claude-types' : 'claude-thinks'
  return x ? 'codex-works' : 'rest'
}

export const SAYS = {
  rest: 'Claude and Codex are ready',
  'claude-thinks': 'Claude is thinking',
  'claude-types': 'Claude is working on files',
  'codex-works': 'Codex is working',
  together: 'Claude and Codex are working at the same time',
  conflict: 'Claude and Codex disagree',
}

// Loops are SMIL, not CSS, because both apps show the picture as an image, where only SMIL is sure to run.
const loop = (/** @type {string} */ type, /** @type {string} */ values, /** @type {number} */ dur, begin = 0) =>
  `<animateTransform attributeName="transform" type="${type}" values="${values}" dur="${dur}s" begin="${begin}s" repeatCount="indefinite"/>`
const blink = (/** @type {string} */ values, /** @type {number} */ dur, begin = 0) =>
  `<animate attributeName="opacity" values="${values}" dur="${dur}s" begin="${begin}s" repeatCount="indefinite"/>`

/** @param {Scene} name */
export function duo(name, width = 96) {
  const claudeOn = !name.startsWith('codex'), codexOn = !name.startsWith('claude')
  const logo = (/** @type {number} */ x, /** @type {string} */ shape, /** @type {boolean} */ on, move = '', turn = '') =>
    `<g transform="translate(${x} 14)" opacity="${on ? 1 : 0.4}"><g>${move}<g>${turn}<svg width="26" height="26" viewBox="0 0 24 24">${shape}</svg></g></g></g>`
  const dots = (/** @type {number} */ x, /** @type {string} */ color) =>
    [0, 1, 2].map(i => `<circle cx="${x + i * 6}" cy="6" r="2" fill="${color}">${blink('.2;1;.2', 1.2, i * 0.2)}</circle>`).join('')
  const keys = (/** @type {number} */ x) => `<rect x="${x}" y="41" width="30" height="6" rx="2" fill="#888" fill-opacity=".35"/>` +
    [0, 1, 2, 3].map(i => `<rect x="${x + 3 + i * 6.5}" y="42.5" width="4.5" height="3" rx="1" fill="#888">${blink('.3;1;.3', 0.4, i * 0.1)}</rect>`).join('')
  const bob = loop('translate', '0 0;0 2;0 0', 0.4)
  let left = '', right = '', turn = '', extra = ''
  if (name === 'claude-thinks') { turn = loop('rotate', '0 13 13;360 13 13', 8); extra = dots(17, '#D97757') }
  if (name === 'claude-types') { left = bob; extra = keys(8) }
  if (name === 'codex-works') { right = bob; extra = dots(67, '#7A9DFF') + keys(58) }
  if (name === 'together') {
    left = loop('translate', '0 0;3 0;0 0', 1.6); right = loop('translate', '0 0;-3 0;0 0', 1.6)
    extra = `<path d="M40 27H56" stroke="#888" stroke-opacity=".4" stroke-width="2" stroke-linecap="round"/><circle cy="27" r="2.5" fill="#3d9e67"><animate attributeName="cx" values="40;56;40" dur="1.6s" repeatCount="indefinite"/></circle>` + keys(8) + keys(58)
  }
  if (name === 'conflict') {
    left = loop('translate', '0 0;-3 0;9 0;0 0', 1.2); right = loop('translate', '0 0;3 0;-9 0;0 0', 1.2)
    extra = `<path d="M48 14l2.5 7 6.5-3-3 6.500 7 2.500-7 2.500 3 6.500-6.500-3-2.500 7-2.500-7-6.500 3 3-6.500-7-2.500 7-2.500-3-6.500 6.500 3z" fill="#e0a03c">${blink('0;0;1;0', 1.2)}</path>`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width / 2}" viewBox="0 0 96 48">${logo(10, CLAUDE, claudeOn, left, turn)}${logo(60, CODEX, codexOn, right)}${extra}</svg>`
}
