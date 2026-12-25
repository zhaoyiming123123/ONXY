# 核心组件规范（Do & Don't）

> **版本**：v0.2 · **状态**：开发期参考规范
> **来源**：`VISUAL_DESIGN.md` v0.2 + `design/tokens/`
> **性质**：这是**样式基础与代码级约束**，不是界面实现，也不代表已开始开发。

所有示例使用 `design/tokens/tokens.css` 中的 CSS Variables。组件尺寸遵循 4px 基准。

---

## 1. Button（按钮）

### 1.1 变体

| 变体 | 用途 | 视觉 |
| --- | --- | --- |
| Primary | 每个区域最多一个主操作 | 冰蓝底 + 深色文字 |
| Secondary | 常规操作 | 卡片底 + 边框 |
| Ghost | 低频、工具栏操作 | 透明底，悬停显示底色 |

默认高度 36px，紧凑场景 32px，水平内边距 16px，圆角 `--radius-md`。

### ✅ Do

```html
<button class="btn btn-primary">打开网络设置</button>

<style>
  .btn {
    height: 36px;
    padding: 0 var(--space-4);
    border-radius: var(--radius-md);
    border: var(--border-width) solid transparent;
    font-family: var(--font-sans);
    font-size: var(--text-base);
    font-weight: var(--font-medium);
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    cursor: pointer;
    transition:
      background-color var(--duration-fast) var(--ease-standard),
      border-color var(--duration-fast) var(--ease-standard),
      color var(--duration-fast) var(--ease-standard);
  }

  .btn-primary {
    background: var(--color-accent-default);
    color: var(--color-accent-on-accent); /* 深色文字，保证对比度 */
  }

  .btn-primary:hover {
    background: var(--color-accent-hover);
  }

  .btn-primary:active {
    background: var(--color-accent-active);
    transform: scale(0.98);
  }

  .btn:focus-visible {
    outline: var(--border-width-focus) solid var(--color-border-focus);
    outline-offset: 2px;
  }

  .btn:disabled {
    opacity: var(--opacity-disabled);
    cursor: not-allowed;
  }
</style>
```

### ❌ Don't

```css
/* 1. 冰蓝底上用白色文字：对比度不足 */
.btn-primary {
  background: var(--color-accent-default);
  color: #ffffff;
}

/* 2. 发光按钮：廉价感来源 */
.btn-primary {
  box-shadow: 0 0 20px var(--color-accent-default);
}

/* 3. 每个按钮都用强调色，导致没有主次 */
.btn {
  background: var(--color-accent-default);
}

/* 4. 移除焦点环 */
.btn:focus {
  outline: none;
}
```

**规则**：
- 一个视觉区域内最多一个 Primary。
- 悬停只改变底色/边框，不加光晕、不做位移。
- 按下可有 ≤ 0.02 的缩放，不做弹跳。
- 文字必须使用 `--color-accent-on-accent`，不要用白色。

---

## 2. Card（卡片）

### 2.1 类型

| 类型 | 用途 | 交互 |
| --- | --- | --- |
| Info Card | 只读信息展示 | 无悬停态 |
| Action Card | 可点击的入口 | 悬停变底色，整卡可聚焦 |

内边距 16px，卡片间距 12–16px，圆角 `--radius-md`，边框 1px。

### ✅ Do

```html
<section class="card card-info">
  <h3 class="card-title">CPU</h3>
  <p class="card-value">—</p>
  <span class="badge badge-pending">待实现</span>
</section>

<style>
  .card {
    background: var(--color-bg-card);
    border: var(--border-width) solid var(--color-border-default);
    border-radius: var(--radius-md);
    padding: var(--space-4);
    box-shadow: var(--shadow-card);
  }

  .action-card {
    cursor: pointer;
    transition: background-color var(--duration-fast) var(--ease-standard),
                border-color var(--duration-fast) var(--ease-standard);
  }

  .action-card:hover {
    background: var(--color-bg-card-hover);
    border-color: var(--color-border-strong);
  }

  .action-card:focus-visible {
    outline: var(--border-width-focus) solid var(--color-border-focus);
    outline-offset: 2px;
  }

  .card-title {
    font-size: var(--text-lg);
    font-weight: var(--font-semibold);
    line-height: var(--leading-tight);
    margin: 0 0 var(--space-2);
  }
</style>
```

### ❌ Don't

```css
/* 1. 大阴影 + 发光：像游戏外设驱动面板 */
.card {
  box-shadow: 0 0 30px rgba(91, 200, 240, 0.35);
}

/* 2. 渐变描边：与克制的视觉方向冲突 */
.card {
  border: 1px solid transparent;
  background: linear-gradient(#23272b, #23272b) padding-box,
              linear-gradient(135deg, #5bc8f0, #ff00ff) border-box;
}

/* 3. 悬停大幅上浮，信息密集时会晃动 */
.card:hover {
  transform: translateY(-6px);
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.6);
}

/* 4. 信息卡片也加悬停态，暗示可点击却没有行为 */
.info-card:hover {
  background: var(--color-bg-card-hover);
}
```

**规则**：
- 阴影只用于表达层级，`--shadow-card` 已是上限。
- 只有真正可点击的卡片才有悬停态。
- 卡片内不再嵌套带阴影的卡片；用间距和分隔线表达层级。

---

## 3. Navigation Item（导航项）

### ✅ Do

```html
<nav class="nav">
  <a class="nav-item is-active" href="#hardware" aria-current="page">
    <span class="nav-icon" aria-hidden="true"><!-- 统一线性图标 --></span>
    <span class="nav-label">硬件</span>
  </a>
  <a class="nav-item" href="#network">
    <span class="nav-icon" aria-hidden="true"></span>
    <span class="nav-label">网络</span>
  </a>
</nav>

<style>
  .nav-item {
    position: relative;
    display: flex;
    align-items: center;
    gap: var(--space-3);
    height: 40px;
    padding: 0 var(--space-4);
    border-radius: var(--radius-md);
    color: var(--color-text-secondary);
    text-decoration: none;
    transition: background-color var(--duration-fast) var(--ease-standard),
                color var(--duration-fast) var(--ease-standard);
  }

  .nav-item:hover {
    background: var(--color-bg-card);
    color: var(--color-text-primary);
  }

  .nav-item.is-active {
    background: var(--color-accent-subtle);
    color: var(--color-text-primary);
  }

  .nav-item.is-active::before {
    content: "";
    position: absolute;
    left: 0;
    top: 8px;
    bottom: 8px;
    width: 2px;
    border-radius: var(--radius-full);
    background: var(--color-accent-default);
  }
</style>
```

### ❌ Don't

```css
/* 1. 整个导航项铺满强调色 */
.nav-item.is-active {
  background: var(--color-accent-default);
  color: #fff;
}

/* 2. 图标用彩色 emoji 混排 */
.nav-icon { font-size: 20px; } /* 🎮 🌐 🔒 风格不一 */

/* 3. 持续发光的激活项 */
.nav-item.is-active {
  box-shadow: 0 0 12px var(--color-accent-default);
  animation: pulse 2s infinite;
}
```

**规则**：
- 激活态 = 弱底色 + 2px 冰蓝指示条 + 主文本色，不用满色块。
- 十个模块图标统一线性风格、统一描边粗细。
- 导航项高度 ≥ 36px，保证点击命中。

---

## 4. Metric / Stat（指标）

### ✅ Do

```html
<div class="metric">
  <span class="metric-label">内存占用</span>
  <span class="metric-value">12.4 <span class="metric-unit">GB</span></span>
  <span class="metric-hint">共 32 GB</span>
</div>

<style>
  .metric { display: flex; flex-direction: column; gap: var(--space-1); }

  .metric-label {
    font-size: var(--text-xs);
    color: var(--color-text-secondary);
  }

  .metric-value {
    font-size: var(--text-3xl);
    font-weight: var(--font-semibold);
    line-height: var(--leading-tight);
    color: var(--color-text-primary);
    font-variant-numeric: tabular-nums; /* 数值变化时不抖动 */
  }

  .metric-unit {
    font-size: var(--text-base);
    font-weight: var(--font-regular);
    color: var(--color-text-secondary);
  }

  .metric-hint {
    font-size: var(--text-xs);
    color: var(--color-text-secondary);
  }
</style>
```

### ❌ Don't

```html
<!-- 1. 假数据冒充真实状态 -->
<div class="metric-value">42%</div>

<!-- 2. 数据拿不到时显示 0 -->
<div class="metric-value">0 °C</div>
```

```css
/* 3. 每个数字都用强调色，重点消失 */
.metric-value { color: var(--color-accent-default); }

/* 4. 每次刷新都做数字滚动动画 */
.metric-value { animation: count-up 1s ease-out; }
```

**规则**：
- 数值必须来自真实接口；拿不到时显示 `—`，并加「待实现」标记。
- 数值使用等宽数字（`tabular-nums`），避免刷新时抖动。
- 强调色只用于**需要关注**的指标（如异常温度），不用于所有数字。
- 单位字号小于数值，颜色用次要文本。

---

## 5. Status Indicator（状态指示）

### ✅ Do

```html
<span class="status status-ok">
  <span class="status-dot" aria-hidden="true"></span>
  运行中
</span>

<style>
  .status {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--text-xs);
    color: var(--color-text-secondary);
  }

  .status-dot {
    width: 8px;
    height: 8px;
    border-radius: var(--radius-full);
    background: var(--color-status-ok);
  }

  .status-warn .status-dot { background: var(--color-status-warn); }
  .status-error .status-dot { background: var(--color-status-error); }
</style>
```

### ❌ Don't

```html
<!-- 1. 只靠颜色区分状态，色弱用户无法判断 -->
<span class="status-dot" style="background:#4caf7d"></span>

<!-- 2. 无限脉冲，长期使用产生干扰 -->
<span class="status-dot pulse"></span>
```

```css
.status-dot {
  box-shadow: 0 0 10px currentColor;
  animation: pulse 1.5s infinite;
}
```

**规则**：
- 颜色 + 文本（或图标）双重表达，不单靠颜色。
- 只有「正在变化」的瞬时状态才允许动画；稳态不加脉冲。
- 状态点直径 6–8px，不发光。

---

## 6. Empty / Pending State（空态与待实现态）

### ✅ Do

```html
<div class="empty-state">
  <span class="empty-title">温度数据</span>
  <span class="empty-desc">当前环境无法读取，后续将通过 MSI Afterburner 提供。</span>
  <span class="badge badge-pending">待实现</span>
</div>

<style>
  .empty-state {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-4);
    border: 1px dashed var(--color-border-default);
    border-radius: var(--radius-md);
    color: var(--color-text-secondary);
  }

  .badge-pending {
    align-self: flex-start;
    padding: 2px var(--space-2);
    border-radius: var(--radius-sm);
    background: var(--color-accent-subtle);
    color: var(--color-accent-default);
    font-size: var(--text-xs);
  }
</style>
```

### ❌ Don't

```html
<!-- 1. 用假数据填充空态 -->
<span>CPU 温度：45°C</span>

<!-- 2. 只显示一个 0，不解释 -->
<span>0</span>
```

**规则**：
- 「待实现」必须明确写出，并说明原因或后续来源。
- 空态不使用红色，避免被误读为错误。
- 不使用假数据、不使用随机数占位。

---

## 7. Inline Feedback（操作反馈）

### ✅ Do

```html
<div class="feedback feedback-error" role="alert">
  无法启动 MSI Afterburner：未找到可执行文件。
  <button class="feedback-action" type="button">查看配置路径</button>
</div>

<style>
  .feedback {
    display: flex;
    align-items: baseline;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-md);
    border: var(--border-width) solid var(--color-border-default);
    background: var(--color-bg-card);
    font-size: var(--text-base);
  }

  .feedback-error {
    border-color: rgba(224, 90, 90, 0.45);
    color: var(--color-text-primary);
  }

  .feedback-error::before {
    content: "";
    width: 6px;
    height: 6px;
    border-radius: var(--radius-full);
    background: var(--color-status-error);
  }

  .feedback-action {
    margin-left: auto;
    background: none;
    border: 0;
    color: var(--color-accent-default);
    cursor: pointer;
  }
</style>
```

### ❌ Don't

```js
// 1. 每个错误都弹系统对话框，打断操作
alert('启动失败');

// 2. 用红色表示成功
showToast('已启动', { color: 'red' });

// 3. 错误信息只写「失败」，没有原因与下一步
showToast('操作失败');
```

**规则**：
- 非阻塞错误用行内反馈；只有需要用户确认的破坏性操作才用模态框。
- 文案必须包含「发生了什么 + 可能原因 + 下一步」。
- 成功用 `status-ok` 或中性色，不用红色。

---

## 8. 全局可访问性与交互约束

| 约束 | 要求 |
| --- | --- |
| 焦点可见 | 所有可交互元素必须有 `:focus-visible` 环，禁止 `outline: none` |
| 点击区域 | 桌面端最小 32×32px，主操作建议 36px 高 |
| 对比度 | 正文使用 `text-primary`；`text-muted` 只用于禁用/占位 |
| 色觉 | 状态不能只靠颜色，必须配合文本或图标 |
| 动效 | 遵循 `prefers-reduced-motion`；不做无限循环装饰动画 |
| 文案 | 动作使用动词开头；错误说明原因与下一步 |
| 数据 | 不显示假数据；不可用显示 `—` + 「待实现」 |

---

## 9. 组件与 Token 的对应关系

| 组件 | 主要 Token |
| --- | --- |
| Button | `accent.*`、`text.inverse`、`radius.md`、`motion.fast` |
| Card | `bg.card`、`bg.cardHover`、`border.default`、`shadow.card`、`space.4` |
| Nav | `accent.subtle`、`accent.default`、`text.secondary`、`text.primary` |
| Metric | `text.3xl`、`text.xs`、`text.secondary`、`font.semibold` |
| Status | `status.*`、`text.xs` |
| Pending | `border.default`（dashed）、`accent.subtle`、`accent.default` |
| Feedback | `bg.card`、`status.error`、`radius.md`、`space.3/4` |

> 修改任何 Token 前，先更新 `design-tokens.json`，再同步 `tokens.css`、`tailwind.config.js`、`tailwind.v4-theme.css`，并在 `docs/DECISION_LOG.md` 记录。
