@echo off
cd /d "%~dp0"

where python >nul 2>nul
if errorlevel 1 (
  echo.
  echo   [ERROR] python not found in PATH.
  echo   Install Python, or just double-click index.html to use the app offline.
  echo.
  pause
  exit /b 1
)

echo.
echo   Quiz App running at  http://127.0.0.1:8848
echo   Keep this window open. Close it to stop the server.
echo.

start "" "http://127.0.0.1:8848"
python -m http.server 8848 --bind 127.0.0.1
