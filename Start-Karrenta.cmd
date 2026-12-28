@echo off
title KarrentaOS 26.12
cd /d "%~dp0"
if not defined KARRENTA_OPEN set KARRENTA_OPEN=1
if not defined PORT set PORT=4173
if exist "%~dp0rust\target\release\karrenta-server.exe" (
  echo Starting KarrentaOS 26.12 ^(Rust^) at http://127.0.0.1:%PORT%/
  echo The browser will open by itself. Close this window or press Ctrl+C to stop.
  "%~dp0rust\target\release\karrenta-server.exe"
  goto :done
)
if exist "%~dp0karrenta-server.exe" (
  "%~dp0karrenta-server.exe"
  goto :done
)
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js not found. Build the Rust server ^(cargo build --release^) or install Node.js 22+ from https://nodejs.org.
  pause
  exit /b 1
)
echo Starting KarrentaOS 26.12 at http://127.0.0.1:%PORT%/
echo The browser will open by itself. Close this window or press Ctrl+C to stop.
node server.mjs
:done
if errorlevel 1 (
  echo.
  echo The server stopped with an error.
  pause
)
