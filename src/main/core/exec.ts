import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

export interface ExecResult {
  code: number
  stdout: string
  stderr: string
}

export interface ExecOptions {
  timeoutMs?: number
  encoding?: 'utf8' | 'utf16le'
  maxBuffer?: number
}

/**
 * 唯一允许 spawn 子进程的入口。
 * 始终 shell: false，参数以数组传入，避免命令拼接与注入。
 */
export async function run(file: string, args: string[], options: ExecOptions = {}): Promise<ExecResult> {
  const { timeoutMs = 15000, encoding = 'utf8', maxBuffer = 4 * 1024 * 1024 } = options

  try {
    const { stdout, stderr } = await execFileAsync(file, args, {
      timeout: timeoutMs,
      maxBuffer,
      windowsHide: true,
      encoding
    })
    return { code: 0, stdout, stderr }
  } catch (error) {
    const typed = error as {
      code?: number | string
      stdout?: string
      stderr?: string
      message?: string
    }
    return {
      code: typeof typed.code === 'number' ? typed.code : -1,
      stdout: typed.stdout ?? '',
      stderr: typed.stderr ?? typed.message ?? ''
    }
  }
}

/** 启动独立 GUI 程序，不等待退出；调用方必须先校验路径/参数。 */
export function launchDetached(file: string, args: string[] = []): void {
  const child = spawn(file, args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
    shell: false
  })
  child.unref()
}

export interface LaunchProcessOptions {
  cwd?: string
  /** 等待 spawn/error 事件的上限；超时不 kill 已创建的进程。 */
  timeoutMs?: number
}

/**
 * 启动 GUI 程序并等待「进程已创建」信号，失败时抛出可读错误。
 * 仍然 shell:false，参数为数组，不经过任何 shell 解析。
 */
export async function launchProcess(
  file: string,
  args: string[] = [],
  options: LaunchProcessOptions = {}
): Promise<number | null> {
  const { cwd, timeoutMs = 5000 } = options

  return await new Promise<number | null>((resolve, reject) => {
    let settled = false
    let child: ReturnType<typeof spawn>

    try {
      child = spawn(file, args, {
        cwd,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
        shell: false
      })
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)))
      return
    }

    const finish = (action: () => void): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      action()
    }

    const timer = setTimeout(() => {
      finish(() => reject(new Error('spawn-timeout')))
    }, timeoutMs)

    child.once('error', (error) => {
      finish(() => reject(error))
    })

    child.once('spawn', () => {
      finish(() => {
        child.unref()
        resolve(child.pid ?? null)
      })
    })
  })
}
