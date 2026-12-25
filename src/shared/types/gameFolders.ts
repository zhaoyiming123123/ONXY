export interface GameFolderEntry {
  id: string
  name: string
  path: string
  createdAt: string
  updatedAt: string
  /** 读取时现场检查，不写入配置文件。 */
  exists: boolean
  readable: boolean
  error: string | null
}

export interface GameFolderInput {
  name: string
  path: string
}

export interface GameFolderOpenResult {
  ok: boolean
  message: string | null
}
