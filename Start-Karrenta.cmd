@echo off
chcp 65001 >nul
title KarrentaOS
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Не найден Node.js. Установите Node.js 22 или новее с https://nodejs.org и запустите этот файл снова.
  start "" https://nodejs.org
  pause
  exit /b 1
)
set KARRENTA_OPEN=1
echo KarrentaOS запускается: http://127.0.0.1:4173/
echo Браузер откроется сам. Чтобы остановить, закройте это окно или нажмите Ctrl+C.
node server.mjs
if errorlevel 1 (
  echo.
  echo Сервер остановился с ошибкой.
  pause
)
