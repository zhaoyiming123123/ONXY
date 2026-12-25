import type { Snapshot } from './common'

/** 单根内存条的规格；字段全部来自一次 WMI/CIM 查询。 */
export interface MemoryModuleInfo {
  /** WMI 原始 Manufacturer，可能是 JEDEC 数字码（如 0710），不等于品牌。 */
  manufacturer: string | null
  /** 从型号或厂商名推导出的品牌；无法识别时为 null。 */
  brand: string | null
  partNumber: string | null
  capacityBytes: number | null
  /** WMI 报告的运行频率（MHz）。 */
  speedMhz: number | null
  /** WMI ConfiguredClockSpeed；部分机器不提供。 */
  configuredSpeedMhz: number | null
  /** 型号字符串中标注的频率（如 Tigo-2666MHz-8G），仅作对照。 */
  partSpeedMhz: number | null
}

/** 静态硬件档案：只含不随时间变化的型号信息，不含温度、占用率等动态指标。 */
export interface HardwareInfo {
  cpuModel: string | null
  physicalCores: number | null
  logicalProcessors: number | null
  memoryTotalBytes: number | null
  memoryModules: MemoryModuleInfo[]
  gpuModel: string | null
  /** 显卡显存总量（MB），来自驱动报告；取不到时为 null。 */
  gpuVramMb: number | null
  gpuDriverVersion: string | null
  baseboardManufacturer: string | null
  baseboardProduct: string | null
  biosVersion: string | null
  biosDate: string | null
}

export type HardwareSnapshot = Snapshot<HardwareInfo>
