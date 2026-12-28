Write-Host "========================================================" -ForegroundColor Magenta
Write-Host "  Starting NeuraChat AI Frontend (Vite + React)" -ForegroundColor Magenta
Write-Host "========================================================" -ForegroundColor Magenta

Set-Location "$PSScriptRoot\frontend"
npm run dev

