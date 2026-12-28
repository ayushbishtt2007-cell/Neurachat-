Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  Starting NeuraChat AI Backend (FastAPI + PyTorch)" -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan

Set-Location "$PSScriptRoot\backend"
python -m uvicorn app.main:app --host 127.0.0.1 --port 8080 --reload

