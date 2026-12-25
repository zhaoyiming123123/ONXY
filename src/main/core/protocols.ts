const MAX_TARGET_LENGTH = 2048
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/

/**
 * 只放行明确验证过的协议目标。
 * 当前唯一允许的是 Steam 主窗口：steam://open/main。
 * rungameid、javascript:、file:、http(s) 等一律拒绝。
 */
export function isAllowedProtocolTarget(value: unknown): value is string {
  if (typeof value !== 'string') return false
  if (value.length === 0 || value.length > MAX_TARGET_LENGTH) return false
  if (CONTROL_CHARS.test(value)) return false

  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }

  if (url.username || url.password || url.port) return false

  if (url.protocol === 'steam:') {
    return url.hostname === 'open' && url.pathname === '/main' && !url.search && !url.hash
  }

  return false
}

export function assertAllowedProtocolTarget(value: unknown): string {
  if (!isAllowedProtocolTarget(value)) {
    throw new Error('Protocol target is not allowed')
  }
  return value
}
