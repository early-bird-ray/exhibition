@echo off
setlocal
cd /d "%~dp0exhibition-archive"

if not exist "package.json" (
  echo ERROR: package.json not found.
  pause
  exit /b 1
)

where npm >/dev/null 2^>^&1
if errorlevel 1 (
  echo ERROR: npm not found. Please install Node.js LTS.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo Installing dependencies...
  call npm install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)

echo Cleaning up port 5173...
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :5173 ^| findstr LISTENING') do taskkill /F /PID %%a >/dev/null 2^>^&1

echo Starting dev server at http://localhost:5173
echo Browser will open automatically.
echo Press Ctrl+C or close this window to stop.
echo.

call npm run dev

echo.
echo Server stopped.
pause
endlocal
