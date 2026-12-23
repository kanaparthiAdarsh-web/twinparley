export type Limit = { used: number; resetsAt: number } // resetsAt is in milliseconds
export type Limits = { fiveHour: Limit | null; week: Limit | null } // null means unknown
export type Codex = { state: 'checking' | 'connected' | 'signed-out' | 'missing' | 'signing-in'; limits: Limits }
export type Claude = { limits: Limits; context: number | null; cost: number | null; now: number }
export type Choices = { mode: 'off' | 'light' | 'full' | 'ultra'; main: 'claude' | 'codex' | 'both' }
export type Tiles = { limits: boolean; logos: boolean; plugins: boolean; 'auto-compress': boolean }
// What another plugin's own panel reports, in its own numbers.
export type Other = { plugin: string; name: string; facts: [string, string][]; daily?: number[] }

declare module 'claude-code' {
  interface PluginState {
    twinparley: {
      codex: Codex
      claude: Claude
      choices: Choices
      tiles: Tiles
      isCustomizing: boolean
      isHidden: boolean
      opened: string[] // other plugins' panels shown in full
    }
  }
}
