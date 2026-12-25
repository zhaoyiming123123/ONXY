import type { PortProxyRule, WslDistro } from '@shared/types/server'

/** wsl.exe 的 UTF-16LE 输出可能带 NUL 与 BOM。 */
export function stripWslNoise(raw: string): string {
  return raw.replace(/\0/g, '').replace(/^﻿/, '')
}

export function parseWslList(raw: string): WslDistro[] {
  const lines = stripWslNoise(raw).replace(/\r/g, '').split('\n')
  const result: WslDistro[] = []

  for (const line of lines) {
    if (!line.trim()) continue
    if (/^\s*NAME\s+STATE\s+VERSION/i.test(line)) continue
    const match = line.match(/^(\*)?\s*(.+?)\s{2,}(\S+)\s+(\d+)\s*$/)
    if (!match) continue
    result.push({
      isDefault: Boolean(match[1]),
      name: match[2].trim(),
      state: match[3],
      version: Number(match[4])
    })
  }

  return result
}

/**
 * netsh 的输出是 GBK/本地编码，不能按表头解析；
 * 只提取 IPv4 + 端口四元组。
 */
export function parsePortProxy(raw: string): PortProxyRule[] {
  const ipv4 = '(\\d{1,3}(?:\\.\\d{1,3}){3})'
  const pattern = new RegExp(`^\\s*${ipv4}\\s+(\\d+)\\s+${ipv4}\\s+(\\d+)\\s*$`, 'gm')
  const rules: PortProxyRule[] = []
  let match: RegExpExecArray | null

  while ((match = pattern.exec(raw)) !== null) {
    rules.push({
      listenPort: Number(match[2]),
      connectAddress: match[3],
      connectPort: Number(match[4])
    })
  }

  return rules
}

/** 从 `ss -tlnH` 提取本地监听端口。 */
export function parseListeningPorts(raw: string): number[] {
  const ports = new Set<number>()

  for (const line of raw.replace(/\r/g, '').split('\n')) {
    const columns = line.trim().split(/\s+/)
    if (columns.length < 4) continue
    const local = columns[3]
    const portText = local.slice(local.lastIndexOf(':') + 1)
    const port = Number(portText)
    if (Number.isInteger(port) && port > 0 && port < 65536) {
      ports.add(port)
    }
  }

  return [...ports].sort((a, b) => a - b)
}

export interface DockerContainerLine {
  name: string
  image: string
  status: string
  /** docker ps {{.Ports}} 中映射到宿主机的端口。 */
  ports: number[]
}

export function parsePublishedPorts(raw: string): number[] {
  const ports = new Set<number>()
  const pattern = /:(\d+)->/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(raw)) !== null) {
    const port = Number(match[1])
    if (Number.isInteger(port) && port > 0 && port < 65536) ports.add(port)
  }
  return [...ports].sort((a, b) => a - b)
}

export function parseDockerPs(raw: string): DockerContainerLine[] {
  const result: DockerContainerLine[] = []
  for (const line of raw.replace(/\r/g, '').split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const [name, image, status, ports] = trimmed.split('|')
    if (!name || !image) continue
    result.push({
      name,
      image,
      status: status ?? '',
      ports: parsePublishedPorts(ports ?? '')
    })
  }
  return result
}

export function parseFirstIpv4(raw: string): string | null {
  const match = raw.match(/\b(\d{1,3}(?:\.\d{1,3}){3})\b/)
  return match ? match[1] : null
}

export function parseKernel(raw: string): string | null {
  const line = raw.replace(/\r/g, '').split('\n').find((item) => item.trim())
  return line ? line.trim() : null
}

export function imageVersion(image: string): string | null {
  const withoutDigest = image.split('@')[0]
  const lastColon = withoutDigest.lastIndexOf(':')
  const lastSlash = withoutDigest.lastIndexOf('/')
  if (lastColon > lastSlash) {
    const tag = withoutDigest.slice(lastColon + 1)
    return tag || null
  }
  return null
}
