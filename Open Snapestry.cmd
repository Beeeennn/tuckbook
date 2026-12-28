@echo off
setlocal
set "demo=%~dp0Snapestry-Demo.htm"
if not exist "%demo%" set "demo=%~dp0Snapestry.html"
for %%B in ("%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" "%LocalAppData%\Google\Chrome\Application\chrome.exe") do (
  if exist "%%~B" (
    start "" "%%~B" "%demo%"
    exit /b 0
  )
)
echo To open the Snapestry demo, drag the .htm file in this folder into Edge or Chrome.
pause
