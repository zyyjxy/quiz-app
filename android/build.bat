@echo off
setlocal

set "JAVA_HOME=E:\agent\workforce\_tools\jdk-21"
set "ANDROID_HOME=E:\agent\workforce\_tools\android-sdk"
set "ANDROID_USER_HOME=E:\agent\workforce\_tools\android-home"
set "GRADLE_USER_HOME=E:\agent\workforce\_tools\gradle-home"
set "TEMP=E:\agent\workforce\_tools\tmp"
set "TMP=E:\agent\workforce\_tools\tmp"
set "ANDROID_SDK_ROOT="
set "ANDROID_PREFS_ROOT="
set "ANDROID_SDK_HOME="
set "ANDROID_AVD_HOME="

cd /d "%~dp0"

call gradlew.bat assembleDebug assembleRelease --console=plain
if errorlevel 1 (
  echo.
  echo BUILD FAILED
  exit /b 1
)

copy /y "app\build\outputs\apk\debug\app-debug.apk" "quiz-app-debug.apk" >nul
if exist "app\build\outputs\apk\release\app-release.apk" (
  copy /y "app\build\outputs\apk\release\app-release.apk" "quiz-app-release.apk" >nul
)

echo.
echo BUILD OK
dir /b quiz-app-*.apk

rem write SHA256 checksum files
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0sha256.ps1"
echo done.

endlocal
