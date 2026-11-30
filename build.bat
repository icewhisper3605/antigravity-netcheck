@echo off
chcp 65001 >nul
echo Building AntigravityNetCheck.exe ...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\build.ps1"
if %ERRORLEVEL% neq 0 (
    echo Build failed!
    pause
    exit /b %ERRORLEVEL%
)
echo Done! You can now double-click AntigravityNetCheck.exe to launch.
pause
