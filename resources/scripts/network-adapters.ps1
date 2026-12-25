param(
    [ValidateSet('list', 'control')]
    [string]$Action = 'list',
    [string]$RequestPath = '',
    [string]$OutputPath = ''
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$OutputEncoding = [Console]::OutputEncoding

function Test-Elevated {
    try {
        $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
        $principal = New-Object Security.Principal.WindowsPrincipal($identity)
        return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    } catch {
        return $false
    }
}

function Convert-Adapter($adapter) {
    if ($null -eq $adapter) { return $null }
    return [ordered]@{
        name        = [string]$adapter.Name
        description = [string]$adapter.InterfaceDescription
        status      = [string]$adapter.Status
        macAddress  = [string]$adapter.MacAddress
        ifIndex     = [int]$adapter.ifIndex
        physical    = [bool]$adapter.HardwareInterface
        mediaType   = [string]$adapter.MediaType
    }
}

function Write-Result($result) {
    $json = $result | ConvertTo-Json -Depth 6 -Compress
    if ($OutputPath) {
        $encoding = New-Object System.Text.UTF8Encoding($false)
        [System.IO.File]::WriteAllText($OutputPath, $json, $encoding)
    } else {
        Write-Output $json
    }
}

try {
    if ($Action -eq 'list') {
        $adapters = @(Get-NetAdapter | ForEach-Object { Convert-Adapter $_ })
        Write-Result ([ordered]@{
            ok       = $true
            elevated = Test-Elevated
            adapters = $adapters
        })
        exit 0
    }

    if (-not $RequestPath -or -not (Test-Path -LiteralPath $RequestPath)) {
        throw 'Missing adapter control request file'
    }

    $request = Get-Content -LiteralPath $RequestPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $adapterName = [string]$request.adapterName
    $operation = [string]$request.operation

    if ([string]::IsNullOrWhiteSpace($adapterName)) {
        throw 'Adapter name is empty'
    }

    $adapter = Get-NetAdapter -Name $adapterName -ErrorAction Stop
    if ($operation -eq 'disable') {
        Disable-NetAdapter -Name $adapterName -Confirm:$false -ErrorAction Stop
    } elseif ($operation -eq 'enable') {
        Enable-NetAdapter -Name $adapterName -Confirm:$false -ErrorAction Stop
    } else {
        throw 'Unknown adapter operation'
    }

    Start-Sleep -Milliseconds 700
    $updated = Get-NetAdapter -Name $adapterName -ErrorAction Stop
    Write-Result ([ordered]@{
        ok       = $true
        elevated = Test-Elevated
        adapter  = (Convert-Adapter $updated)
    })
    exit 0
} catch {
    Write-Result ([ordered]@{
        ok       = $false
        elevated = Test-Elevated
        error    = $_.Exception.Message
    })
    exit 1
}
