import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const electronExe = resolve('node_modules/electron/dist/electron.exe')
if (existsSync(electronExe)) {
  console.log('[setup] Electron binary already present')
  process.exit(0)
}

const installScript = resolve('node_modules/electron/install.js')
if (!existsSync(installScript)) {
  console.error('[setup] electron package is missing; run npm install first')
  process.exit(1)
}

process.env.ELECTRON_MIRROR ??= 'https://npmmirror.com/mirrors/electron/'
process.env.ELECTRON_CACHE ??= resolve('.electron-cache')

console.log('[setup] Downloading Electron binary...')
const result = spawnSync(process.execPath, [installScript], {
  stdio: 'inherit',
  env: process.env
})

process.exit(result.status ?? 1)
