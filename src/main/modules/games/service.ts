import { run } from '../../core/exec'
import { getScriptPath } from '../../core/scripts'
import type { SnapshotIssue } from '@shared/types/common'
import type { GamesInfo, GamesSnapshot, SteamGameInfo } from '@shared/types/games'

const CACHE_TTL_MS = 5 * 60_000

let cache: GamesSnapshot | null = null
let cacheAt = 0
let inFlight: Promise<GamesSnapshot> | null = null

function emptyGamesInfo(): GamesInfo {
  return {
    steamDetected: false,
    steamPath: null,
    steamGames: [],
    epicDetected: false,
    epicPath: null
  }
}

function failedSnapshot(issues: SnapshotIssue[], durationMs: number): GamesSnapshot {
  return {
    fetchedAt: new Date().toISOString(),
    data: emptyGamesInfo(),
    issues,
    durationMs
  }
}

async function loadGamesSnapshot(): Promise<GamesSnapshot> {
  const started = Date.now()
  const script = getScriptPath('games.ps1')

  const result = await run(
    'powershell.exe',
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script],
    { timeoutMs: 20000, encoding: 'utf8' }
  )

  const durationMs = Date.now() - started
  if (result.code !== 0 || !result.stdout.trim()) {
    return failedSnapshot(
      [
        {
          source: 'games.ps1',
          code: 'probe-failed',
          message: result.stderr.trim() || `PowerShell exited with code ${result.code}`
        }
      ],
      durationMs
    )
  }

  try {
    const raw = JSON.parse(result.stdout) as {
      error?: string
      steam?: {
        detected?: boolean
        path?: string | null
        games?: SteamGameInfo[]
      }
      epic?: {
        detected?: boolean
        path?: string | null
      }
    }

    if (raw.error) {
      return failedSnapshot(
        [{ source: 'games.ps1', code: 'probe-failed', message: raw.error }],
        durationMs
      )
    }

    const games = Array.isArray(raw.steam?.games)
      ? raw.steam.games
          .filter(
            (game): game is SteamGameInfo =>
              Boolean(game) &&
              typeof game.appId === 'string' &&
              typeof game.name === 'string' &&
              !/redistributable/i.test(game.name)
          )
          .map((game) => ({
            appId: game.appId,
            name: game.name,
            installDir: typeof game.installDir === 'string' ? game.installDir : '',
            library: typeof game.library === 'string' ? game.library : ''
          }))
      : []

    return {
      fetchedAt: new Date().toISOString(),
      data: {
        steamDetected: Boolean(raw.steam?.detected),
        steamPath: typeof raw.steam?.path === 'string' ? raw.steam.path : null,
        steamGames: games,
        epicDetected: Boolean(raw.epic?.detected),
        epicPath: typeof raw.epic?.path === 'string' ? raw.epic.path : null
      },
      issues: [],
      durationMs
    }
  } catch (error) {
    return failedSnapshot(
      [
        {
          source: 'games.ps1',
          code: 'parse-error',
          message: error instanceof Error ? error.message : String(error)
        }
      ],
      durationMs
    )
  }
}

async function getGamesSnapshot(force = false): Promise<GamesSnapshot> {
  const now = Date.now()
  if (!force && cache && now - cacheAt < CACHE_TTL_MS) {
    return cache
  }
  if (inFlight) {
    return inFlight
  }

  inFlight = loadGamesSnapshot()
  try {
    const snapshot = await inFlight
    cache = snapshot
    cacheAt = Date.now()
    return snapshot
  } finally {
    inFlight = null
  }
}

export const gamesService = {
  get: (force = false) => getGamesSnapshot(force)
}
