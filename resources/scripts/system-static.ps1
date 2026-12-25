$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

function Clean([object]$value) {
    if ($null -eq $value) { return $null }
    $text = ([string]$value).Trim()
    if ($text.Length -eq 0) { return $null }
    return $text
}

# Read-only Windows version registry lookup, replacing the Win32_OperatingSystem WMI query.
try {
    $currentVersion = Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion' -ErrorAction Stop

    $build = $null
    if ($currentVersion.CurrentBuild) {
        $build = ([string]$currentVersion.CurrentBuild).Trim()
        if ($null -ne $currentVersion.UBR) {
            $build = "$build.$([string]$currentVersion.UBR)"
        }
    }

    [ordered]@{
        productName = (Clean $currentVersion.ProductName)
        version     = (Clean $currentVersion.DisplayVersion)
        build       = (Clean $build)
    } | ConvertTo-Json -Compress
} catch {
    [ordered]@{ error = $_.Exception.Message } | ConvertTo-Json -Compress
    exit 1
}
