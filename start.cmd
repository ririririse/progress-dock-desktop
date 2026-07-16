@echo off
chcp 65001 >nul
title Progress Dock
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-local.ps1"
if errorlevel 1 pause
