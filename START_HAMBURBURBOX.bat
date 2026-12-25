@echo off
setlocal
cd /d "%~dp0"
title HamburburBox Setup and Launcher
where py >nul 2>nul
if not errorlevel 1 (
    set "PYTHON_CMD=py -3"
) else (
    where python >nul 2>nul
    if errorlevel 1 (
        echo Python 3.10 or newer was not found. Install it from python.org and enable Add Python to PATH.
        pause
        exit /b 1
    )
    set "PYTHON_CMD=python"
)
if not exist ".venv\Scripts\python.exe" (
    echo Creating HamburburBox Python environment...
    %PYTHON_CMD% -m venv .venv
    if errorlevel 1 goto failed
)
echo Installing or checking dependencies...
".venv\Scripts\python.exe" -m pip install --upgrade pip
if errorlevel 1 goto failed
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 goto failed
if not exist ".env" copy /y ".env.example" ".env" >nul
echo Starting HamburburBox Launcher...
".venv\Scripts\python.exe" launcher.py
if errorlevel 1 goto failed
exit /b 0
:failed
echo.
echo Setup or startup failed. Read the error above.
pause
exit /b 1
