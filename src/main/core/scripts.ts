import { app } from 'electron'
import path from 'node:path'

/**
 * 运行时 PowerShell 脚本路径。
 * 打包后由 electron-builder 的 extraResources 复制到 resources/scripts，
 * 不能放在 asar 内（PowerShell 无法直接读取）。
 */
export function getScriptPath(name: string): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'scripts', name)
  }
  return path.join(app.getAppPath(), 'resources', 'scripts', name)
}
