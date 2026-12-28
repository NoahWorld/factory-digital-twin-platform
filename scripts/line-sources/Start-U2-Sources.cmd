@echo off
setlocal
pushd "%~dp0..\.." || exit /b 1
if not defined LINE_MODEL set "LINE_MODEL=%CD%\deploy\local\.local\line-demo\SMT-U2.glb"
if not exist "%LINE_MODEL%" (
  echo SMT-U2.glb not found. Start the U2 demo first or set LINE_MODEL.
  goto failed
)
if not exist "scripts\line-control\node_modules\aedes\package.json" (
  echo Install the local demo dependencies first:
  echo npm ci --prefix scripts/line-control --ignore-scripts --no-audit --no-fund
  goto failed
)
echo Isolated local U2 projects. Press Ctrl+C to stop and clean up.
node scripts\line-sources\start.mjs
if errorlevel 1 goto failed
popd
exit /b 0

:failed
popd
pause
exit /b 1
