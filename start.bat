@echo off
setlocal DisableDelayedExpansion
pushd "%~dp0" || goto :folder_error

where node.exe >nul 2>&1 || goto :node_error
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" >nul 2>&1 || goto :node_error

node --input-type=module -e "await import('express')" >nul 2>&1
if errorlevel 1 (
    where npm.cmd >nul 2>&1 || goto :npm_error
    echo Installing project dependencies...
    call npm.cmd ci --no-audit --no-fund
    if errorlevel 1 goto :install_error
)

echo Starting Bol ^& Browse...
node --env-file-if-exists=.env server/index.js --open
set "shop_exit=%errorlevel%"
popd
if "%shop_exit%"=="0" exit /b 0
echo.
echo Bol ^& Browse could not finish starting. See the message above.
pause
exit /b %shop_exit%

:node_error
echo Install Node.js 24 or newer and reopen start.bat.
goto :setup_error

:npm_error
echo npm was not found. Reinstall Node.js with npm included and reopen start.bat.
goto :setup_error

:install_error
echo Dependency installation failed. Check the npm message above and try again.
goto :setup_error

:setup_error
popd
pause
exit /b 1

:folder_error
echo Could not open the Bol ^& Browse project folder.
pause
exit /b 1
