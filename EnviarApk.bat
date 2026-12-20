@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0enviar-apk.ps1" %*
pause
