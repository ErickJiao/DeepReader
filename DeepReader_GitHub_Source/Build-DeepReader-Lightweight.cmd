@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Build-DeepReader-Lightweight.ps1" %*
if errorlevel 1 (echo Build failed. See output above.& pause & exit /b 1)
pause
