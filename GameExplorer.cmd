@echo off
cd /d "%~dp0"
if not exist "frontend\dist\index.html" (
  pushd frontend
  call npm run build || exit /b 1
  popd
)
".venv\Scripts\python.exe" explorer.py
if errorlevel 1 pause
