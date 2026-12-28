@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0..\.." || exit /b 1
node scripts\line-demo\setup-windows.mjs || goto :fail
call npm.cmd ci --prefix scripts\line-control --ignore-scripts --no-audit --no-fund || goto :fail
echo Ready. Start the local Java API and Web, then run Start-U2.cmd.
if not defined LINE_NO_PAUSE pause
exit /b 0
:fail
echo Setup failed. Check Node.js, npm, Python 3.12 and the log above.
if not defined LINE_NO_PAUSE pause
exit /b 1
