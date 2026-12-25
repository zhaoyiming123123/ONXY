import { useEffect, useState } from 'react'
import { ExternalLink, Folder, Pencil, Plus, Trash2 } from 'lucide-react'
import type { GameFolderEntry } from '@shared/types/gameFolders'
import { Button } from '../components/ui'
import styles from './gameFolders.module.css'

type Editing = 'new' | GameFolderEntry | null

function errorText(cause: unknown): string {
  const message = cause instanceof Error ? cause.message : String(cause)
  return message.replace(/^Error invoking remote method '[^']+':\s*/i, '')
}

export function GameFolders() {
  const [folders, setFolders] = useState<GameFolderEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<Editing>(null)
  const [name, setName] = useState('')
  const [path, setPath] = useState('')
  const [saving, setSaving] = useState(false)
  const [confirmId, setConfirmId] = useState<string | null>(null)

  async function load(): Promise<void> {
    setLoading(true)
    setError(null)
    try {
      setFolders(await window.nenux.gameFolders.list())
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  function startNew(): void {
    setEditing('new')
    setName('')
    setPath('')
    setError(null)
  }

  function startEdit(entry: GameFolderEntry): void {
    setEditing(entry)
    setName(entry.name)
    setPath(entry.path)
    setError(null)
  }

  function cancelEdit(): void {
    setEditing(null)
    setSaving(false)
    setError(null)
  }

  async function pickPath(): Promise<void> {
    setError(null)
    try {
      const picked = await window.nenux.gameFolders.pick()
      if (!picked) return
      setPath(picked)
      if (!name.trim()) {
        const base = picked.split(/[\\/]/).filter(Boolean).pop() ?? ''
        setName(base)
      }
    } catch (cause) {
      setError(errorText(cause))
    }
  }

  async function save(): Promise<void> {
    if (!name.trim() || !path.trim()) {
      setError('请填写名称并选择文件夹')
      return
    }
    setSaving(true)
    setError(null)
    try {
      if (editing === 'new') {
        await window.nenux.gameFolders.create({ name: name.trim(), path: path.trim() })
      } else if (editing) {
        await window.nenux.gameFolders.update(editing.id, {
          name: name.trim(),
          path: path.trim()
        })
      }
      setEditing(null)
      await load()
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setSaving(false)
    }
  }

  async function remove(entry: GameFolderEntry): Promise<void> {
    if (confirmId !== entry.id) {
      setConfirmId(entry.id)
      window.setTimeout(() => {
        setConfirmId((current) => (current === entry.id ? null : current))
      }, 3000)
      return
    }
    setConfirmId(null)
    setError(null)
    try {
      await window.nenux.gameFolders.remove(entry.id)
      await load()
    } catch (cause) {
      setError(errorText(cause))
    }
  }

  async function open(entry: GameFolderEntry): Promise<void> {
    setError(null)
    try {
      const result = await window.nenux.gameFolders.open(entry.id)
      if (!result.ok) setError(result.message ?? '无法打开文件夹')
    } catch (cause) {
      setError(errorText(cause))
    }
  }

  return (
    <section className={styles.section}>
      <div className={styles.head}>
        <div>
          <h2 className={styles.title}>游戏文件夹</h2>
          <p className={styles.sub}>地图、MOD、配置或存档目录；只登记路径，不删除磁盘文件。</p>
        </div>
        <Button
          size="sm"
          variant="ghost"
          disabled={loading || Boolean(editing)}
          onClick={startNew}
          icon={<Plus size={14} strokeWidth={1.8} aria-hidden="true" />}
        >
          添加文件夹
        </Button>
      </div>

      {editing ? (
        <div className={styles.form}>
          <div className={styles.field}>
            <span className={styles.label}>名称</span>
            <input
              className={styles.input}
              value={name}
              maxLength={60}
              placeholder="例如：MOD 文件夹"
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div className={styles.field}>
            <span className={styles.label}>文件夹路径</span>
            <div className={styles.pathRow}>
              <input
                className={styles.input}
                value={path}
                placeholder="选择或填写绝对路径"
                onChange={(event) => setPath(event.target.value)}
              />
              <Button size="sm" variant="secondary" onClick={() => void pickPath()}>
                选择
              </Button>
            </div>
          </div>
          <div className={styles.formActions}>
            <Button size="sm" variant="ghost" onClick={cancelEdit}>
              取消
            </Button>
            <Button size="sm" disabled={saving} onClick={() => void save()}>
              {saving ? '保存中…' : '保存'}
            </Button>
          </div>
        </div>
      ) : null}

      {error ? <p className={styles.error}>{error}</p> : null}

      {folders.length > 0 ? (
        <div className={styles.grid}>
          {folders.map((entry) => (
            <article
              key={entry.id}
              className={[styles.card, entry.exists ? '' : styles.cardMissing]
                .filter(Boolean)
                .join(' ')}
            >
              <div className={styles.cardHead}>
                <span className={styles.folderIcon}>
                  <Folder size={16} strokeWidth={1.6} aria-hidden="true" />
                </span>
                <span className={styles.name} title={entry.name}>
                  {entry.name}
                </span>
              </div>
              <span className={styles.path} title={entry.path}>
                {entry.path}
              </span>
              <div className={styles.cardFoot}>
                <span className={styles.cardStatus}>
                  {entry.exists ? (entry.readable ? '可打开' : '无读取权限') : entry.error ?? '路径不存在'}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!entry.exists || !entry.readable}
                  onClick={() => void open(entry)}
                  icon={<ExternalLink size={13} strokeWidth={1.8} aria-hidden="true" />}
                >
                  打开
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={Boolean(editing)}
                  onClick={() => startEdit(entry)}
                  icon={<Pencil size={13} strokeWidth={1.8} aria-hidden="true" />}
                >
                  编辑
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void remove(entry)}
                  icon={<Trash2 size={13} strokeWidth={1.8} aria-hidden="true" />}
                >
                  {confirmId === entry.id ? '确认' : '删除'}
                </Button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className={styles.empty}>
          {loading
            ? '读取文件夹入口…'
            : '还没有文件夹入口。添加后会记住路径，重启后仍保留。'}
        </div>
      )}
    </section>
  )
}
