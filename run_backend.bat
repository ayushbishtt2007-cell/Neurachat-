@echo off
title NeuraChat AI - Backend Server
echo ========================================================
echo   Starting NeuraChat AI Backend (FastAPI + PyTorch)
echo ========================================================
echo.
cd /d "%~dp0backend"
python -m uvicorn app.main:app --host 127.0.0.1 --port 8080 --reload
pause

