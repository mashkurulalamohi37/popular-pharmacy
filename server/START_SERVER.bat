@echo off
REM ========================================
REM   Mediflow Backend Server - Quick Start
REM   This script starts the server with auto-restart
REM ========================================

cd /d "%~dp0"

echo.
echo ========================================
echo   Starting Mediflow Backend Server
echo   (Auto-restart enabled)
echo ========================================
echo.

REM Check if PowerShell script exists and use it (better error handling)
if exist "start-server-persistent.ps1" (
    echo Using PowerShell persistent script...
    powershell -ExecutionPolicy Bypass -File "start-server-persistent.ps1"
    goto :end
)

REM Fallback to simple batch file with restart loop
:start
echo [%date% %time%] Starting server...
echo.

REM Try bun first, fallback to npm
if exist "%~dp0node_modules\.bin\bun.exe" (
    echo Using bun...
    bun --watch index.ts
) else if exist "%~dp0..\node_modules\.bin\bun.exe" (
    echo Using bun from parent directory...
    ..\node_modules\.bin\bun.exe --watch index.ts
) else (
    echo Using npm/tsx...
    call npm run dev
)

REM If server exits, wait and restart
echo.
echo [%date% %time%] Server stopped. Restarting in 3 seconds...
timeout /t 3 /nobreak >nul
goto start

:end
pause
