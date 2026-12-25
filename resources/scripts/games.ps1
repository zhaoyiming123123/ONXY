$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

try {
    $steamPath = (Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).SteamPath
    if (-not $steamPath) {
        $steamPath = (Get-ItemProperty 'HKLM:\SOFTWARE\WOW6432Node\Valve\Steam' -ErrorAction SilentlyContinue).InstallPath
    }
    if (-not $steamPath) {
        $steamPath = (Get-ItemProperty 'HKLM:\SOFTWARE\Valve\Steam' -ErrorAction SilentlyContinue).InstallPath
    }

    $steamDetected = $false
    $games = @()

    if ($steamPath) {
        $steamPath = ($steamPath -replace '/', '\').TrimEnd('\')
        if (Test-Path -LiteralPath $steamPath) {
            $steamDetected = $true
            $libraries = New-Object System.Collections.Generic.List[string]
            $libraries.Add($steamPath)

            $vdf = Join-Path $steamPath 'steamapps\libraryfolders.vdf'
            if (Test-Path -LiteralPath $vdf) {
                $vdfText = Get-Content -LiteralPath $vdf -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
                if ($vdfText) {
                    foreach ($match in [regex]::Matches($vdfText, '"path"\s+"([^"]+)"')) {
                        $library = $match.Groups[1].Value -replace '\\\\', '\'
                        if (Test-Path -LiteralPath $library) {
                            $libraries.Add($library)
                        }
                    }
                }
            }

            $seen = @{}
            foreach ($library in ($libraries | Select-Object -Unique)) {
                $steamApps = Join-Path $library 'steamapps'
                if (-not (Test-Path -LiteralPath $steamApps)) { continue }

                foreach ($manifest in Get-ChildItem -LiteralPath $steamApps -Filter 'appmanifest_*.acf' -File -ErrorAction SilentlyContinue) {
                    $content = Get-Content -LiteralPath $manifest.FullName -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
                    if (-not $content) { continue }

                    $appId = [regex]::Match($content, '"appid"\s+"([^"]+)"').Groups[1].Value
                    $name = [regex]::Match($content, '"name"\s+"([^"]+)"').Groups[1].Value
                    $installDir = [regex]::Match($content, '"installdir"\s+"([^"]+)"').Groups[1].Value

                    if ($appId -and $name -and -not $seen.ContainsKey($appId)) {
                        $seen[$appId] = $true
                        $games += [pscustomobject]@{
                            appId      = $appId
                            name       = $name
                            installDir = $installDir
                            library    = $library
                        }
                    }
                }
            }
        }
    }

    $epicPath = $null
    $epicCandidates = @(
        (Join-Path ${env:ProgramFiles(x86)} 'Epic Games\Launcher\Portal\Binaries\Win64\EpicGamesLauncher.exe'),
        (Join-Path $env:ProgramFiles 'Epic Games\Launcher\Portal\Binaries\Win64\EpicGamesLauncher.exe')
    )
    foreach ($candidate in $epicCandidates) {
        if ($candidate -and (Test-Path -LiteralPath $candidate)) {
            $epicPath = $candidate
            break
        }
    }

    [ordered]@{
        steam = [ordered]@{
            detected = $steamDetected
            path     = $steamPath
            games    = @($games)
        }
        epic = [ordered]@{
            detected = [bool]$epicPath
            path     = $epicPath
        }
    } | ConvertTo-Json -Depth 6 -Compress
} catch {
    [ordered]@{ error = $_.Exception.Message } | ConvertTo-Json -Compress
    exit 1
}
