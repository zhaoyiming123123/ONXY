/** 全局背景图片状态；dataUrl 由主进程按 mtime 缓存读取。 */
export interface BackgroundState {
  path: string | null
  dataUrl: string | null
  /** 读取失败时的可读原因；成功或未设置时为 null。 */
  error: string | null
}
