# Design Tokens

> 版本 v0.2 · 来源 `VISUAL_DESIGN.md` v0.2

## 单一事实来源

**`design-tokens.json`**（DTCG 格式）是唯一事实来源。

以下文件均为转译产物，修改 Token 时必须同步：

| 文件 | 目标格式 | 说明 |
| --- | --- | --- |
| `tokens.css` | CSS Custom Properties | 原生 CSS / 任意框架可用 |
| `tailwind.config.js` | Tailwind CSS v3 | `theme.extend` 映射 |
| `tailwind.v4-theme.css` | Tailwind CSS v4 | `@theme` 块 |

## 同步流程

1. 修改 `design-tokens.json`。
2. 同步上述三个产物。
3. 若变化影响视觉原则，在 `docs/DECISION_LOG.md` 记录。
4. 当前技术栈（D-020）不使用 Tailwind；`tailwind.config.js` 与 `tailwind.v4-theme.css` 仅作为保留产物，不进入运行时或构建流程。

## 命名约定

- CSS 变量：`--{类别}-{语义}-{状态}`，例如 `--color-accent-hover`。
- Tailwind：语义化命名，例如 `bg-card`、`text-secondary`、`border-focus`。
- 不使用纯色名（如 `blue-500`）作为业务代码中的颜色引用。

## 主题预设（2026-11-01 UI 补丁）

- 4 套主题：`ice`（默认）、`emerald`、`violet`、`amber`。
- 源数据：`design-tokens.json` 的 `theme` 组。
- 运行时：`src/renderer/src/styles/tokens.css` 的 `[data-theme='...']` 覆盖块；设计副本在 `design/tokens/tokens.css`。
- 主题只覆盖强调色、聚焦环、状态信息色、光晕与渐变；背景、文本与状态色保持不变。
- Tailwind 产物仍为保留文件，不参与主题切换。

## 注意

- `VISUAL_DESIGN.md` 中的数值为**提案值**，Token 已按提案值落地；最终精修需用户确认（D-016）。
- `--color-text-muted` 对比度较低，仅用于占位/禁用/非关键说明，不得用于正文。
