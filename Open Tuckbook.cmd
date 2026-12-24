@echo off
setlocal
set "demo=%~dp0Tuckbook-Demo.htm"
if not exist "%demo%" set "demo=%~dp0Tuckbook.html"
for %%B in ("%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" "%LocalAppData%\Google\Chrome\Application\chrome.exe") do (
  if exist "%%~B" (
    start "" "%%~B" "%demo%"
    exit /b 0
  )
)
echo Open Edge or Chrome and drag Tuckbook-Demo.htm into the browser.
pause
