import { useState, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import styles from './AiMarkdown.module.css'

/*! Lucian UX/UI Prompt #452 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#452
 * Markdown + KaTeX renderer; ported structure follows the AI prompt box workspace. */

function renderMath(expression: string, displayMode: boolean, key: string): ReactNode {
  try {
    const html = katex.renderToString(expression.trim(), {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      trust: false
    })
    return (
      <span
        key={key}
        className={displayMode ? styles.mathBlock : styles.mathInline}
        dangerouslySetInnerHTML={{ __html: html }}
      />
    )
  } catch {
    return (
      <code key={key} className={styles.inlineCode}>
        {displayMode ? `$$${expression}$$` : `$${expression}$`}
      </code>
    )
  }
}

/**
 * 轻量 Markdown 渲染器：只生成 React 节点，不使用 dangerouslySetInnerHTML。
 * 支持标题、段落、粗体/斜体、行内代码、围栏代码块、无序/有序列表、
 * 引用、分隔线和基础表格；不支持原始 HTML。
 */

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = []
  const pattern =
    /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\(.+?\\\)|\$[^$\n]+?\$|\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  let index = 0

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    const key = `${keyPrefix}-inline-${index}`
    index += 1

    if (token.startsWith('$$') && token.endsWith('$$')) {
      nodes.push(renderMath(token.slice(2, -2), true, key))
    } else if (token.startsWith('\\[') && token.endsWith('\\]')) {
      nodes.push(renderMath(token.slice(2, -2), true, key))
    } else if (token.startsWith('\\(') && token.endsWith('\\)')) {
      nodes.push(renderMath(token.slice(2, -2), false, key))
    } else if (token.startsWith('$') && token.endsWith('$') && token.length >= 3) {
      nodes.push(renderMath(token.slice(1, -1), false, key))
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={key}>{token.slice(2, -2)}</strong>)
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(<code key={key} className={styles.inlineCode}>{token.slice(1, -1)}</code>)
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>)
    } else {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token)
      if (link) {
        nodes.push(
          <span key={key} className={styles.link} title={link[2]}>
            {link[1]}
          </span>
        )
      } else {
        nodes.push(token)
      }
    }
    lastIndex = pattern.lastIndex
  }

  if (lastIndex < text.length) nodes.push(text.slice(lastIndex))
  return nodes
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false)

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1200)
    } catch {
      // 剪贴板不可用时不影响阅读。
    }
  }

  return (
    <div className={styles.codeBlock}>
      <div className={styles.codeHead}>
        <span>{language || 'text'}</span>
        <button type="button" className={styles.copyButton} onClick={() => void copy()}>
          {copied ? <Check size={13} strokeWidth={1.8} /> : <Copy size={13} strokeWidth={1.8} />}
          {copied ? '已复制' : '复制'}
        </button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  )
}

function isTableSeparator(line: string): boolean {
  const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|')
  return cells.length > 1 && cells.every((cell) => /^\s*:?-{3,}:?\s*$/.test(cell))
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim())
}

export function AiMarkdown({ text }: { text: string }) {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: ReactNode[] = []
  let index = 0

  while (index < lines.length) {
    const line = lines[index]
    const trimmed = line.trim()

    if (!trimmed) {
      index += 1
      continue
    }

    if (trimmed.startsWith('$$')) {
      const sameLine = /^\$\$([\s\S]+?)\$\$$/.exec(trimmed)
      if (sameLine) {
        blocks.push(renderMath(sameLine[1], true, `math-${index}`))
        index += 1
        continue
      }
      const expression: string[] = []
      index += 1
      while (index < lines.length && !lines[index].trim().endsWith('$$')) {
        expression.push(lines[index])
        index += 1
      }
      if (index < lines.length) {
        expression.push(lines[index].trim().replace(/\$\$$/, ''))
        index += 1
      }
      blocks.push(renderMath(expression.join('\n'), true, `math-${index}`))
      continue
    }

    if (trimmed === '\\[' || (trimmed.startsWith('\\[') && !trimmed.endsWith('\\]'))) {
      const expression: string[] = []
      if (trimmed.length > 2) expression.push(trimmed.slice(2))
      index += 1
      while (index < lines.length && !lines[index].trim().endsWith('\\]')) {
        expression.push(lines[index])
        index += 1
      }
      if (index < lines.length) {
        expression.push(lines[index].trim().replace(/\\\]$/, ''))
        index += 1
      }
      blocks.push(renderMath(expression.join('\n'), true, `math-${index}`))
      continue
    }

    const fence = /^```([\w-]*)\s*$/.exec(trimmed)
    if (fence) {
      const language = fence[1] ?? ''
      const codeLines: string[] = []
      index += 1
      while (index < lines.length && !/^```\s*$/.test(lines[index].trim())) {
        codeLines.push(lines[index])
        index += 1
      }
      index += 1
      blocks.push(
        <CodeBlock key={`code-${index}`} language={language} code={codeLines.join('\n')} />
      )
      continue
    }

    const heading = /^(#{1,4})\s+(.*)$/.exec(trimmed)
    if (heading) {
      const level = heading[1].length
      const content = renderInline(heading[2], `h-${index}`)
      if (level === 1) blocks.push(<h3 key={`h-${index}`} className={styles.h1}>{content}</h3>)
      else if (level === 2) blocks.push(<h4 key={`h-${index}`} className={styles.h2}>{content}</h4>)
      else blocks.push(<h5 key={`h-${index}`} className={styles.h3}>{content}</h5>)
      index += 1
      continue
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${index}`} className={styles.hr} />)
      index += 1
      continue
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (index < lines.length && lines[index].trim().startsWith('>')) {
        quoteLines.push(lines[index].trim().replace(/^>\s?/, ''))
        index += 1
      }
      blocks.push(
        <blockquote key={`quote-${index}`} className={styles.quote}>
          {renderInline(quoteLines.join(' '), `quote-${index}`)}
        </blockquote>
      )
      continue
    }

    if (
      line.includes('|') &&
      index + 1 < lines.length &&
      isTableSeparator(lines[index + 1])
    ) {
      const header = splitTableRow(line)
      const rows: string[][] = []
      index += 2
      while (index < lines.length && lines[index].includes('|') && lines[index].trim()) {
        rows.push(splitTableRow(lines[index]))
        index += 1
      }
      blocks.push(
        <div key={`table-${index}`} className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                {header.map((cell, cellIndex) => (
                  <th key={`th-${cellIndex}`}>{renderInline(cell, `th-${index}-${cellIndex}`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={`tr-${rowIndex}`}>
                  {row.map((cell, cellIndex) => (
                    <td key={`td-${cellIndex}`}>
                      {renderInline(cell, `td-${index}-${rowIndex}-${cellIndex}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
      continue
    }

    const unordered = /^\s*[-*+]\s+(.*)$/
    if (unordered.test(line)) {
      const items: string[] = []
      while (index < lines.length && unordered.test(lines[index])) {
        const item = unordered.exec(lines[index])
        if (item) items.push(item[1])
        index += 1
      }
      blocks.push(
        <ul key={`ul-${index}`} className={styles.list}>
          {items.map((item, itemIndex) => (
            <li key={`li-${itemIndex}`}>{renderInline(item, `ul-${index}-${itemIndex}`)}</li>
          ))}
        </ul>
      )
      continue
    }

    const ordered = /^\s*\d+[.)]\s+(.*)$/
    if (ordered.test(line)) {
      const items: string[] = []
      while (index < lines.length && ordered.test(lines[index])) {
        const item = ordered.exec(lines[index])
        if (item) items.push(item[1])
        index += 1
      }
      blocks.push(
        <ol key={`ol-${index}`} className={styles.list}>
          {items.map((item, itemIndex) => (
            <li key={`li-${itemIndex}`}>{renderInline(item, `ol-${index}-${itemIndex}`)}</li>
          ))}
        </ol>
      )
      continue
    }

    const paragraph: string[] = []
    while (index < lines.length) {
      const current = lines[index]
      const currentTrimmed = current.trim()
      if (!currentTrimmed) break
      if (/^```/.test(currentTrimmed)) break
      if (currentTrimmed.startsWith('$$') || currentTrimmed.startsWith('\\[')) break
      if (/^(#{1,4})\s+/.test(currentTrimmed)) break
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(currentTrimmed)) break
      if (currentTrimmed.startsWith('>')) break
      if (
        current.includes('|') &&
        index + 1 < lines.length &&
        isTableSeparator(lines[index + 1])
      ) {
        break
      }
      if (/^\s*[-*+]\s+/.test(current) || /^\s*\d+[.)]\s+/.test(current)) break
      paragraph.push(current)
      index += 1
    }

    if (paragraph.length > 0) {
      blocks.push(
        <p key={`p-${index}`} className={styles.paragraph}>
          {renderInline(paragraph.join('\n'), `p-${index}`)}
        </p>
      )
    } else {
      index += 1
    }
  }

  return <div className={styles.markdown}>{blocks}</div>
}
