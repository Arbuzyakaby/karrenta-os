@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0" || exit /b 1
if not defined PORT set "PORT=4173"
if not defined KARRENTA_OPEN set "KARRENTA_OPEN=1"
set "engine="
set "doctor="
set "version=7.4.0"
for /f "tokens=1,2 delims=:, " %%A in (package.json) do if "%%~A"=="version" set "version=%%~B"
title KarrentaOS %version%

:args
if "%~1"=="" goto start
for %%A in (--help -h /?) do if /i "%~1"=="%%A" goto help
if /i "%~1"=="--port" goto port
if /i "%~1"=="-p" goto port
if /i "%~1"=="--rust" set "engine=rust"
if /i "%~1"=="--node" set "engine=node"
if /i "%~1"=="--doctor" set "doctor=1"
if /i "%~1"=="--no-open" set "KARRENTA_OPEN=0"
shift
goto args

:port
if "%~2"=="" (
  echo [ERROR] Missing port number
  exit /b 2
)
set "PORT=%~2"
shift
shift
goto args

:start
if not exist web\index.html (
  echo [ERROR] Unpack the full KarrentaOS archive.
  goto fail
)
set "rust="
if exist karrenta-server.exe set "rust=.\karrenta-server.exe"
if exist rust\target\release\karrenta-server.exe set "rust=rust\target\release\karrenta-server.exe"
echo KarrentaOS %version%
if defined doctor goto doctor
if "%engine%"=="node" goto node
if defined rust goto rust
if "%engine%"=="rust" (
  echo [ERROR] Missing karrenta-server.exe
  goto fail
)
:node
where node >nul 2>&1 || (
  echo [ERROR] Node.js not found
  goto fail
)
node server.mjs
goto done
:rust
"%rust%"
:done
set "code=%errorlevel%"
if "%code%"=="0" exit /b 0
echo [ERROR] Server exited with code %code%
goto stop
:fail
set "code=1"
:stop
if "%KARRENTA_OPEN%"=="1" pause
exit /b %code%

:doctor
if defined rust (
  "%rust%" doctor
) else (
  echo Rust server missing
  node -v
)
exit /b %errorlevel%

:help
echo Start-Karrenta.cmd [--rust ^| --node] [--no-open] [--port N ^| -p N] [--doctor]
echo Default port 4173. Rust is preferred when available.
exit /b 0
