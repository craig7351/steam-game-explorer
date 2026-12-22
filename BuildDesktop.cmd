@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  python -m venv .venv || exit /b 1
)
set "PY=.venv\Scripts\python.exe"
"%PY%" -m pip install --disable-pip-version-check -q -r desktop-requirements.txt || exit /b 1
pushd frontend
call npm ci || exit /b 1
call npm run build || exit /b 1
popd
"%PY%" desktop_icon.py || exit /b 1
"%PY%" -m PyInstaller --noconfirm --windowed --onefile --noupx --log-level WARN --name GameExplorer --specpath build --distpath release --workpath build\work --icon "%CD%\build\GameExplorer.ico" --add-data "%CD%\frontend\dist;frontend\dist" --hidden-import uvicorn.loops.asyncio --hidden-import uvicorn.protocols.http.h11_impl --hidden-import uvicorn.lifespan.on desktop.py
exit /b %errorlevel%
