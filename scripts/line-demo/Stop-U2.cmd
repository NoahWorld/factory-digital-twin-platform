@echo off
setlocal
cd /d "%~dp0..\.." || exit /b 1
set "session=deploy\local\.local\line-demo\windows-session.txt"
if not exist "%session%" exit /b 0
findstr /b /l /c:"running" "%session%" >nul || exit /b 0
>"%session%" echo stop
echo Stopping the local U2 simulator.
