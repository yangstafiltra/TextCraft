@echo off
chcp 65001 >nul 2>&1
title TextCraft - install
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1" %*
echo.
pause
