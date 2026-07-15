@echo off
setlocal
set "ROOT=%~dp0"
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%ROOT%install-kanal-shortcut.ps1" %*
if errorlevel 1 (
  echo.
  echo KANAL AI shortcut installation failed.
  pause
  exit /b 1
)
exit /b 0
