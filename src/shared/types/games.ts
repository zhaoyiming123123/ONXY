import type { Snapshot } from './common'

export interface SteamGameInfo {
  appId: string
  name: string
  installDir: string
  library: string
}

export interface GamesInfo {
  steamDetected: boolean
  steamPath: string | null
  steamGames: SteamGameInfo[]
  epicDetected: boolean
  epicPath: string | null
}

export type GamesSnapshot = Snapshot<GamesInfo>
