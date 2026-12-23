export type Limit = { used: number; resetsAt: number } // resetsAt is in milliseconds
export type Limits = { fiveHour: Limit | null; week: Limit | null } // null means unknown
export type Codex = { state: 'checking' | 'connected' | 'signed-out' | 'missing' | 'signing-in'; limits: Limits }
export type Claude = { limits: Limits; context: number | null; cost: number | null; now: number }
export type Choices = { mode: 'off' | 'light' | 'full' | 'ultra'; main: 'claude' | 'codex' | 'both' }
export type Tiles = { limits: boolean; animation: boolean; 'auto-compress': boolean; 'chat in Codex': boolean }
export type View = 'figures' | 'full' | 'hidden'
// Written by the hub while the agents disagree, and removed when it is settled.
export type Debate = { at: number; topic: string; claude: string; codex: string }
// The hub's current or last job, as it writes it in .duo/team.json.
export type Team = { id: string; state: string; at: number; talking?: boolean; note: string; parts: { name: string; state: string; agent?: 'claude' | 'codex'; now?: string | null }[] }
// Real token records, made by scripts/stats.mjs.
export type Stats = { days: { day: string; claude: number; codex: number }[]; jobs: number; compares: { alone: number; claude: number; codex: number }[]; chat: { full: number; short: number } | null }
export type Preview = 'claude-thinks' | 'claude-types' | 'codex-works' | 'together' | 'conflict'
// What another plugin's own panel reports, in its own numbers.
export type Other = { plugin: string; name: string; facts: [string, string][]; alert?: string; daily?: number[] }

declare module 'claude-code' {
  interface PluginState {
    twinparley: {
      codex: Codex
      claude: Claude
      choices: Choices
      tiles: Tiles
      isCustomizing: boolean
      isHidden: boolean
      pose: 'thinks' | 'types' | null
      codexBusy: { pose?: string; at?: number } | null
      debate: Debate | null
      preview: Preview | null
      team: Team | null
      stats: Stats | null // null while the graph is closed
      views: Record<string, View> // how each other plugin is shown
    }
  }
}
