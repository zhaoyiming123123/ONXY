$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

try {
    $firewall = @(
        Get-NetFirewallProfile -ErrorAction SilentlyContinue |
            ForEach-Object {
                [pscustomobject]@{
                    name       = [string]$_.Name
                    enabled    = [bool]$_.Enabled
                    inbound    = [string]$_.DefaultInboundAction
                    outbound   = [string]$_.DefaultOutboundAction
                }
            }
    )

    $defender = $null
    $mp = Get-MpComputerStatus -ErrorAction SilentlyContinue
    if ($mp) {
        $defender = [pscustomobject]@{
            antivirusEnabled = if ($null -ne $mp.AntivirusEnabled) { [bool]$mp.AntivirusEnabled } else { $null }
            realTimeProtectionEnabled = if ($null -ne $mp.RealTimeProtectionEnabled) { [bool]$mp.RealTimeProtectionEnabled } else { $null }
            signatureVersion = if ($mp.AntivirusSignatureVersion) { [string]$mp.AntivirusSignatureVersion } else { $null }
            signatureUpdatedAt = if ($mp.AntivirusSignatureLastUpdated) { $mp.AntivirusSignatureLastUpdated.ToString('o') } else { $null }
            tamperProtected = if ($null -ne $mp.IsTamperProtected) { [bool]$mp.IsTamperProtected } else { $null }
        }
    }

    $avProducts = @(
        Get-CimInstance -Namespace 'root\SecurityCenter2' -ClassName AntiVirusProduct -ErrorAction SilentlyContinue |
            ForEach-Object {
                [pscustomobject]@{
                    name  = [string]$_.displayName
                    state = [string]$_.productState
                    path  = if ($_.pathToSignedProductExe) { [string]$_.pathToSignedProductExe } else { $null }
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
                $_.DisplayName -like '*Tencent PC Manager*' -or
                $_.DisplayIcon -like '*QQPCMgr*'
            } |
            Select-Object -First 1

        if ($entry -and $entry.DisplayIcon) {
            $icon = ([string]$entry.DisplayIcon).Trim().Trim('"')
            $match = [regex]::Match($icon, '^(.+?\.exe)(,.*)?$')
            if ($match.Success) { $tencentPath = $match.Groups[1].Value }
            if ($tencentPath) { break }
        }
    }

    $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(
        [Security.Principal.WindowsBuiltInRole]::Administrator
    )

    [ordered]@{
        firewall    = $firewall
        defender    = $defender
        avProducts  = $avProducts
        tencentPath = $tencentPath
        isAdmin     = $isAdmin
    } | ConvertTo-Json -Depth 5 -Compress
} catch {
    [ordered]@{ error = $_.Exception.Message } | ConvertTo-Json -Compress
    exit 1
}
