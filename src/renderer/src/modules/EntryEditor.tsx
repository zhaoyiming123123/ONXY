import { useEffect, useState } from 'react'
import type {
  EntryCategory,
  EntryKind,
  EntryScope,
  LaunchEntryInput,
  LaunchEntryView,
  PlatformId
} from '@shared/types/entries'
import { Button, Card, InlineError } from '../components/ui'
import { CATEGORY_LABELS, CATEGORY_ORDER, KIND_LABELS, PLATFORM_LABELS } from '../lib/entryMeta'

interface EntryEditorProps {
  initial: LaunchEntryView | null
  /** 新增时由扫描结果等来源预填；编辑已有条目时忽略。 */
  draft?: Partial<LaunchEntryInput> | null
  scope: EntryScope
  saving: boolean
  error: string | null
  /** 现有平台条目（游戏 scope 使用），用于选择或新建自定义平台。 */
  platforms?: LaunchEntryView[]
  onCreatePlatform?: (name: string, target: string) => Promise<LaunchEntryView>
  onCancel: () => void
  onSubmit: (input: LaunchEntryInput) => void
}

const KINDS: EntryKind[] = ['exe', 'shortcut', 'folder', 'ahk']

function toInput(
  entry: LaunchEntryView | null,
  scope: EntryScope,
  draft?: Partial<LaunchEntryInput> | null
): LaunchEntryInput {
  const base: LaunchEntryInput = entry
    ? {
        name: entry.name,
        scope: entry.scope,
        kind: entry.kind,
        target: entry.target,
        args: entry.args,
        cwd: entry.cwd,
        category: entry.category,
        platform: entry.platform,
        requiresAccelerator: entry.requiresAccelerator,
        enabled: entry.enabled,
        note: entry.note,
        description: entry.description
      }
    : {
        name: '',
        scope,
        kind: 'exe',
        target: '',
        args: [],
        cwd: null,
        category: scope === 'game' ? 'game' : 'other',
        platform: scope === 'game' ? 'standalone' : null,
        requiresAccelerator: false,
        enabled: true,
        note: '',
        description: ''
      }
  if (!draft || entry) return base
  return { ...base, ...draft, scope }
}

export function EntryEditor({
  initial,
  draft = null,
  scope,
  saving,
  error,
  platforms = [],
  onCreatePlatform,
  onCancel,
  onSubmit
}: EntryEditorProps) {
  const [form, setForm] = useState<LaunchEntryInput>(() => toInput(initial, scope, draft))
  const [argsText, setArgsText] = useState(() =>
    (draft?.args ?? initial?.args ?? []).join('\n')
  )
  const [cwdText, setCwdText] = useState(draft?.cwd ?? initial?.cwd ?? '')
  const [customPlatform, setCustomPlatform] = useState(false)
  const [customName, setCustomName] = useState('')
  const [customTarget, setCustomTarget] = useState('')
  const [localError, setLocalError] = useState<string | null>(null)
  const [creatingPlatform, setCreatingPlatform] = useState(false)

  useEffect(() => {
    const next = toInput(initial, scope, draft)
    setForm(next)
    setArgsText(next.args.join('\n'))
    setCwdText(next.cwd ?? '')
  }, [initial, scope, draft])

  useEffect(() => {
    if (!customPlatform) return
    setCustomPlatform(false)
    setCustomName('')
    setCustomTarget('')
  }, [initial, scope])

  const kind = form.kind
  const supportsArgs = scope === 'tool' && (kind === 'exe' || kind === 'ahk')
  const supportsCwd = scope === 'tool' && (kind === 'exe' || kind === 'ahk')

  const platformChoices: Array<{ value: string; label: string }> = []
  for (const item of platforms) {
    const value = item.platform ?? `custom-${item.id}`
    if (platformChoices.some((choice) => choice.value === value)) continue
    platformChoices.push({ value, label: item.name })
  }
  for (const [value, label] of Object.entries(PLATFORM_LABELS)) {
    if (platformChoices.some((choice) => choice.value === value)) continue
    platformChoices.push({ value, label })
  }
  if (!platformChoices.some((choice) => choice.value === 'standalone')) {
    platformChoices.push({ value: 'standalone', label: '独立' })
  }

  function patch(next: Partial<LaunchEntryInput>): void {
    setForm((current) => ({ ...current, ...next }))
  }

  async function submit(): Promise<void> {
    setLocalError(null)
    const args = supportsArgs
      ? argsText
          .split('\n')
          .map((line) => line.trim())
          .filter((line) => line.length > 0)
      : []

    let platform = form.platform
    if (scope === 'game' && customPlatform) {
      const name = customName.trim()
      if (!name) {
        setLocalError('请输入自定义平台名称')
        return
      }
      if (!onCreatePlatform) {
        setLocalError('当前环境无法创建平台')
        return
      }
      setCreatingPlatform(true)
      try {
        const created = await onCreatePlatform(name, customTarget.trim())
        platform = created.platform ?? `custom-${created.id}`
        setCustomPlatform(false)
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause)
        setLocalError(message.replace(/^Error invoking remote method '[^']+':\s*/i, ''))
        return
      } finally {
        setCreatingPlatform(false)
      }
    }

    onSubmit({
      ...form,
      platform: scope === 'game' ? platform : null,
      category: scope === 'game' ? 'game' : form.category,
      requiresAccelerator: scope === 'game' ? form.requiresAccelerator : false,
      args,
      cwd: supportsCwd && cwdText.trim() ? cwdText.trim() : null
    })
  }

  return (
    <Card
      title={
        initial
          ? `编辑：${initial.name}`
          : scope === 'game'
            ? '新增游戏'
            : '新增工具'
      }
      subtitle={
        scope === 'game'
          ? '选择 exe 路径，填写名称、平台与一句话描述；保存后可直接设置背景图。'
          : '路径必须是绝对路径；参数每行一个，不拼接 shell 命令。'
      }
    >
      {error || localError ? <InlineError>{error ?? localError}</InlineError> : null}

      <div className="formGrid">
        <label className="formField">
          <span className="formLabel">名称</span>
          <input
            className="formInput"
            value={form.name}
            maxLength={80}
            onChange={(event) => patch({ name: event.target.value })}
            placeholder="例如 7-Zip"
          />
        </label>

        <label className="formField">
          <span className="formLabel">类型</span>
          <select
            className="formSelect"
            value={kind}
            onChange={(event) => patch({ kind: event.target.value as EntryKind })}
          >
            {KINDS.map((item) => (
              <option key={item} value={item}>
                {KIND_LABELS[item]}
              </option>
            ))}
          </select>
        </label>

        <label className="formField formFieldWide">
          <span className="formLabel">启动路径</span>
          <input
            className="formInput"
            value={form.target}
            onChange={(event) => patch({ target: event.target.value })}
            placeholder="E:\路径\程序.exe"
            spellCheck={false}
          />
        </label>

        {supportsArgs ? (
          <label className="formField formFieldWide">
            <span className="formLabel">启动参数（每行一个，可留空）</span>
            <textarea
              className="formTextarea"
              value={argsText}
              onChange={(event) => setArgsText(event.target.value)}
              placeholder={'--profile\nwork'}
              spellCheck={false}
            />
          </label>
        ) : null}

        {supportsCwd ? (
          <label className="formField formFieldWide">
            <span className="formLabel">工作目录（可留空，默认程序所在目录）</span>
            <input
              className="formInput"
              value={cwdText}
              onChange={(event) => setCwdText(event.target.value)}
              placeholder="E:\路径"
              spellCheck={false}
            />
          </label>
        ) : null}

        {scope === 'tool' ? (
          <label className="formField">
            <span className="formLabel">分类</span>
            <select
              className="formSelect"
              value={form.category}
              onChange={(event) => patch({ category: event.target.value as EntryCategory })}
            >
              {CATEGORY_ORDER.map((item) => (
                <option key={item} value={item}>
                  {CATEGORY_LABELS[item]}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {scope === 'game' ? (
          <>
            <label className="formField">
              <span className="formLabel">平台</span>
              <select
                className="formSelect"
                value={customPlatform ? '__custom__' : form.platform ?? 'standalone'}
                onChange={(event) => {
                  const value = event.target.value
                  if (value === '__custom__') {
                    setCustomPlatform(true)
                    setLocalError(null)
                    return
                  }
                  setCustomPlatform(false)
                  patch({ platform: value as PlatformId })
                }}
              >
                {platformChoices.map((choice) => (
                  <option key={choice.value} value={choice.value}>
                    {choice.label}
                  </option>
                ))}
                <option value="__custom__">＋ 新建自定义平台…</option>
              </select>
            </label>
            {customPlatform ? (
              <>
                <label className="formField">
                  <span className="formLabel">新平台名称</span>
                  <input
                    className="formInput"
                    value={customName}
                    maxLength={60}
                    placeholder="例如：Steam"
                    onChange={(event) => setCustomName(event.target.value)}
                  />
                </label>
                <label className="formField formFieldWide">
                  <span className="formLabel">平台启动路径（可稍后填写）</span>
                  <input
                    className="formInput"
                    value={customTarget}
                    placeholder="可留空，之后在平台卡片中编辑"
                    spellCheck={false}
                    onChange={(event) => setCustomTarget(event.target.value)}
                  />
                </label>
              </>
            ) : null}
          </>
        ) : null}

        {scope === 'tool' ? (
          <label className="formField formFieldWide">
            <span className="formLabel">功能描述（一句话，可留空）</span>
            <input
              className="formInput"
              value={form.description}
              maxLength={300}
              placeholder="例如：解压缩"
              onChange={(event) => patch({ description: event.target.value })}
            />
          </label>
        ) : null}

        <label className="formField formFieldWide">
          <span className="formLabel">
            {scope === 'game' ? '描述（一句话，可留空）' : '备注（可留空）'}
          </span>
          <input
            className="formInput"
            value={form.note}
            maxLength={500}
            placeholder={scope === 'game' ? '例如：二战背景的硬核大战略游戏' : ''}
            onChange={(event) => patch({ note: event.target.value })}
          />
        </label>

        <div className="formField formFieldWide">
          <label className="formRowInline">
            <input
              type="checkbox"
              checked={form.enabled}
              onChange={(event) => patch({ enabled: event.target.checked })}
            />
            启用该条目
          </label>
        </div>
      </div>

      <div className="formActions">
        <Button variant="ghost" size="sm" disabled={saving} onClick={onCancel}>
          取消
        </Button>
        <Button size="sm" disabled={saving || creatingPlatform} onClick={() => void submit()}>
          {saving ? '保存中…' : '保存'}
        </Button>
      </div>
    </Card>
  )
}
