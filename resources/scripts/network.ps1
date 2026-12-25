$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

try {
    $vpnPattern = '(?i)(TAP|TUN|WireGuard|OpenVPN|Tailscale|ZeroTier|Clash|Mihomo|v2ray|Xray|VPN|Lvcha|Wintun)'

    $adapters = @(
        Get-NetAdapter -ErrorAction SilentlyContinue |
            Where-Object { $_.Status -ne 'Disabled' } |
            ForEach-Object {
                $label = "$($_.Name) $($_.InterfaceDescription)"
                [pscustomobject]@{
                    name        = [string]$_.Name
                    description = [string]$_.InterfaceDescription
                    status      = [string]$_.Status
                    linkSpeed   = [string]$_.LinkSpeed
                    mac         = [string]$_.MacAddress
                    ifIndex     = [int]$_.ifIndex
                    vpnLike     = [bool]($label -match $vpnPattern)
                }
            }
    )

    $connections = @(
        Get-NetConnectionProfile -ErrorAction SilentlyContinue |
            ForEach-Object {
                [pscustomobject]@{
                    name    = [string]$_.Name
                    alias   = [string]$_.InterfaceAlias
                    category = [string]$_.NetworkCategory
                    ipv4    = [string]$_.IPv4Connectivity
                    ipv6    = [string]$_.IPv6Connectivity
                }
            }
    )

    $ipConfigs = @(
        Get-NetIPConfiguration -ErrorAction SilentlyContinue |
            ForEach-Object {
                $ipv4 = @($_.IPv4Address | ForEach-Object { [string]$_.IPAddress })
                $ipv6 = @($_.IPv6Address | ForEach-Object { [string]$_.IPAddress })
                $gateways = @($_.IPv4DefaultGateway | ForEach-Object { [string]$_.NextHop })
                $dns = @()
                foreach ($server in @($_.DNSServer)) {
                    foreach ($address in @($server.ServerAddresses)) {
                        if ($address) { $dns += [string]$address }
                    }
                }

                [pscustomobject]@{
                    alias    = [string]$_.InterfaceAlias
                    ifIndex  = [int]$_.InterfaceIndex
                    ipv4     = $ipv4
                    ipv6     = $ipv6
                    gateways = $gateways
                    dns      = $dns
                }
            }
    )

    $proxy = Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings' -ErrorAction SilentlyContinue
    $proxyInfo = [pscustomobject]@{
        enabled       = [bool]($proxy.ProxyEnable -eq 1)
        server        = if ($proxy.ProxyServer) { [string]$proxy.ProxyServer } else { $null }
        autoConfigUrl = if ($proxy.AutoConfigURL) { [string]$proxy.AutoConfigURL } else { $null }
    }

    $vpnLikeAdapters = @($adapters | Where-Object { $_.vpnLike } | ForEach-Object { $_.name })

    $internetConnection = $connections | Where-Object { $_.ipv4 -eq 'Internet' } | Select-Object -First 1
    $activeAdapter = if ($internetConnection) {
        $internetConnection.alias
    } else {
        $adapters | Where-Object { $_.status -eq 'Up' } | Select-Object -First 1 -ExpandProperty name
    }

    [ordered]@{
        adapters         = $adapters
        connections      = $connections
        ipConfigs        = $ipConfigs
        proxy            = $proxyInfo
        vpnLikeAdapters  = $vpnLikeAdapters
        activeAdapter    = $activeAdapter
    } | ConvertTo-Json -Depth 6 -Compress
} catch {
    [ordered]@{ error = $_.Exception.Message } | ConvertTo-Json -Compress
    exit 1
}
