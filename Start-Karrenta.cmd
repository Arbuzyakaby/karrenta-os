@echo off
title KarrentaOS
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Install Node.js 22 or newer from https://nodejs.org and run this file again.
  start "" https://nodejs.org
  pause
  exit /b 1
)
set KARRENTA_OPEN=1
echo Starting KarrentaOS at http://127.0.0.1:4173/
echo The browser will open by itself. Close this window or press Ctrl+C to stop.
node server.mjs
if errorlevel 1 (
  echo.
  echo The server stopped with an error.
  pause
)
