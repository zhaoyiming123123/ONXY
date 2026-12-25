$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

# Resolve the Tencent PC Manager executable from the uninstall registry.
# Only the entry path is read; no protection state is queried.
try {
    $roots = @(
        'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
    )

    $entry = $null
    foreach ($root in $roots) {
        $entry = Get-ItemProperty -Path $root -ErrorAction SilentlyContinue |
            Where-Object {
                $_.DisplayIcon -like '*QQPCMgr*' -or
                $_.DisplayName -like '*Tencent PC Manager*'
            } |
            Select-Object -First 1
        if ($entry) { break }
    }

    $tencentPath = $null
    if ($entry -and $entry.DisplayIcon) {
        $icon = ([string]$entry.DisplayIcon).Trim().Trim('"')
        $match = [regex]::Match($icon, '^(.+?\.exe)(,.*)?$')
        if ($match.Success) { $tencentPath = $match.Groups[1].Value }
    }

    [ordered]@{ tencentPath = $tencentPath } | ConvertTo-Json -Compress
} catch {
    [ordered]@{ error = $_.Exception.Message } | ConvertTo-Json -Compress
    exit 1
}
