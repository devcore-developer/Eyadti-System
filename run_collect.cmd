@echo off
title Nexora - collect files for AI
echo.
echo Collecting Nexora source files for the AI implementation...
echo (the script only READS your project - .env values are never read)
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0collect_nexora_files.ps1"
echo.
pause
