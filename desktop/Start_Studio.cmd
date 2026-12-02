@echo off
setlocal
cd /d "%~dp0"
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" studio\server.py
) else (
  python studio\server.py
)
if errorlevel 1 (
  echo Run Setup_Prusa.ps1 on a new Windows computer before opening the studio.
  pause
)
