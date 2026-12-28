@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0..\.." || exit /b 1
if not exist "scripts\line-control\node_modules\aedes\package.json" goto :setup
if not defined LINE_PYTHON if not exist "deploy\local\.local\line-tools\venv\Scripts\python.exe" goto :setup
node scripts\line-demo\start.mjs --local
if not errorlevel 1 exit /b 0
goto :fail
:setup
echo Please run Setup-U2.cmd first.
:fail
if not defined LINE_NO_PAUSE pause
exit /b 1
