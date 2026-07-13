# Stops the Expo dev server previously started by start-server.ps1.
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$pidFile = Join-Path $root '.expo-server.pid'
$deviceFile = Join-Path $root '.expo-server.device'

if (-not (Test-Path $pidFile)) {
    Write-Host 'No running dev server found (.expo-server.pid missing).'
    exit 0
}

$targetPid = Get-Content $pidFile -Raw

if ($targetPid -and (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) {
    # /T kills the whole process tree (cmd -> npx -> node/metro), not just the top PID.
    taskkill /PID $targetPid /T /F | Out-Null
    Write-Host "Stopped Expo dev server (PID $targetPid)."
} else {
    Write-Host 'Dev server process was not running.'
}

Remove-Item $pidFile -Force
Remove-Item $deviceFile -Force -ErrorAction SilentlyContinue
