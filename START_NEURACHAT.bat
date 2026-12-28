@echo off
title NeuraChat AI - Unified Server
cls
echo ===================================================================
echo                     NeuraChat AI Launcher
echo          ChatGPT-style AI with Local LoRA Fine-Tuning
echo ===================================================================
echo.
echo [1/3] Checking project directory...
cd /d "%~dp0"

echo [2/3] Preparing AI Backend & Web Interface...
echo       (Serving React Chatbot UI + FastAPI + PyTorch Engine)
echo.
echo ===================================================================
echo   NeuraChat URL:       http://127.0.0.1:8080
echo   Localhost URL:       http://localhost:8080
echo   API Docs URL:        http://127.0.0.1:8080/docs
echo ===================================================================
echo.
echo [3/3] Starting server...
echo NOTE: Initializing PyTorch ^& AI models takes 15-40 seconds on first load.
echo Once you see 'Uvicorn running on http://127.0.0.1:8080', open your browser!
echo.
start "" "http://127.0.0.1:8080"

cd backend
python -u -m uvicorn app.main:app --host 127.0.0.1 --port 8080

pause

