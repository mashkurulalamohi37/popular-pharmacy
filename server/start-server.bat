@echo off
echo ========================================
echo   Starting Mediflow Backend Server
echo ========================================
echo.

cd /d "%~dp0"

:start
echo [%date% %time%] Starting server...
echo.

REM Try bun first, fallback to npm
if exist "%~dp0node_modules\.bin\bun.exe" (
    echo Using bun...
    bun --watch index.ts
) else (
    echo Using npm/tsx...
    call npm run dev
)

REM If server exits, wait 2 seconds and restart
echo.
echo [%date% %time%] Server stopped. Restarting in 2 seconds...
timeout /t 2 /nobreak >nul
goto start
