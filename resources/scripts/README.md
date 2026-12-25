# Runtime scripts

这些脚本由 ONXY 主进程按需调用，打包时通过 `electron-builder.yml` 的 `extraResources` 复制到安装目录的 `resources/scripts`，**不会放进 asar**。

- `system.ps1` / `system-static.ps1`
- `network.ps1`
- `storage.ps1`
- `security.ps1` / `security-static.ps1`
- `hardware-static.ps1`
- `games.ps1`
- `file-icons.ps1`：按扩展名批量提取 Windows jumbo（256px）文件类型图标，由文件模块在首次预览时调用一次，缓存到用户数据目录的 `file-icons/`。
- `network-adapters.ps1`：枚举/禁用/启用指定网络适配器，用于游戏页网络控制；需要管理员权限时由主进程通过 UAC 提权调用。

约定：

- 只读探测脚本不修改系统；`file-icons.ps1` 只写入主进程指定的缓存目录；`network-adapters.ps1` 只操作用户明确确认的适配器。
- 输出 UTF-8 JSON（`ConvertTo-Json -Compress`）。
- 日期统一使用 ISO 8601。
- 不读取 `.env`、密钥、浏览器凭证。
