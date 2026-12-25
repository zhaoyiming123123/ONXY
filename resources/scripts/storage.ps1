$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

try {
    $volumes = @(
        Get-CimInstance Win32_LogicalDisk |
            Where-Object { $_.DriveType -eq 2 -or $_.DriveType -eq 3 } |
            ForEach-Object {
                [pscustomobject]@{
                    letter     = [string]$_.DeviceID
                    label      = [string]$_.VolumeName
                    filesystem = [string]$_.FileSystem
                    totalBytes = [double]$_.Size
                    freeBytes  = [double]$_.FreeSpace
                    driveType  = [int]$_.DriveType
                }
            }
    )

    $tencentPath = $null
    $roots = @(
        'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
    )

    foreach ($root in $roots) {
        $entry = Get-ItemProperty -Path $root -ErrorAction SilentlyContinue |
            Where-Object {
                $_.DisplayName -like '*腾讯电脑管家*' -or
                $_.DisplayName -like '*Tencent PC Manager*' -or
                $_.DisplayIcon -like '*QQPCMgr*'
            } |
            Select-Object -First 1

        if ($entry -and $entry.DisplayIcon) {
            $icon = ([string]$entry.DisplayIcon).Trim().Trim('"')
            $match = [regex]::Match($icon, '^(.+?\.exe)(,.*)?$')
            if ($match.Success) {
                $tencentPath = $match.Groups[1].Value
            }
            if ($tencentPath) { break }
        }
    }

    [ordered]@{
        volumes          = $volumes
        tencentCleanupPath = $tencentPath
    } | ConvertTo-Json -Depth 5 -Compress
} catch {
    [ordered]@{ error = $_.Exception.Message } | ConvertTo-Json -Compress
    exit 1
}
