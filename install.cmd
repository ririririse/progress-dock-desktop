@echo off
chcp 65001 >nul
title Install Progress Dock
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-windows.ps1"
if errorlevel 1 pause
