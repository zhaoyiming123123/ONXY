$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

function Clean([object]$value) {
    if ($null -eq $value) { return $null }
    $text = ([string]$value).Trim()
    if ($text.Length -eq 0) { return $null }
    return $text
}

# Single batch CIM query: processor cores, mainboard, BIOS, memory modules and
# video controller names (fallback only). No sensors, no polling.
try {
    $cpu = Get-CimInstance -ClassName Win32_Processor -ErrorAction SilentlyContinue |
        Select-Object -First 1

    $board = Get-CimInstance -ClassName Win32_BaseBoard -ErrorAction SilentlyContinue |
        Select-Object -First 1

    $bios = Get-CimInstance -ClassName Win32_BIOS -ErrorAction SilentlyContinue |
        Select-Object -First 1

    $modules = @(
        Get-CimInstance -ClassName Win32_PhysicalMemory -ErrorAction SilentlyContinue |
            ForEach-Object {
                $capacity = $null
                if ($null -ne $_.Capacity) { $capacity = [long]$_.Capacity }

                $speed = $null
                if ($null -ne $_.Speed) { $speed = [int]$_.Speed }

                $configured = $null
                if ($null -ne $_.ConfiguredClockSpeed) { $configured = [int]$_.ConfiguredClockSpeed }

                [ordered]@{
                    manufacturer        = (Clean $_.Manufacturer)
                    partNumber          = (Clean $_.PartNumber)
                    capacityBytes       = $capacity
                    speedMhz            = $speed
                    configuredSpeedMhz  = $configured
                }
            }
    )

    $video = @(
        Get-CimInstance -ClassName Win32_VideoController -ErrorAction SilentlyContinue |
            Where-Object { $_.Name } |
            ForEach-Object { [string]$_.Name }
    )

    $biosDate = $null
    if ($bios.ReleaseDate) {
        $biosDate = $bios.ReleaseDate.ToString('yyyy-MM-dd')
    }

    $physicalCores = $null
    if ($null -ne $cpu.NumberOfCores) { $physicalCores = [int]$cpu.NumberOfCores }

    $logicalProcessors = $null
    if ($null -ne $cpu.NumberOfLogicalProcessors) { $logicalProcessors = [int]$cpu.NumberOfLogicalProcessors }

    [ordered]@{
        processor       = [ordered]@{
            name              = (Clean $cpu.Name)
            physicalCores     = $physicalCores
            logicalProcessors = $logicalProcessors
        }
        baseboard       = [ordered]@{
            manufacturer = (Clean $board.Manufacturer)
            product      = (Clean $board.Product)
        }
        bios            = [ordered]@{
            version = (Clean $bios.SMBIOSBIOSVersion)
            date    = $biosDate
        }
        memory          = $modules
        video           = $video
    } | ConvertTo-Json -Depth 6 -Compress
} catch {
    [ordered]@{ error = $_.Exception.Message } | ConvertTo-Json -Compress
    exit 1
}
