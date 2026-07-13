# Starts the Expo dev server (web preview) in the background and returns immediately.
param(
    # 'iphone' clips the web preview to a fixed phone-sized frame (the default —
    # mirrors a non-resizable iPhone-only app). 'mac' removes that clipping so
    # the preview fills/resizes with the real browser window (mirrors a
    # Universal/supportsTablet app's resizable Mac window, and lets the
    # left-sidebar tab layout kick in at wide widths). See App.tsx.
    [ValidateSet('iphone', 'mac')]
    [string]$Device = 'iphone'
)

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$pidFile = Join-Path $root '.expo-server.pid'
$deviceFile = Join-Path $root '.expo-server.device'
$logFile = Join-Path $root '.expo-server.log'

function Stop-ExistingServer {
    if (-not (Test-Path $pidFile)) { return }
    $existingPid = Get-Content $pidFile -Raw
    if ($existingPid -and (Get-Process -Id $existingPid -ErrorAction SilentlyContinue)) {
        taskkill /PID $existingPid /T /F | Out-Null
    }
    Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
    Remove-Item $deviceFile -Force -ErrorAction SilentlyContinue
}

if (Test-Path $pidFile) {
    $existingPid = Get-Content $pidFile -Raw
    $existingDevice = if (Test-Path $deviceFile) { (Get-Content $deviceFile -Raw).Trim() } else { 'iphone' }
    if ($existingPid -and (Get-Process -Id $existingPid -ErrorAction SilentlyContinue)) {
        if ($existingDevice -eq $Device) {
            Write-Host "Expo dev server is already running (PID $existingPid, device '$Device')."
            Write-Host "Web preview: http://localhost:8081"
            exit 0
        }
        Write-Host "Restarting: server is running as '$existingDevice', but '$Device' was requested."
        Stop-ExistingServer
    } else {
        Remove-Item $pidFile -Force
    }
}

# EXPO_PUBLIC_* vars are baked into the web bundle at build time, so the
# server must be (re)started for a device switch to take effect — a browser
# refresh alone won't do it.
$env:EXPO_PUBLIC_PREVIEW_DEVICE = $Device

$proc = Start-Process -FilePath 'cmd.exe' `
    -ArgumentList '/c', "npx expo start --web > `"$logFile`" 2>&1" `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -PassThru

$proc.Id | Out-File -FilePath $pidFile -Encoding ascii -NoNewline
$Device | Out-File -FilePath $deviceFile -Encoding ascii -NoNewline

Write-Host "Started Expo dev server (PID $($proc.Id), device '$Device')."
Write-Host "Web preview: http://localhost:8081 (may take a few seconds to come up)"
Write-Host "Logs: $logFile"
Write-Host "Stop it with: npm run server:stop"
