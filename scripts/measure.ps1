<#
.SYNOPSIS
  Measures CPU and memory of a running PC Stats (the Rust core and, if the window is open, its WebView2 processes).

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File scripts\measure.ps1 -Minutes 5
#>
param(
    [double]$Minutes = 3,
    [int]$IntervalSec = 5,
    [string]$Name = "pc-stats"
)

$ErrorActionPreference = "Stop"
$cores = [Environment]::ProcessorCount

function Get-Tree([int]$RootId) {
    $all = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name
    $ids = [System.Collections.Generic.List[int]]::new()
    $ids.Add($RootId)
    $added = $true
    while ($added) {
        $added = $false
        foreach ($p in $all) {
            if ($ids.Contains([int]$p.ParentProcessId) -and -not $ids.Contains([int]$p.ProcessId)) {
                $ids.Add([int]$p.ProcessId)
                $added = $true
            }
        }
    }
    return $ids
}

$main = Get-Process -Name $Name -ErrorAction SilentlyContinue | Sort-Object StartTime | Select-Object -First 1
if (-not $main) { Write-Error "Process '$Name' is not running. Start PC Stats first." }
Write-Host ("PC Stats pid {0}, started {1}. Sampling every {2}s for {3} min ({4} logical CPUs)..." -f $main.Id, $main.StartTime, $IntervalSec, $Minutes, $cores)

$samples = @()
$prev = $null
$end = (Get-Date).AddMinutes($Minutes)
while ((Get-Date) -lt $end) {
    $ids = Get-Tree $main.Id
    $procs = foreach ($id in $ids) { Get-Process -Id $id -ErrorAction SilentlyContinue }
    $core = $procs | Where-Object { $_.Id -eq $main.Id }
    $now = Get-Date
    $cur = @{
        t        = $now
        coreCpu  = $core.TotalProcessorTime.TotalMilliseconds
        allCpu   = ($procs | ForEach-Object { $_.TotalProcessorTime.TotalMilliseconds } | Measure-Object -Sum).Sum
        coreWs   = $core.WorkingSet64
        corePriv = $core.PrivateMemorySize64
        allWs    = ($procs | Measure-Object -Property WorkingSet64 -Sum).Sum
        count    = @($procs).Count
    }
    if ($prev) {
        $wall = ($cur.t - $prev.t).TotalMilliseconds
        $samples += [pscustomobject]@{
            CoreCpuPct  = [math]::Round(100 * ($cur.coreCpu - $prev.coreCpu) / ($wall * $cores), 3)
            TotalCpuPct = [math]::Round(100 * ($cur.allCpu - $prev.allCpu) / ($wall * $cores), 3)
            CoreWsMB    = [math]::Round($cur.coreWs / 1MB, 1)
            CorePrivMB  = [math]::Round($cur.corePriv / 1MB, 1)
            TotalWsMB   = [math]::Round($cur.allWs / 1MB, 1)
            Processes   = $cur.count
        }
    }
    $prev = $cur
    Start-Sleep -Seconds $IntervalSec
}

function Stat($prop) {
    $m = $samples | Measure-Object -Property $prop -Average -Maximum -Minimum
    "{0,-12} avg {1,8:N3}  min {2,8:N3}  max {3,8:N3}" -f $prop, $m.Average, $m.Minimum, $m.Maximum
}

Write-Host ""
Write-Host "Rust core = pc-stats.exe alone (what runs when the window is closed to the tray)."
Write-Host "Total     = core + WebView2 processes of the open window."
Write-Host "CPU % is of the whole machine (all cores)."
Write-Host ""
foreach ($p in "CoreCpuPct", "TotalCpuPct", "CoreWsMB", "CorePrivMB", "TotalWsMB", "Processes") { Stat $p }
