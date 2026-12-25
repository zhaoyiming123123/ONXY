import path from 'node:path'

const ALLOWED_LAUNCH_EXTENSIONS = new Set(['.exe', '.lnk'])

/**
 * Windows 路径比较不区分大小写；使用相对路径判断子路径关系，
 * 避免 C:\root 与 C:\root2 这类前缀误判。
 */
export function isPathInside(child: string, parent: string): boolean {
  const resolvedParent = path.resolve(parent)
  const resolvedChild = path.resolve(child)
  const rel = path.relative(resolvedParent.toLowerCase(), resolvedChild.toLowerCase())
  if (rel === '') return true
  return !rel.startsWith('..') && !path.isAbsolute(rel)
}

export function assertPathInside(child: string, parent: string): string {
  const resolved = path.resolve(child)
  if (!isPathInside(resolved, parent)) {
    throw new Error(`Path is outside the allowed root: ${child}`)
  }
  return resolved
}

/** 只允许启动 exe / lnk；脚本类型一律拒绝。 */
export function isAllowedLaunchTarget(filePath: string): boolean {
  return ALLOWED_LAUNCH_EXTENSIONS.has(path.extname(filePath).toLowerCase())
}

/** 绝对路径 + 无控制字符 + 长度上限；不检查文件是否存在。 */
export function isAbsoluteCleanPath(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048) return false
  if (/[\u0000-\u001f\u007f]/.test(value)) return false
  return path.isAbsolute(value)
}

export function hasExtension(filePath: string, extension: string): boolean {
  return path.extname(filePath).toLowerCase() === extension.toLowerCase()
}

/** 统一成 Windows 原生分隔符；存储层保留用户输入，调用系统 API 前转换。 */
export function toNativePath(filePath: string): string {
  return process.platform === 'win32' ? filePath.replace(/\//g, '\\') : filePath
}
