# Starts the Expo dev server (web preview) in the background and returns immediately.
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$pidFile = Join-Path $root '.expo-server.pid'
$logFile = Join-Path $root '.expo-server.log'

if (Test-Path $pidFile) {
    $existingPid = Get-Content $pidFile -Raw
    if ($existingPid -and (Get-Process -Id $existingPid -ErrorAction SilentlyContinue)) {
        Write-Host "Expo dev server is already running (PID $existingPid)."
        Write-Host "Web preview: http://localhost:8081"
        exit 0
    }
    Remove-Item $pidFile -Force
}

$proc = Start-Process -FilePath 'cmd.exe' `
    -ArgumentList '/c', "npx expo start --web > `"$logFile`" 2>&1" `
    -WorkingDirectory $root `
    -WindowStyle Hidden `
    -PassThru

$proc.Id | Out-File -FilePath $pidFile -Encoding ascii -NoNewline

Write-Host "Started Expo dev server (PID $($proc.Id))."
Write-Host "Web preview: http://localhost:8081 (may take a few seconds to come up)"
Write-Host "Logs: $logFile"
Write-Host "Stop it with: npm run server:stop"
