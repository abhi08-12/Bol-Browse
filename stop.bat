@echo off
setlocal DisableDelayedExpansion
pushd "%~dp0" || goto :folder_error

where node.exe >nul 2>&1 || goto :node_error
if exist .env (
    node --env-file=.env scripts/stop.js
) else (
    node scripts/stop.js
)
set "shop_exit=%errorlevel%"
popd
if not "%shop_exit%"=="0" pause
exit /b %shop_exit%

:node_error
echo Node.js was not found. Use Ctrl+C in the Bol ^& Browse server window to stop it.
popd
pause
exit /b 1

:folder_error
echo Could not open the Bol ^& Browse project folder.
pause
exit /b 1
