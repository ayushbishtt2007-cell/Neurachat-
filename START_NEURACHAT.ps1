Write-Host "===================================================================" -ForegroundColor Cyan
Write-Host "                    NeuraChat AI Launcher" -ForegroundColor Cyan
Write-Host "         ChatGPT-style AI with Local LoRA Fine-Tuning" -ForegroundColor Cyan
Write-Host "===================================================================" -ForegroundColor Cyan
Write-Host ""

Set-Location "$PSScriptRoot"

# Resolve custom domain if configured; otherwise fall back safely to 127.0.0.1 (no admin hosts edit needed)
$targetUrl = "http://127.0.0.1:8080"
try {
    $resolved = [System.Net.Dns]::GetHostAddresses("neurachat.local")
    if ($resolved -and $resolved.Count -gt 0) {
        $targetUrl = "http://neurachat.local:8080"
    }
} catch {
    $targetUrl = "http://127.0.0.1:8080"
}

Write-Host "[1/2] Preparing NeuraChat AI on Port 8080..." -ForegroundColor Green
Write-Host "  App URL:    $targetUrl" -ForegroundColor Yellow
Write-Host "  Localhost:  http://localhost:8080" -ForegroundColor Yellow
Write-Host "  Docs:       http://127.0.0.1:8080/docs" -ForegroundColor Yellow
Write-Host ""

# Check if port 8080 is already active so we don't fail with WinError 10048
$alreadyRunning = $false
try {
    $client = New-Object System.Net.Sockets.TcpClient
    $iar = $client.BeginConnect("127.0.0.1", 8080, $null, $null)
    if ($iar.AsyncWaitHandle.WaitOne(400, $false) -and $client.Connected) {
        $alreadyRunning = $true
    }
    $client.Close()
} catch {
    $alreadyRunning = $false
}

if ($alreadyRunning) {
    Write-Host "[2/2] NeuraChat AI is already running on 127.0.0.1:8080. Opening browser..." -ForegroundColor Green
    Start-Process $targetUrl
    exit 0
}

Write-Host "NOTE: PyTorch and AI models take 15-40 seconds to initialize into RAM." -ForegroundColor Gray
Write-Host "Your browser will open automatically once 'http://127.0.0.1:8080' is ready..." -ForegroundColor Gray
Write-Host ""

# Wait briefly in the background for port 8080 before launching the browser
Start-Job -ScriptBlock {
    param($url)
    for ($i = 0; $i -lt 90; $i++) {
        try {
            $c = New-Object System.Net.Sockets.TcpClient
            $ar = $c.BeginConnect("127.0.0.1", 8080, $null, $null)
            if ($ar.AsyncWaitHandle.WaitOne(300, $false) -and $c.Connected) {
                $c.Close()
                Start-Process $url
                return
            }
            $c.Close()
        } catch {}
        Start-Sleep -Seconds 1
    }
} -ArgumentList $targetUrl | Out-Null

Set-Location "$PSScriptRoot\backend"
python -u -m uvicorn app.main:app --host 127.0.0.1 --port 8080
