@echo off
REM Android Configuration Verification Script (Windows)
REM This script verifies that all required Android configuration files exist

echo ======================================
echo Android Configuration Verification
echo ======================================
echo.

setlocal enabledelayedexpansion

set "total=0"
set "passed=0"
set "failed=0"

REM Function to check file
:check_file
set /a total+=1
if exist "%~1" (
    echo [OK] %~1
    set /a passed+=1
) else (
    echo [FAIL] %~1
    set /a failed+=1
)
exit /b

echo Checking Android project structure...
echo.

echo Gradle Configuration:
call :check_file "android\build.gradle"
call :check_file "android\settings.gradle"
call :check_file "android\gradle.properties"
call :check_file "android\app\build.gradle"
echo.

echo Android Manifest:
call :check_file "android\app\src\main\AndroidManifest.xml"
echo.

echo Java Source Files:
call :check_file "android\app\src\main\java\com\biosmobile\MainActivity.java"
call :check_file "android\app\src\main\java\com\biosmobile\MainApplication.java"
echo.

echo Resource Files:
call :check_file "android\app\src\main\res\values\strings.xml"
call :check_file "android\app\src\main\res\values\styles.xml"
echo.

echo Gradle Wrapper:
call :check_file "android\gradle\wrapper\gradle-wrapper.properties"
echo.

echo ProGuard Rules:
call :check_file "android\app\proguard-rules.pro"
echo.

echo Signing Keys:
call :check_file "android\app\debug.keystore"
echo.

echo React Native Entry:
call :check_file "index.js"
call :check_file "app.json"
call :check_file "App.tsx"
echo.

echo Optional Configuration:
if exist "android\local.properties" (
    echo [OK] android\local.properties ^(configured^)
) else if exist "android\local.properties.template" (
    echo [WARN] android\local.properties.template ^(needs setup^)
) else (
    echo [WARN] android\local.properties ^(not created^)
)
echo.

echo ======================================
echo Summary:
echo   Total: %total%
echo   Passed: %passed%
if %failed% gtr 0 (
    echo   Failed: %failed%
)
echo ======================================
echo.

if %failed% equ 0 (
    echo All required files are present!
    echo.
    echo Next steps:
    echo 1. Configure android\local.properties with your SDK path
    echo 2. Run: npm run android
    echo    or
    echo 3. Open android\ in Android Studio
) else (
    echo Some files are missing. Please review the failed items above.
    exit /b 1
)

endlocal
