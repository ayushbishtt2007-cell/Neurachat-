@echo off
title NeuraChat AI Launcher
echo ========================================================
echo   Launching NeuraChat AI (Backend + Frontend)
echo ========================================================
echo.
echo Starting Backend in a separate window...
start "NeuraChat AI Backend" cmd /c "run_backend.bat"

timeout /t 3 /nobreak >nul

echo Starting Frontend in a separate window...
start "NeuraChat AI Frontend" cmd /c "run_frontend.bat"

echo.
echo NeuraChat AI is starting!
echo Backend:  http://127.0.0.1:8080
echo Frontend: http://localhost:5173
echo.
pause

