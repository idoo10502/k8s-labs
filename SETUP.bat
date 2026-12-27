@echo off
title Kubernetes Labs - Setup
if not exist "%~dp0setup.ps1" (
  echo setup.ps1 was not found next to this file.
  echo If you opened SETUP.bat from inside the ZIP: close this window, right-click the ZIP,
  echo choose "Extract All", and run SETUP.bat from the extracted folder.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup.ps1" %*
set "RC=%ERRORLEVEL%"
echo.
pause
exit /b %RC%
