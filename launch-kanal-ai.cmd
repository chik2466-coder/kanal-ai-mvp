@echo off
setlocal
title KANAL AI Launcher
cd /d "%~dp0"

set "APP_URL=http://localhost:5173/"
set "READY_URL=http://localhost:5173/"

where npm >nul 2>&1
if errorlevel 1 (
  echo Node.js and npm are required to launch KANAL AI.
  echo Install Node.js 22 or newer and try again.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo Installing dependencies...
  call npm.cmd install
  if errorlevel 1 (
    echo Failed to install dependencies.
    pause
    exit /b 1
  )
)

call :is_ready
if not errorlevel 1 goto open_app

del /q "dev.stdout.log" "dev.stderr.log" >nul 2>&1
start "KANAL AI Server" /min cmd /c "cd /d ""%~dp0"" && npm.cmd run dev 1^>dev.stdout.log 2^>dev.stderr.log"

echo Starting KANAL AI...
for /l %%I in (1,1,60) do (
  timeout /t 1 /nobreak >nul
  call :is_ready
  if not errorlevel 1 goto open_app
)

echo.
echo KANAL AI did not start.
echo.
if exist "dev.stderr.log" type "dev.stderr.log"
if exist "dev.stdout.log" type "dev.stdout.log"
echo.
pause
exit /b 1

:open_app
start "" "%APP_URL%"
exit /b 0

:is_ready
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri '%READY_URL%' -TimeoutSec 2; if ($r.StatusCode -ge 200 -and $r.StatusCode -lt 500) { exit 0 } } catch {}; exit 1" >nul 2>&1
exit /b %errorlevel%

endlocal
