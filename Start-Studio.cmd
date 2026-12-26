@echo off
setlocal
cd /d "%~dp0" || exit /b 1
python -c "import sys; sys.exit(sys.version_info < (3,10))" || goto python
if exist "web\dist\index.html" goto launch
pushd web || goto failed
call npm.cmd ci --no-audit --no-fund || goto failed
call npm.cmd run build || goto failed
popd
:launch
python app.py
if errorlevel 1 goto failed
exit /b 0
:python
echo Python 3.10+ is required on PATH.
:failed
echo Check the error above. Setup requires Python, Node.js and npm.
pause
exit /b 1
