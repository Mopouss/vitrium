@echo off
rem GitAmp Live: GitAmp with low latency (ASIO / WASAPI). Keep this window open while you play.
chcp 65001 >nul
cd /d "%~dp0live"
where node >nul 2>nul
if errorlevel 1 (
  echo Chyba: Node.js nie je nainstalovany. Stiahni ho z https://nodejs.org ^(verzia LTS^) a spusti tento subor znova.
  pause
  exit /b 1
)
if not exist "node_modules\audify\build\Release\audify.node" (
  echo Prve spustenie: instalujem kniznicu audify ^(treba internet, asi minutu^)...
  call npm ci --ignore-scripts --no-audit --no-fund
  if errorlevel 1 (
    echo Instalacia zlyhala. Skontroluj internet a skus to znova.
    pause
    exit /b 1
  )
)
node engine.mjs %*
if errorlevel 1 pause
