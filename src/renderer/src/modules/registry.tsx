import type { ModuleId } from '../app/moduleRegistry'

export interface ModuleContent {
  features: string[]
  note: string
}

export const MODULE_CONTENT: Record<ModuleId, ModuleContent> = {
  hardware: {
    features: [
      'CPU 型号、核心/线程、当前频率与使用率',
      '显卡型号、显存、温度、占用与频率（NVIDIA 走 nvidia-smi）',
      '内存总量与使用率',
      'CPU 温度/风扇：有传感器来源时显示，否则标「待实现」',
      'MSI Afterburner 等已有工具的入口'
    ],
    note: 'CPU 温度/风扇在 Win10 没有可靠标准接口；没有传感器来源时会明确显示「待实现」，不会用 ACPI 热区冒充。'
  },
  network: {
    features: [
      '活动适配器、链路速度与连接类型',
      'IPv4 / IPv6 / 网关 / DNS',
      '系统代理开关与代理地址',
      'VPN 类适配器与进程的启发式识别',
      'Windows 网络设置、VPN、代理、适配器入口'
    ],
    note: 'VPN 只做适配器/进程启发式提示，不武断判定「已连接」；不查询公网 IP、不做流量统计。'
  },
  games: {
    features: [
      'Steam 库与已安装游戏清单',
      'Steam 游戏通过 steam://rungameid/<id> 启动',
      'Epic、战网等平台启动器入口',
      '手动添加本地游戏与快捷方式',
      '游戏加速器与游戏小工具的入口'
    ],
    note: '只读取平台清单，不全盘扫描游戏；反作弊游戏会标注「需平台启动」，不做注入或修改。'
  },
  tools: {
    features: [
      '统一的 LaunchEntry 条目模型',
      '从 Windows 盘点结果预览后导入',
      '路径校验、失效修复与测试启动',
      '分类、搜索、最近使用与收藏'
    ],
    note: '条目必须来自盘点或手动添加，导入前会预览；只允许 .exe / .lnk / 白名单协议，不启动脚本。'
  },
  files: {
    features: [
      '最近图片索引与缩略图',
      '最近文档与音频',
      '书架：手动添加的文件/文件夹路径',
      '音乐：手动添加的文件/文件夹路径',
      '索引范围、排除项与缩略图缓存设置'
    ],
    note: '只读索引，不删除/移动/重命名；书架和音乐只显示手动添加的路径，不自动全盘扫描。'
  },
  storage: {
    features: [
      '各卷容量、已用、空闲与文件系统',
      '磁盘管理（diskmgmt.msc）入口',
      '腾讯电脑管家清理入口',
      '存储感知与 cleanmgr 入口'
    ],
    note: '只展示容量并跳转清理工具；应用内不执行清理，也不会删除任何文件。'
  },
  ai: {
    features: [
      '检测本机 Ollama（127.0.0.1:11434）',
      '模型列表与模型拉取（可取消）',
      '流式对话与停止',
      '未安装 / 未运行 / 无模型三态提示'
    ],
    note: '只连本机 Ollama；不接云端、不上传数据。AI 输出会标注「AI 生成」，与系统实测数据区分。'
  },
  server: {
    features: [
      'WSL2 发行版状态、内核与运行时间',
      '服务、端口与 systemd 状态',
      '配置化「启动服务器」命令',
      '日志查看与 sudo 提示'
    ],
    note: '启动命令必须来自盘点与确认，不猜测、不自动 sudo；WSL 当前未运行 systemd，需要先确认现有启动方式。'
  },
  security: {
    features: [
      '防火墙三个配置的状态',
      'Defender 实时保护与签名状态',
      '已注册安全产品（含腾讯电脑管家）',
      'Windows 安全中心与腾讯管家双入口'
    ],
    note: '只读状态 + 入口；不提供防火墙/Defender 开关，不做「一键修复」。'
  },
  system: {
    features: [
      'Windows 版本、Build、架构与运行时间',
      '电源计划',
      '系统设置、显示、声音、更新入口',
      '锁定 / 重启 / 关机（需主进程确认）'
    ],
    note: '电源操作需要确认；不修改系统设置，v1.0 不做睡眠/休眠。'
  },
  settings: {
    features: [
      '切换壁纸与调节亮度',
      '设置每个页面的刷新方式',
      '选择开屏动画播放方式',
      '预览启动动画'
    ],
    note: '设置写入本地配置，不修改系统设置。'
  }
}
