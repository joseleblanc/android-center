@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0atualizar-painel.ps1" %*
pause
