$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

try {
    $os = Get-CimInstance Win32_OperatingSystem
    $plan = Get-CimInstance -Namespace 'root\cimv2\power' -ClassName Win32_PowerPlan -ErrorAction SilentlyContinue |
        Where-Object { $_.IsActive } |
        Select-Object -First 1

    $uptime = (Get-Date) - $os.LastBootUpTime

    $result = [ordered]@{
        caption       = [string]$os.Caption
        version       = [string]$os.Version
        build         = [string]$os.BuildNumber
        arch          = [string]$os.OSArchitecture
        hostname      = [string]$os.CSName
        uptimeSeconds = [int]$uptime.TotalSeconds
        lastBoot      = $os.LastBootUpTime.ToString('o')
        powerPlan     = if ($plan) { [string]$plan.ElementName } else { $null }
    }

    $result | ConvertTo-Json -Compress
} catch {
    [ordered]@{ error = $_.Exception.Message } | ConvertTo-Json -Compress
    exit 1
}
