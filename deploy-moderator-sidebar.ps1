# Deployment script for moderator sidebar access to manual entry
$host_server = "51.210.43.53"
$user = "ubuntu"
$remoteDir = "/home/ubuntu/chryso"

Write-Host "[DEPLOY] Deploying moderator sidebar updates to $host_server..." -ForegroundColor Cyan

# Files to deploy
$files = @(
    "components\UserSidebar.jsx",
    "pages\admin\manual-entry.jsx"
)

# Step 1: Copy the files
Write-Host "`n[STEP 1] Copying modified files..." -ForegroundColor Yellow

foreach ($file in $files) {
    $localPath = "c:\xampp\htdocs\chryso\$file"
    $remotePath = "${remoteDir}/$($file -replace '\\', '/')"
    
    Write-Host "  -> $file..." -ForegroundColor Gray
    
    if (-not (Test-Path $localPath)) {
        Write-Host "  [ERROR] File not found: $localPath" -ForegroundColor Red
        exit 1
    }
    
    # Copy file using SCP
    scp -o StrictHostKeyChecking=accept-new "$localPath" "${user}@${host_server}:${remotePath}" 2>&1
    
    if ($LASTEXITCODE -ne 0) {
        Write-Host "  [ERROR] Failed to copy $file" -ForegroundColor Red
        exit 1
    }
    
    Write-Host "  [OK] Copied successfully" -ForegroundColor Green
}

# Step 2: Build and restart
Write-Host "`n[STEP 2] Building and restarting application..." -ForegroundColor Yellow
ssh -o StrictHostKeyChecking=accept-new "${user}@${host_server}" @"
cd ${remoteDir}
echo 'Building Next.js application...'
npm run build
echo 'Restarting PM2...'
pm2 restart chryso
sleep 3
echo 'Recent logs:'
pm2 logs chryso --lines 30 --nostream | tail -20
"@

if ($LASTEXITCODE -eq 0) {
    Write-Host "`n[SUCCESS] Deployment complete!" -ForegroundColor Green
    Write-Host "`n[CHANGES] Deployed:" -ForegroundColor Cyan
    Write-Host "  * UserSidebar: Added 'Encodage Manuel' link for moderators" -ForegroundColor Gray
    Write-Host "  * manual-entry page: Now accessible to moderators" -ForegroundColor Gray
    Write-Host "`n[TEST] To verify:" -ForegroundColor Cyan
    Write-Host "  1. Login as a moderator user" -ForegroundColor Gray
    Write-Host "  2. Open the sidebar menu" -ForegroundColor Gray
    Write-Host "  3. Look for 'Encodage Manuel' link" -ForegroundColor Gray
    Write-Host "  4. Verify access to manual entry tool" -ForegroundColor Gray
} else {
    Write-Host "[WARNING] Deployment finished with errors" -ForegroundColor Yellow
    Write-Host "Check the logs above for details" -ForegroundColor Yellow
}
