@echo off
setlocal
cd /d "%~dp0"
title Realty Website Launcher

if not exist "package.json" (
  echo Could not find package.json. Keep this file inside the Realty-Website-Work folder.
  pause
  exit /b 1
)

where.exe node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed or is not on PATH.
  echo Install Node.js 22.12 or newer, then run this file again.
  pause
  exit /b 1
)

where.exe npm >nul 2>nul
if errorlevel 1 (
  echo npm was not found. Reinstall Node.js with npm included, then run this file again.
  pause
  exit /b 1
)

if not exist ".env" (
  if not exist ".env.example" (
    echo Could not find .env.example.
    pause
    exit /b 1
  )
  copy /y ".env.example" ".env" >nul
  echo First-time setup: enter ADMIN_EMAIL and a strong ADMIN_PASSWORD in the opened file, save it, then run this launcher again.
  start "" notepad.exe "%~dp0.env"
  pause
  exit /b 0
)

if not exist "node_modules" (
  echo Installing the website dependencies. This is only needed the first time.
  call npm ci
  if errorlevel 1 (
    echo Dependency installation failed. Check the error above and try again.
    pause
    exit /b 1
  )
)

powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "try { $null = Invoke-RestMethod -Uri 'http://127.0.0.1:3000/healthz' -TimeoutSec 2; exit 0 } catch { exit 1 }" >nul 2>nul
if not errorlevel 1 (
  echo The website is already running. Opening it in your browser.
  start "" "http://localhost:3000"
  exit /b 0
)

echo Starting the website in a separate server window...
start "Realty Website Server" /D "%~dp0" cmd /k "npm start"

echo Waiting for the website to start...
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "for ($i = 0; $i -lt 30; $i++) { try { $null = Invoke-RestMethod -Uri 'http://127.0.0.1:3000/healthz' -TimeoutSec 2; exit 0 } catch { Start-Sleep -Seconds 1 } }; exit 1" >nul 2>nul
if errorlevel 1 (
  echo The server did not respond. Read the Realty Website Server window for the error.
  pause
  exit /b 1
)

echo Website is ready. Opening http://localhost:3000
start "" "http://localhost:3000"
exit /b 0
