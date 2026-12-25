# ONXY

ONXY 是一个面向 Windows 10/11 的桌面控制中心。它把硬件、网络、游戏、工具、文件、存储、AI、服务器、安全、系统和设置收拢到一个深色、低干扰的桌面窗口中，优先调用系统已有能力，不重复实现已有软件。

> 开源版默认不包含任何本机工具、游戏、平台路径、方案配置或个人信息。首次启动时条目库为空，需要用户自行添加条目或扫描工作目录。

## 功能

- **硬件 / 网络 / 安全 / 系统 / 存储**：只读系统信息展示，默认手动刷新，也可在设置中按页面开启自动刷新。
- **游戏**：平台启动器、独立游戏、启动链、自定义背景、游戏文件夹、网络适配器断网/恢复。
- **工具**：工具库的添加、编辑、删除、启动、搜索与分类；支持工作目录手动扫描候选工具。
- **文件**：最近文件、文档、音乐、书架、缩略图与系统图标缓存。
- **AI**：连接本机 Ollama 的对话工作空间，支持 Markdown、KaTeX 数学公式、文件附件、历史对话与联网搜索。
- **服务器**：WSL / Docker / 容器 / Cockpit 一键启动与状态展示，支持已配置和已发现模块状态。
- **设置**：壁纸与亮度、每个页面的刷新方式、开屏动画播放方式、界面主题。

## 环境要求

- Windows 10 / 11 x64
- Node.js >= 22
- npm 10+
- 可选：本机安装的 Ollama（AI 功能需要）
- 可选：WSL2、Docker Desktop（服务器页相关功能需要）
- 部分网络适配器断网/恢复操作会触发 Windows UAC 管理员授权

## 安装与运行

```bash
npm install
npm run dev
```

`npm install` 的 `postinstall` 会检查并下载 Electron 二进制文件。如果下载缓慢，可以在当前 shell 设置缓存目录：

```bash
# Windows PowerShell
$env:ELECTRON_CACHE="$PWD/.electron-cache"
$env:ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/"
npm install --cache .npm-cache
```

其他命令：

```bash
npm run typecheck    # TypeScript 类型检查
npm test             # 单元测试
npm run build        # 构建主进程、预加载与渲染层
npm run dist:dir     # 生成 dist/win-unpacked/ONXY.exe
npm run dist:win     # 生成 NSIS 安装包
```

## 首次启动与本地数据

- 用户数据保存在 `%APPDATA%\nenux`（内部标识保持 `nenux`，用于兼容旧数据与自动迁移）。
- 首次启动会播放一次 ONXY 开屏动画；之后可在「设置 → 开屏动画」改为「每次启动播放」或手动重播。
- 游戏/工具条目默认不预置，使用「添加游戏」「新增工具」或工作目录扫描创建。
- 旧版本用户数据不会因为显示名或可执行文件名变化而丢失；可执行文件名为 `ONXY.exe`，数据目录仍为 `%APPDATA%\nenux`。
- 如需清空本地数据，退出程序后删除 `%APPDATA%\nenux` 即可（会永久移除条目、设置、AI 历史和缓存）。

## 配置文件与可选路径

配置文件位于 `%APPDATA%\nenux\settings.json`。常用可选配置：

- `ai.ollamaPath`：Ollama 可执行文件路径。留空时会自动从 `PATH` 中的 `ollama` 查找；也可以手动填写本机路径。
- `ai.model`：默认使用的 Ollama 模型，默认 `qwen2.5:0.5b`。
- `files.recentLimit`：最近文件显示数量，范围 1–50，默认 8。
- `appearance.backgroundImage` / `appearance.backgroundBrightness`：壁纸与亮度（AI 页面不显示壁纸）。
- `appearance.splashMode`：`once` 或 `always`。
- `refresh.modes`：各页面刷新方式（`manual` / `auto`）。

工作目录扫描默认扫描 `%USERPROFILE%\Work`，也可以启动前设置环境变量 `ONXY_WORK_ROOT` 指向自己的工具目录。扫描结果必须由用户确认后才会写入条目库。

## 数据与安全

- 所有文件系统访问、进程启动和 PowerShell 探测都在 Electron 主进程中完成；渲染层通过受限 `window.nenux` API 调用。
- 不包含遥测、统计上报或后台自动上传。
- AI 对话默认连接本机 Ollama；只有用户开启「联网」后才请求联网搜索，搜索失败会明确提示，不伪造结果。
- 网络适配器控制只针对用户明确选择的单个适配器，操作前需要确认，不使用停止网络服务等方式。
- 文件图标/缩略图、条目、内置设置均保存在本机用户目录。

## 项目结构

```text
src/main/        Electron 主进程与系统能力
src/preload/     受限 IPC 桥接
src/renderer/    React 界面、样式与静态资源
src/shared/      IPC 通道、API 类型与共享类型
resources/       运行时 PowerShell 脚本
build/           应用图标与构建资源
design/          Design Token 与组件规范
scripts/         构建辅助脚本
tests/           单元测试
```

## 第三方依赖

主要依赖及其许可证见 `THIRD_PARTY_NOTICES.md` 与各依赖包自带的 LICENSE 文件。安装依赖后请遵守各上游项目的许可证。

## 许可证

本项目以 [MIT License](LICENSE) 开源。
