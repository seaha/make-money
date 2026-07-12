$ErrorActionPreference = "Stop"
Write-Host "=== 推送代码到 GitHub ===" -ForegroundColor Cyan
Set-Location "F:\Codex-workspace\make-money"
Remove-Item -Recurse -Force ".git" -ErrorAction SilentlyContinue
git init
git config user.name "seaha"
git config user.email "seaha@users.noreply.github.com"
git add .
git commit -m "id-photo: 证件照AI换底色工具"
git remote add origin https://github.com/seaha/make-money.git
git push -u origin master --force
Write-Host ""
Write-Host "🎉 推送成功!" -ForegroundColor Green
Write-Host "去 https://github.com/seaha/make-money/settings/pages" -ForegroundColor Cyan
Write-Host "选 master 分支 → Save，2分钟后访问:" -ForegroundColor Cyan
Write-Host "https://seaha.github.io/make-money" -ForegroundColor Green
