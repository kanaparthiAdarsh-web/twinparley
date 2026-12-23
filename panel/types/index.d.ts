export type Limit = { used: number; resetsAt: number } // resetsAt is in milliseconds
export type Limits = { fiveHour: Limit | null; week: Limit | null } // null means unknown
export type Codex = { state: 'checking' | 'connected' | 'signed-out' | 'missing' | 'signing-in'; limits: Limits }
export type Claude = { limits: Limits; context: number | null; cost: number | null; now: number }
export type Choices = { mode: 'off' | 'light' | 'full' | 'ultra'; main: 'claude' | 'codex' | 'both' }
export type Tiles = { limits: boolean; session: boolean; picture: boolean }

declare module 'claude-code' {
  interface PluginState {
    twinparley: {
      codex: Codex
      claude: Claude
      choices: Choices
      tiles: Tiles
      isCustomizing: boolean
      isHidden: boolean
    }
  }
}
