@echo off
setlocal
cd /d "%~dp0"
title RelayDesk
where node.exe >nul 2>nul
if errorlevel 1 (
  echo RelayDesk needs Node.js 22 or newer. You can also open the standalone HTML version.
  pause
  exit /b 1
)
node.exe -e "process.exit(Number(process.versions.node.split('.')[0]) < 22 ? 1 : 0)"
if errorlevel 1 (
  echo Please use Node.js 22 or newer.
  pause
  exit /b 1
)
if /i "%~1"=="--check" goto check
node.exe "%~dp0server.mjs" --open
if errorlevel 1 pause
exit /b
:check
node.exe "%~dp0tools\check.mjs"
exit /b %errorlevel%
