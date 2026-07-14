@echo off
setlocal
title KANAL AI Launcher
cd /d "%~dp0"

where npm >nul 2>&1
if errorlevel 1 (
  echo Node.js and npm are required to launch KANAL AI.
  echo Install Node.js 22 or newer and try again.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo Failed to install dependencies.
    pause
    exit /b 1
  )
)

start "KANAL AI Server" /min cmd /c "cd /d ""%~dp0"" && npm run dev"
timeout /t 4 /nobreak >nul
start "" "http://127.0.0.1:5173/"
endlocal
