import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { AppConfig, NetworkConfig } from '@shared/ipc'
import type {
  NetworkAdapterAction,
  NetworkAdapterInfo,
  NetworkControlResult,
  NetworkControlState
} from '@shared/types/networkControl'
import { run } from '../../core/exec'
import { getScriptPath } from '../../core/scripts'

interface RawAdapter {
  name?: unknown
  description?: unknown
  status?: unknown
  macAddress?: unknown
  ifIndex?: unknown
  physical?: unknown
  mediaType?: unknown
}

interface ScriptResult {
  ok?: boolean
  elevated?: boolean
  adapters?: RawAdapter[]
  adapter?: RawAdapter
  error?: string
}

let tempDir = ''
let getConfig: () => AppConfig = () => {
  throw new Error('网络控制服务尚未初始化')
}
let patchConfig: (patch: { network: Partial<NetworkConfig> }) => AppConfig = () => {
  throw new Error('网络控制服务尚未初始化')
}

export function initNetworkControl(options: {
  tempDir: string
  getConfig: () => AppConfig
  patchConfig: (patch: { network: Partial<NetworkConfig> }) => AppConfig
}): void {
  tempDir = options.tempDir
  getConfig = options.getConfig
  patchConfig = options.patchConfig
}

function normalizeAdapter(raw: RawAdapter): NetworkAdapterInfo | null {
  if (!raw || typeof raw.name !== 'string' || !raw.name.trim()) return null
  return {
    name: raw.name.trim(),
    description: typeof raw.description === 'string' ? raw.description : '',
    status: typeof raw.status === 'string' ? raw.status : '',
    macAddress: typeof raw.macAddress === 'string' ? raw.macAddress : '',
    ifIndex: typeof raw.ifIndex === 'number' ? raw.ifIndex : 0,
    physical: raw.physical === true,
    mediaType: typeof raw.mediaType === 'string' ? raw.mediaType : ''
  }
}

function parseScriptOutput(raw: string): ScriptResult {
  const text = raw.replace(/^\uFEFF/, '').trim()
  if (!text) throw new Error('网络适配器脚本没有返回结果')
  try {
    return JSON.parse(text) as ScriptResult
  } catch {
    throw new Error('网络适配器脚本返回了无效 JSON')
  }
}

async function runListScript(): Promise<ScriptResult> {
  const script = getScriptPath('network-adapters.ps1')
  const result = await run(
    'powershell.exe',
    [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      script,
      '-Action',
      'list'
    ],
    { timeoutMs: 15000, encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 }
  )
  if (result.code !== 0) {
    throw new Error(result.stderr.trim() || `网络适配器读取失败（exit ${result.code}）`)
  }
  return parseScriptOutput(result.stdout)
}

export async function getNetworkControlState(): Promise<NetworkControlState> {
  const result = await runListScript()
  if (result.ok === false) throw new Error(result.error ?? '网络适配器读取失败')

  const adapters = (result.adapters ?? [])
    .map(normalizeAdapter)
    .filter((item): item is NetworkAdapterInfo => item !== null)
  const config = getConfig().network

  let disabledAdapter = config.disabledAdapter
  let disabledAt = config.disabledAt
  if (disabledAdapter) {
    const current = adapters.find((item) => item.name === disabledAdapter)
    // 只有确认适配器已恢复时才清除记录；设备暂时不存在时保留恢复提示。
    if (current && current.status !== 'Disabled') {
      patchConfig({ network: { disabledAdapter: null, disabledAt: null } })
      disabledAdapter = null
      disabledAt = null
    }
  }

  const selectedAdapter =
    (config.selectedAdapter &&
      adapters.some((item) => item.name === config.selectedAdapter) &&
      config.selectedAdapter) ||
    adapters.find((item) => item.status === 'Up' && item.physical)?.name ||
    adapters.find((item) => item.status === 'Up')?.name ||
    adapters[0]?.name ||
    null

  return {
    adapters,
    selectedAdapter,
    disabledAdapter,
    disabledAt,
    elevated: result.elevated === true
  }
}

export async function selectNetworkAdapter(nameRaw: unknown): Promise<NetworkControlState> {
  if (typeof nameRaw !== 'string' || !nameRaw.trim()) throw new Error('适配器名称无效')
  const name = nameRaw.trim()
  const state = await getNetworkControlState()
  if (!state.adapters.some((adapter) => adapter.name === name)) {
    throw new Error('适配器不存在')
  }
  patchConfig({ network: { selectedAdapter: name } })
  return { ...state, selectedAdapter: name }
}

function psSingle(value: string): string {
  return value.replace(/'/g, "''")
}

function makeTempPaths(): { request: string; output: string; wrapper: string } {
  const id = randomUUID()
  return {
    request: path.join(tempDir, `request-${id}.json`),
    output: path.join(tempDir, `result-${id}.json`),
    wrapper: path.join(tempDir, `elevate-${id}.ps1`)
  }
}

async function runElevatedControl(
  requestPath: string,
  outputPath: string,
  wrapperPath: string
): Promise<void> {
  const script = getScriptPath('network-adapters.ps1')
  const wrapper = [
    "$ErrorActionPreference = 'Stop'",
    `$script = '${psSingle(script)}'`,
    `$request = '${psSingle(requestPath)}'`,
    `$output = '${psSingle(outputPath)}'`,
    'try {',
    '  $arg = \'-NoProfile -NonInteractive -ExecutionPolicy Bypass -File "\' + $script + \'" -Action control -RequestPath "\' + $request + \'" -OutputPath "\' + $output + \'"\'',
    "  $p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -PassThru -Wait -ArgumentList $arg",
    '  exit $p.ExitCode',
    '} catch {',
    "  $result = [ordered]@{ ok = $false; elevated = $false; error = $_.Exception.Message }",
    '  $json = $result | ConvertTo-Json -Compress',
    '  [System.IO.File]::WriteAllText($output, $json, (New-Object System.Text.UTF8Encoding($false)))',
    '  exit 1',
    '}'
  ].join('\r\n')

  fs.writeFileSync(wrapperPath, wrapper, 'utf8')
  try {
    const result = await run(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', wrapperPath],
      { timeoutMs: 60000, encoding: 'utf8' }
    )
    if (result.code !== 0 && !fs.existsSync(outputPath)) {
      throw new Error(result.stderr.trim() || '管理员权限请求失败或已取消')
    }
  } finally {
    try {
      fs.unlinkSync(wrapperPath)
    } catch {
      // 清理失败不影响结果。
    }
  }
}

export async function setNetworkAdapterState(
  nameRaw: unknown,
  actionRaw: unknown
): Promise<NetworkControlResult> {
  if (typeof nameRaw !== 'string' || !nameRaw.trim()) {
    return { ok: false, message: '适配器名称无效', state: null }
  }
  const action: NetworkAdapterAction | null =
    actionRaw === 'disable' || actionRaw === 'enable' ? actionRaw : null
  if (!action) return { ok: false, message: '无效的适配器操作', state: null }

  const name = nameRaw.trim()
  const before = await getNetworkControlState()
  const adapter = before.adapters.find((item) => item.name === name)
  if (!adapter) return { ok: false, message: '适配器不存在', state: before }
  if (action === 'disable' && adapter.status === 'Disabled') {
    return { ok: true, message: '适配器已处于断开状态', state: before }
  }
  if (action === 'enable' && adapter.status !== 'Disabled') {
    return { ok: true, message: '适配器当前未处于断开状态', state: before }
  }

  fs.mkdirSync(tempDir, { recursive: true })
  const paths = makeTempPaths()
  fs.writeFileSync(
    paths.request,
    JSON.stringify({ adapterName: name, operation: action }),
    'utf8'
  )

  try {
    if (before.elevated) {
      const script = getScriptPath('network-adapters.ps1')
      const result = await run(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-ExecutionPolicy',
          'Bypass',
          '-File',
          script,
          '-Action',
          'control',
          '-RequestPath',
          paths.request,
          '-OutputPath',
          paths.output
        ],
        { timeoutMs: 30000, encoding: 'utf8' }
      )
      if (result.code !== 0 && !fs.existsSync(paths.output)) {
        throw new Error(result.stderr.trim() || '适配器操作失败')
      }
    } else {
      await runElevatedControl(paths.request, paths.output, paths.wrapper)
    }

    if (!fs.existsSync(paths.output)) {
      return { ok: false, message: '未收到管理员操作结果', state: await getNetworkControlState() }
    }
    const output = parseScriptOutput(fs.readFileSync(paths.output, 'utf8'))
    if (output.ok !== true) {
      return {
        ok: false,
        message: output.error ?? '适配器操作失败',
        state: await getNetworkControlState()
      }
    }

    if (action === 'disable') {
      patchConfig({
        network: {
          selectedAdapter: name,
          disabledAdapter: name,
          disabledAt: new Date().toISOString()
        }
      })
    } else {
      const current = getConfig().network
      patchConfig({
        network: {
          selectedAdapter: name,
          disabledAdapter:
            current.disabledAdapter === name ? null : current.disabledAdapter,
          disabledAt: current.disabledAdapter === name ? null : current.disabledAt
        }
      })
    }

    return {
      ok: true,
      message: action === 'disable' ? '网络适配器已断开' : '网络适配器已恢复',
      state: await getNetworkControlState()
    }
  } catch (cause) {
    return {
      ok: false,
      message: cause instanceof Error ? cause.message : String(cause),
      state: null
    }
  } finally {
    for (const file of [paths.request, paths.output, paths.wrapper]) {
      try {
        fs.unlinkSync(file)
      } catch {
        // 清理失败不影响结果。
      }
    }
  }
}

export const networkControlService = {
  get: () => getNetworkControlState(),
  select: (name: unknown) => selectNetworkAdapter(name),
  set: (name: unknown, action: unknown) => setNetworkAdapterState(name, action)
}
