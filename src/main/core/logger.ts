import fs from 'node:fs'
import path from 'node:path'

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

export class Logger {
  private readonly maxBytes = 5 * 1024 * 1024

  constructor(private readonly dir: string) {
    fs.mkdirSync(dir, { recursive: true })
  }

  debug(scope: string, event: string, data?: Record<string, unknown>): void {
    this.write('debug', scope, event, data)
  }

  info(scope: string, event: string, data?: Record<string, unknown>): void {
    this.write('info', scope, event, data)
  }

  warn(scope: string, event: string, data?: Record<string, unknown>): void {
    this.write('warn', scope, event, data)
  }

  error(scope: string, event: string, data?: Record<string, unknown>): void {
    this.write('error', scope, event, data)
  }

  private write(level: LogLevel, scope: string, event: string, data?: Record<string, unknown>): void {
    const line = JSON.stringify({
      ts: new Date().toISOString(),
      level,
      scope,
      event,
      ...data
    })

    try {
      const file = this.currentFile()
      if (fs.existsSync(file) && fs.statSync(file).size > this.maxBytes) {
        fs.renameSync(file, file.replace(/\.jsonl$/, `-${Date.now()}.jsonl`))
      }
      fs.appendFileSync(file, `${line}\n`, 'utf8')
    } catch {
      // Logging must never crash the app.
    }
  }

  private currentFile(): string {
    const day = new Date().toISOString().slice(0, 10)
    return path.join(this.dir, `app-${day}.jsonl`)
  }
}
