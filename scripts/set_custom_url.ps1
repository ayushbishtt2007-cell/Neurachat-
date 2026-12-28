$hostsPath = "$env:SystemRoot\System32\drivers\etc\hosts"

Write-Host "Updating Windows Hosts file at $hostsPath..." -ForegroundColor Cyan

try {
    $content = Get-Content -Path $hostsPath -Raw -ErrorAction Stop
    if ($content -notmatch "neurachat\.local") {
        $entries = "`r`n127.0.0.1 neurachat.local`r`n127.0.0.1 neurachat.ai`r`n"
        Add-Content -Path $hostsPath -Value $entries -ErrorAction Stop
        Write-Host "SUCCESS: Successfully added 'neurachat.local' and 'neurachat.ai'!" -ForegroundColor Green
    } else {
        Write-Host "INFO: 'neurachat.local' is already configured in your hosts file." -ForegroundColor Yellow
    }
    Write-Host ""
    Write-Host "You can now open your chatbot at: http://neurachat.local:8080" -ForegroundColor Green
} catch {
    Write-Host "ERROR: $($_.Exception.Message)" -ForegroundColor Red
}
