@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22 or newer from https://nodejs.org/ and run this file again.
  pause
  exit /b 1
)
node -e "if(Number(process.versions.node.split('.')[0])<22){console.error('Node.js 22 or newer is required.');process.exit(1)}"
if errorlevel 1 goto :failed
if not exist "node_modules\three\package.json" (
  call npm.cmd ci
  if errorlevel 1 goto :failed
)
if not defined UGN_WORLD_SOURCE_DIR if exist "artifacts\nyc-citywide\compiled\manifest.json" set "UGN_WORLD_SOURCE_DIR=artifacts/nyc-citywide/compiled"
if defined UGN_WORLD_SOURCE_DIR echo Validating and building the selected local world.
node tools\windows-build.mjs
if errorlevel 1 goto :failed
echo Open http://127.0.0.1:4174/ in your browser.
echo Keep this window open while playing. Press Ctrl+C to stop the server.
if not defined UGN_NO_BROWSER start "" "http://127.0.0.1:4174/"
node node_modules\http-server\bin\http-server public -a 127.0.0.1 -p 4174 -c-1
if errorlevel 1 goto :failed
exit /b 0
:failed
echo The game could not start. Review the error above.
pause
exit /b 1
