@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Установите Node.js с https://nodejs.org и запустите этот файл снова.
  pause
  exit /b 1
)
echo KarrentaOS: http://127.0.0.1:4173/
echo Откройте адрес в браузере. Для остановки нажмите Ctrl+C.
node server.mjs
pause
