@echo off
chcp 65001 >nul
title Kubernetes Labs
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Install it from https://nodejs.org and run this file again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo First run: installing packages, about one minute...
  call npm install --no-audit --no-fund
  if errorlevel 1 ( echo npm install failed & pause & exit /b 1 )
)
echo Starting... the browser will open. Keep this window open while you practice.
node server.js
pause
