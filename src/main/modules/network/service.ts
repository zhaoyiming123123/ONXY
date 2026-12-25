import os from 'node:os'
import { shell } from 'electron'
import { launchDetached } from '../../core/exec'
import type { NetworkInfo, NetworkOpenTarget, NetworkSnapshot } from '@shared/types/network'

const CACHE_TTL_MS = 30_000

let cache: NetworkSnapshot | null = null
let cacheAt = 0

const VIRTUAL_HINTS = /vEthernet|Hyper-V|VMware|VirtualBox|Loopback|Tailscale|ZeroTier|VPN/i

interface Candidate {
  name: string
  ipv4: string
  subnetMask: string
  ipv6: string | null
}

function readActiveInterface(): NetworkInfo {
  const candidates: Candidate[] = []

  for (const [name, addresses] of Object.entries(os.networkInterfaces())) {
    if (!addresses) continue

    const ipv4 = addresses.find(
      (item) =>
        (item.family === 'IPv4' || String(item.family) === '4') &&
        !item.internal &&
        !item.address.startsWith('169.254.')
    )
    if (!ipv4) continue

    const ipv6Addresses = addresses.filter(
      (item) =>
        (item.family === 'IPv6' || String(item.family) === '6') && !item.internal
    )
    const ipv6 =
      ipv6Addresses.find((item) => !item.address.toLowerCase().startsWith('fe80:'))?.address ??
      ipv6Addresses[0]?.address ??
      null

    candidates.push({
      name,
      ipv4: ipv4.address,
      subnetMask: ipv4.netmask,
      ipv6
    })
  }

  const preferred =
    candidates.find((item) => !VIRTUAL_HINTS.test(item.name)) ?? candidates[0] ?? null

  if (!preferred) {
    return { name: null, ipv4: null, subnetMask: null, ipv6: null }
  }

  return {
    name: preferred.name,
    ipv4: preferred.ipv4,
    subnetMask: preferred.subnetMask,
    ipv6: preferred.ipv6
  }
}

function loadNetworkSnapshot(): NetworkSnapshot {
  const started = Date.now()
  return {
    fetchedAt: new Date().toISOString(),
    data: readActiveInterface(),
    issues: [],
    durationMs: Date.now() - started
  }
}

async function getNetworkSnapshot(force = false): Promise<NetworkSnapshot> {
  const now = Date.now()
  if (!force && cache && now - cacheAt < CACHE_TTL_MS) {
    return cache
  }

  const snapshot = loadNetworkSnapshot()
  cache = snapshot
  cacheAt = Date.now()
  return snapshot
}

async function openNetworkTarget(target: NetworkOpenTarget): Promise<void> {
  if (target === 'network') {
    await shell.openExternal('ms-settings:network')
    return
  }
  if (target === 'vpn') {
    await shell.openExternal('ms-settings:network-vpn')
    return
  }
  if (target === 'proxy') {
    await shell.openExternal('ms-settings:network-proxy')
    return
  }
  launchDetached('control.exe', ['ncpa.cpl'])
}

export const networkService = {
  get: (force = false) => getNetworkSnapshot(force),
  open: (target: NetworkOpenTarget) => openNetworkTarget(target)
}
