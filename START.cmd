@echo off
cd /d "%~dp0"
if exist runtime\beatport-worker.exe (
    runtime\beatport-worker.exe --cli
) else (
    desktop\src-tauri\runtime\beatport-worker.exe --cli
)
pause
