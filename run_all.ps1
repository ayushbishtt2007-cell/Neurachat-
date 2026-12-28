Write-Host "========================================================" -ForegroundColor Green
Write-Host "  Launching NeuraChat AI (Backend & Frontend)" -ForegroundColor Green
Write-Host "========================================================" -ForegroundColor Green

Start-Process powershell -ArgumentList "-NoExit", "-File", "$PSScriptRoot\run_backend.ps1"
Start-Sleep -Seconds 3
Start-Process powershell -ArgumentList "-NoExit", "-File", "$PSScriptRoot\run_frontend.ps1"

Write-Host "`nNeuraChat AI is starting up!" -ForegroundColor Yellow
Write-Host "Backend API:  http://127.0.0.1:8080" -ForegroundColor Cyan
Write-Host "Frontend App: http://localhost:5173`n" -ForegroundColor Magenta

