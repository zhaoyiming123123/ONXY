import { describe, expect, it } from 'vitest'
import { buildModules, type DistroData } from '../../src/main/modules/server/probe'
import {
  imageVersion,
  parseDockerPs,
  parseListeningPorts,
  parsePortProxy,
  parsePublishedPorts,
  parseWslList,
  stripWslNoise
} from '../../src/main/modules/server/wsl'

describe('WSL 解析', () => {
  it('解析发行版列表并标记默认项', () => {
    const raw = '  NAME      STATE           VERSION\r\n* Ubuntu    Running         2\r\n  Debian    Stopped         2\r\n'
    const list = parseWslList(raw)
    expect(list).toHaveLength(2)
    expect(list[0]).toEqual({ name: 'Ubuntu', state: 'Running', version: 2, isDefault: true })
    expect(list[1].isDefault).toBe(false)
  })

  it('去掉 BOM 与 NUL 后仍能解析', () => {
    const raw = '﻿\u0000  NAME   STATE   VERSION\n* Ubuntu  Stopped  2\n'
    expect(stripWslNoise(raw)).not.toContain('\u0000')
    expect(parseWslList(raw)[0].name).toBe('Ubuntu')
  })

  it('空输出返回空数组', () => {
    expect(parseWslList('')).toEqual([])
  })
})

describe('portproxy 解析', () => {
  it('提取端口四元组，忽略乱码表头', () => {
    const raw = [
      '地址           端口        地址           端口',
      '--------------- ---------- --------------- ----------',
      '0.0.0.0         3456       172.28.234.189  3456',
      '0.0.0.0         9090       172.28.234.189  9090'
    ].join('\n')
    const rules = parsePortProxy(raw)
    expect(rules).toHaveLength(2)
    expect(rules[0]).toEqual({ listenPort: 3456, connectAddress: '172.28.234.189', connectPort: 3456 })
  })
})

describe('监听端口解析', () => {
  it('解析 IPv4 与 IPv6 的本地端口', () => {
    const raw = [
      'LISTEN 0 4096 127.0.0.1:3456 0.0.0.0:*',
      'LISTEN 0 4096 [::]:9090 [::]:*',
      'LISTEN 0 4096 0.0.0.0:5230 0.0.0.0:*'
    ].join('\n')
    expect(parseListeningPorts(raw)).toEqual([3456, 5230, 9090])
  })
})

describe('Docker 输出解析', () => {
  it('解析名称/镜像/状态', () => {
    const rows = parseDockerPs('pingvin-share|stonith404/pingvin-share:v0.27.1|Up 2 hours\nmemos|neosmemo/memos:latest|Exited')
    expect(rows).toHaveLength(2)
    expect(rows[0].name).toBe('pingvin-share')
    expect(rows[1].status).toBe('Exited')
  })

  it('镜像标签作为版本，latest 也保留为标签', () => {
    expect(imageVersion('neosmemo/memos:0.22.4')).toBe('0.22.4')
    expect(imageVersion('neosmemo/memos:latest')).toBe('latest')
    expect(imageVersion('localhost:5000/app')).toBeNull()
  })

  it('解析宿主机端口映射并保留旧三列格式兼容', () => {
    expect(
      parsePublishedPorts('0.0.0.0:3456->3456/tcp, [::]:3456->3456/tcp, 127.0.0.1:8080->80/tcp')
    ).toEqual([3456, 8080])
    const rows = parseDockerPs(
      'pingvin-share|stonith404/pingvin-share:v0.27.1|Up 2 hours|0.0.0.0:3456->3456/tcp'
    )
    expect(rows[0].ports).toEqual([3456])
    expect(parseDockerPs('memos|neosmemo/memos:latest|Exited')[0].ports).toEqual([])
  })
})

describe('服务器模块状态', () => {
  const data: DistroData = {
    ip: '172.20.0.2',
    kernel: '5.15.0',
    systemd: true,
    ports: [],
    containers: [
      {
        name: 'pingvin-share',
        image: 'stonith404/pingvin-share:v0.27.1',
        status: 'Up 2 hours',
        ports: [3456]
      },
      {
        name: 'new-app',
        image: 'example/new-app:1.2.3',
        status: 'Up 10 minutes',
        ports: [8080]
      },
      {
        name: 'old-app',
        image: 'example/old-app:latest',
        status: 'Exited (0) 2 days ago',
        ports: []
      }
    ],
    engineVersion: '24.0.7',
    engineLatencyMs: 2,
    cockpitVersion: '300',
    probeFailed: false
  }

  it('区分已配置、新发现、运行与停止状态', () => {
    const modules = buildModules(data, new Map([[8080, 12]]))
    expect(modules.find((item) => item.id === 'pingvin-share')).toMatchObject({
      origin: 'configured',
      configured: true,
      state: 'running',
      running: true
    })
    expect(modules.find((item) => item.id === 'detected-new-app')).toMatchObject({
      origin: 'detected',
      configured: false,
      state: 'running',
      port: 8080,
      latencyMs: 12,
      version: '1.2.3'
    })
    expect(modules.find((item) => item.id === 'detected-old-app')).toMatchObject({
      origin: 'detected',
      state: 'stopped',
      running: false
    })
    expect(modules.find((item) => item.id === 'cockpit')).toMatchObject({
      state: 'stopped',
      configured: true
    })
  })

  it('探测失败时不把模块伪装成未安装', () => {
    const modules = buildModules({ ...data, probeFailed: true }, new Map())
    expect(modules.find((item) => item.id === 'pingvin-share')?.state).toBe('probe-failed')
    expect(modules.find((item) => item.id === 'detected-new-app')?.state).toBe('probe-failed')
  })
})
