import { net, protocol } from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { isPathInside } from './paths'

export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: 'app',
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true
      }
    }
  ])
}

/** 生产环境只从 out/renderer 提供文件，避免 file:// 与任意路径读取。 */
export function registerAppProtocol(rendererDir: string): void {
  protocol.handle('app', async (request) => {
    const url = new URL(request.url)
    let pathname = decodeURIComponent(url.pathname)

    if (pathname === '/' || pathname === '') {
      pathname = '/index.html'
    }

    const filePath = path.normalize(path.join(rendererDir, pathname))
    if (!isPathInside(filePath, rendererDir)) {
      return new Response('Forbidden', { status: 403 })
    }

    return net.fetch(pathToFileURL(filePath).toString())
  })
}
