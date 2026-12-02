@echo off
setlocal
if exist "%~dp0.venv\Scripts\python.exe" (
  "%~dp0.venv\Scripts\python.exe" "%~dp0studio\finish_export.py" "%~1"
) else (
  python "%~dp0studio\finish_export.py" "%~1"
)
pause
