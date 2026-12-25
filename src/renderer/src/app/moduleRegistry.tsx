import {
  Bot,
  Cpu,
  Gamepad2,
  HardDrive,
  Images,
  MonitorCog,
  Server,
  Settings,
  Shield,
  Wifi,
  Wrench,
  type LucideIcon
} from 'lucide-react'

export type ModuleId =
  | 'hardware'
  | 'network'
  | 'games'
  | 'tools'
  | 'files'
  | 'storage'
  | 'ai'
  | 'server'
  | 'security'
  | 'system'
  | 'settings'

export interface ModuleDefinition {
  id: ModuleId
  label: string
  icon: LucideIcon
  description: string
  status: 'planned' | 'partial' | 'ready'
}

export const MODULES: ModuleDefinition[] = [
  {
    id: 'hardware',
    label: '硬件',
    icon: Cpu,
    description: 'CPU、显卡、内存的占用、频率与温度',
    status: 'partial'
  },
  {
    id: 'network',
    label: '网络',
    icon: Wifi,
    description: '适配器、IP、DNS、代理与 VPN 入口',
    status: 'partial'
  },
  {
    id: 'games',
    label: '游戏',
    icon: Gamepad2,
    description: '游戏与平台启动入口、加速器与小工具',
    status: 'ready'
  },
  {
    id: 'tools',
    label: '工具',
    icon: Wrench,
    description: '第三方工具的统一入口与路径管理',
    status: 'ready'
  },
  {
    id: 'files',
    label: '文件',
    icon: Images,
    description: '最近图片、文档、音频，书架与音乐',
    status: 'planned'
  },
  {
    id: 'storage',
    label: '存储',
    icon: HardDrive,
    description: '磁盘容量、磁盘管理与清理工具入口',
    status: 'partial'
  },
  {
    id: 'ai',
    label: 'AI',
    icon: Bot,
    description: '连接本机 Ollama 的本地对话',
    status: 'ready'
  },
  {
    id: 'server',
    label: '服务器',
    icon: Server,
    description: 'WSL2 发行版状态、服务、端口与启动',
    status: 'ready'
  },
  {
    id: 'security',
    label: '安全',
    icon: Shield,
    description: '防火墙状态与 Windows 安全 / 腾讯管家入口',
    status: 'partial'
  },
  {
    id: 'system',
    label: '系统',
    icon: MonitorCog,
    description: '系统信息、电源计划与 Windows 设置入口',
    status: 'partial'
  },
  {
    id: 'settings',
    label: '设置',
    icon: Settings,
    description: '壁纸、亮度、刷新方式与开屏动画',
    status: 'ready'
  }
]

export function getModule(id: ModuleId): ModuleDefinition {
  const found = MODULES.find((item) => item.id === id)
  if (!found) {
    throw new Error(`Unknown module: ${id}`)
  }
  return found
}
