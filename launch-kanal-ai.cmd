@echo off
setlocal
title KANAL AI Launcher
cd /d "%~dp0"

set "APP_URL=http://localhost:5173/"
set "READY_URL=http://localhost:5173/"
if not defined PROTEUS_HOME set "PROTEUS_HOME=D:\123\antibrowser"

where npm >nul 2>&1
if errorlevel 1 (
  echo Node.js and npm are required to launch KANAL AI.
  echo Install Node.js 22 or newer and try again.
  >"launcher.error.log" echo Node.js and npm were not found. Install Node.js 22 or newer.
  if not defined KANAL_AI_SILENT pause
  exit /b 1
)

if not exist "node_modules\" (
  echo Installing dependencies...
  call npm.cmd install
  if errorlevel 1 (
    echo Failed to install dependencies.
    >"launcher.error.log" echo npm install failed. Run launch-kanal-ai.cmd in a visible window for details.
    if not defined KANAL_AI_SILENT pause
    exit /b 1
  )
)

call :is_ready
if not errorlevel 1 goto open_app

del /q "dev.stdout.log" "dev.stderr.log" >nul 2>&1
start "KANAL AI Server" /min cmd /c "cd /d ""%~dp0"" && powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File ""%~dp0scripts\start-kanal-server.ps1"" 1^>dev.stdout.log 2^>dev.stderr.log"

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
(
  echo KANAL AI did not become ready at %READY_URL%.
  if exist "dev.stderr.log" type "dev.stderr.log"
  if exist "dev.stdout.log" type "dev.stdout.log"
) >"launcher.error.log"
if not defined KANAL_AI_SILENT pause
exit /b 1

:open_app
del /q "launcher.error.log" >nul 2>&1
if exist "%PROTEUS_HOME%\proteus-ui.cmd" (
  set "PROTEUS_KANAL_AI_URL=%APP_URL%"
  call "%PROTEUS_HOME%\proteus-ui.cmd"
  exit /b %errorlevel%
)

echo Proteus was not found at: %PROTEUS_HOME%
echo Opening KANAL AI in the default browser as a fallback.
start "" "%APP_URL%"
exit /b 0

:is_ready
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri '%READY_URL%' -TimeoutSec 2; if ($r.StatusCode -ge 200 -and $r.StatusCode -lt 500 -and $r.Content -match '<title>[^<]+/AI') { exit 0 } } catch {}; exit 1" >nul 2>&1
exit /b %errorlevel%

endlocal
