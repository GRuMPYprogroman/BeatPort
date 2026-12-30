@echo off
setlocal
cd /d "%~dp0"
wsl.exe -d Ubuntu --cd "%CD%" --exec python3 -I -X utf8 ./install.py
pause
