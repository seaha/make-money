$modelsDir = "F:\Codex-workspace\make-money\models"
$tmpDir = "$env:TEMP\mediapipe-extract"

Write-Host "=== 下载完整 MediaPipe 包 ===" -ForegroundColor Cyan

# Step 1: npm pack - download the entire package as .tgz
New-Item -ItemType Directory -Force -Path $tmpDir | Out-Null
Push-Location $tmpDir

Write-Host "执行 npm pack ..." -NoNewline
npm pack @mediapipe/selfie_segmentation --pack-destination $tmpDir 2>$null | Out-Null
$tgz = Get-ChildItem $tmpDir -Filter "*.tgz" | Select-Object -First 1

if (-not $tgz) {
  Write-Host " ❌ npm pack 失败" -ForegroundColor Red
  Pop-Location
  exit
}

Write-Host " OK ($([math]::Round($tgz.Length/1KB)) KB)" -ForegroundColor Green

# Step 2: Extract
Write-Host "解压中..." -NoNewline
tar -xzf $tgz.FullName -C $tmpDir 2>$null
Write-Host " done" -ForegroundColor Green

# Step 3: Copy all files to models/
New-Item -ItemType Directory -Force -Path $modelsDir | Out-Null
$count = 0
Get-ChildItem "$tmpDir/package" -Recurse -File | ForEach-Object {
  $dest = Join-Path $modelsDir $_.Name
  Copy-Item $_.FullName -Destination $dest -Force
  $count++
}

Write-Host ""
Write-Host "✅ 共复制 $count 个文件到 models/ 目录:" -ForegroundColor Green
Get-ChildItem $modelsDir -File | Sort-Object Length -Descending | ForEach-Object {
  Write-Host "  $($_.Name) - $([math]::Round($_.Length/1KB)) KB"
}

# Cleanup
Pop-Location
Remove-Item -Recurse -Force $tmpDir -ErrorAction SilentlyContinue
