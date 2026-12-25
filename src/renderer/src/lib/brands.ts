import nvidiaLogo from '../assets/brands/nvidia.svg'
import amdLogo from '../assets/brands/amd.svg'
import intelLogo from '../assets/brands/intel.svg'
import msiLogo from '../assets/brands/msi.svg'
import samsungLogo from '../assets/brands/samsung.svg'
import kimtigoLogo from '../assets/brands/kimitigo.png'
import windowsLogo from '../assets/brands/windows.svg'

export interface BrandLogo {
  src: string
  label: string
  /** 深色背景上的处理：黑色单色 SVG 反相；彩色 Logo 保持原色。 */
  tone: 'invert' | 'color'
  /** 黑色单色 Logo 放在浅色底板上，保持原始笔色可读。 */
  plate?: boolean
}

const NVIDIA: BrandLogo = { src: nvidiaLogo, label: 'NVIDIA', tone: 'color' }
const AMD: BrandLogo = { src: amdLogo, label: 'AMD', tone: 'color', plate: true }
const INTEL: BrandLogo = { src: intelLogo, label: 'Intel', tone: 'color' }
const MSI: BrandLogo = { src: msiLogo, label: 'MSI', tone: 'invert' }
const SAMSUNG: BrandLogo = { src: samsungLogo, label: 'Samsung', tone: 'color', plate: true }
const KIMTIGO: BrandLogo = { src: kimtigoLogo, label: 'Tigo', tone: 'color' }

export const WINDOWS_LOGO: BrandLogo = {
  src: windowsLogo,
  label: 'Windows',
  tone: 'color'
}

export function cpuBrand(model: string | null): BrandLogo | null {
  if (!model) return null
  if (/intel/i.test(model)) return INTEL
  if (/\bamd\b|ryzen|athlon|epyc/i.test(model)) return AMD
  return null
}

export function gpuBrand(model: string | null): BrandLogo | null {
  if (!model) return null
  if (/nvidia|geforce|gtx|rtx|quadro|tesla/i.test(model)) return NVIDIA
  if (/\bamd\b|radeon|firepro/i.test(model)) return AMD
  if (/intel|arc\s|iris|uhd graphics/i.test(model)) return INTEL
  return null
}

export function boardBrand(manufacturer: string | null): BrandLogo | null {
  if (!manufacturer) return null
  if (/micro-star|\bmsi\b/i.test(manufacturer)) return MSI
  return null
}

export function memoryBrand(brand: string | null): BrandLogo | null {
  if (!brand) return null
  if (/tigo|kimtigo|金泰克/i.test(brand)) return KIMTIGO
  if (/samsung/i.test(brand)) return SAMSUNG
  return null
}
