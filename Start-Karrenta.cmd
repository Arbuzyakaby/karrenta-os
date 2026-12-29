@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul 2>&1

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"
cd /d "%ROOT%" || exit /b 1

:: Defaults
set "KOS_VERSION=7.2.0"
if not defined PORT set "PORT=4173"
if not defined KARRENTA_OPEN set "KARRENTA_OPEN=1"
set "FORCE_ENGINE="
set "RUN_DOCTOR=0"

:: Detect version from package.json if available
if exist "%ROOT%\package.json" (
  for /f "usebackq tokens=1,2 delims=:, " %%A in (`findstr /r /c:"\"version\"" "%ROOT%\package.json"`) do (
    if /i "%%~A"=="version" (
      set "KOS_VERSION=%%~B"
      goto :version_done
    )
  )
)
:version_done

:: Parse command-line arguments
:parse_args
if "%~1"=="" goto :args_done
if /i "%~1"=="--help" goto :show_help
if /i "%~1"=="-h" goto :show_help
if "%~1"=="/?" goto :show_help
if /i "%~1"=="--no-open" (
  set "KARRENTA_OPEN=0"
  shift
  goto :parse_args
)
if /i "%~1"=="--rust" (
  set "FORCE_ENGINE=rust"
  shift
  goto :parse_args
)
if /i "%~1"=="--node" (
  set "FORCE_ENGINE=node"
  shift
  goto :parse_args
)
if /i "%~1"=="--doctor" (
  set "RUN_DOCTOR=1"
  shift
  goto :parse_args
)
if /i "%~1"=="--port" (
  if "%~2"=="" (
    echo [ERROR] Missing port number after --port
    exit /b 2
  )
  set "PORT=%~2"
  shift
  shift
  goto :parse_args
)
if /i "%~1"=="-p" (
  if "%~2"=="" (
    echo [ERROR] Missing port number after -p
    exit /b 2
  )
  set "PORT=%~2"
  shift
  shift
  goto :parse_args
)
echo [WARN] Unknown option: %~1
shift
goto :parse_args
:args_done

title KarrentaOS %KOS_VERSION%

:: Pre-flight check: web assets must exist
if not exist "%ROOT%\web\index.html" (
  echo.
  echo [ERROR] web\index.html not found in "%ROOT%".
  echo         Unpack the full KarrentaOS archive before launching.
  goto :fail
)

:: Locate Rust binary (prefer local release build in dev repo, then bundled root exe)
set "RUST_BIN="
if exist "%ROOT%\rust\target\release\karrenta-server.exe" (
  set "RUST_BIN=%ROOT%\rust\target\release\karrenta-server.exe"
) else if exist "%ROOT%\karrenta-server.exe" (
  set "RUST_BIN=%ROOT%\karrenta-server.exe"
)

:: Locate Node.js runtime
set "HAS_NODE=0"
where node >nul 2>&1
if not errorlevel 1 set "HAS_NODE=1"

:: Doctor diagnostic mode
if "%RUN_DOCTOR%"=="1" (
  echo ============================================================
  echo   KARRENTA OS %KOS_VERSION% // DIAGNOSTICS
  echo ============================================================
  if defined RUST_BIN (
    echo   Rust binary : %RUST_BIN%
    "%RUST_BIN%" doctor
    exit /b !errorlevel!
  ) else (
    echo   Rust binary : not found
  )
  if "%HAS_NODE%"=="1" (
    for /f "delims=" %%V in ('node -v 2^>nul') do echo   Node.js     : %%V
  ) else (
    echo   Node.js     : not found
  )
  echo   Root        : %ROOT%
  echo   Port        : %PORT%
  exit /b 0
)

:: Select engine
set "ENGINE="
if /i "%FORCE_ENGINE%"=="rust" (
  if defined RUST_BIN (
    set "ENGINE=rust"
  ) else (
    echo [ERROR] --rust specified, but karrenta-server.exe was not found.
    echo         Build it with: cargo build --manifest-path rust\Cargo.toml --release
    goto :fail
  )
) else if /i "%FORCE_ENGINE%"=="node" (
  if "%HAS_NODE%"=="1" (
    set "ENGINE=node"
  ) else (
    echo [ERROR] --node specified, but Node.js was not found in PATH.
    goto :fail
  )
) else (
  if defined RUST_BIN (
    set "ENGINE=rust"
  ) else if "%HAS_NODE%"=="1" (
    set "ENGINE=node"
  ) else (
    echo.
    echo [ERROR] Neither karrenta-server.exe nor Node.js was found.
    echo         Build the Rust server ^(cargo build --manifest-path rust\Cargo.toml --release^)
    echo         or install Node.js 22+ from https://nodejs.org.
    goto :fail
  )
)

:: Check .env status
set "ENV_STATUS=default (no .env)"
if exist "%ROOT%\.env" set "ENV_STATUS=.env loaded"

:: Editorial Mosaic 7.2 banner
echo.
echo ============================================================
echo   KARRENTA OS %KOS_VERSION%  //  MOSAIC 7.2
echo ============================================================
if "%ENGINE%"=="rust" (
  echo   Engine  : Rust Native ^(karrenta-server.exe^)
) else (
  echo   Engine  : Node.js ^(server.mjs^)
)
echo   URL     : http://127.0.0.1:%PORT%/
echo   Config  : %ENV_STATUS%
if "%KARRENTA_OPEN%"=="1" (
  echo   Browser : auto-open enabled
) else (
  echo   Browser : headless ^(--no-open^)
)
echo ------------------------------------------------------------
echo   Press Ctrl+C or close this window to stop KarrentaOS.
echo ============================================================
echo.

:: Launch selected engine
if "%ENGINE%"=="rust" (
  "%RUST_BIN%"
  set "EXIT_CODE=!errorlevel!"
) else (
  node "%ROOT%\server.mjs"
  set "EXIT_CODE=!errorlevel!"
)

if not "!EXIT_CODE!"=="0" (
  echo.
  echo [ERROR] KarrentaOS stopped with exit code !EXIT_CODE!.
  goto :fail_code
)
exit /b 0

:show_help
echo.
echo KarrentaOS %KOS_VERSION% Launcher ^(Start-Karrenta.cmd^)
echo.
echo Usage:
echo   Start-Karrenta.cmd [options]
echo.
echo Options:
echo   -p, --port ^<N^>   Set HTTP port ^(default: 4173^)
echo   --no-open        Start server without opening the browser
echo   --rust           Force native Rust server ^(karrenta-server.exe^)
echo   --node           Force Node.js server ^(server.mjs^)
echo   --doctor         Run KarrentaOS diagnostics and exit
echo   -h, --help       Show this help message
echo.
exit /b 0

:fail
set "EXIT_CODE=1"
:fail_code
if "%KARRENTA_OPEN%"=="1" pause
exit /b %EXIT_CODE%
