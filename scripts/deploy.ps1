<#
.SYNOPSIS
    一条命令把站点推到 GitHub，并（可选）直接发布到 Cloudflare Pages。

.DESCRIPTION
    1. 校验/补全 Hugo、Dart Sass、gh CLI
    2. 把 baseURL 改写为 https://<repo>.pages.dev/
    3. git 初始化 + 提交 + 创建 GitHub 仓库 + push
    4. 若环境里有 CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID，直接 wrangler 上传 public/
       否则打印 Cloudflare Dashboard 连接 Git 仓库的操作步骤

.EXAMPLE
    .\scripts\deploy.ps1 -Repo my-blog

.EXAMPLE
    $env:CLOUDFLARE_API_TOKEN = "xxx"; $env:CLOUDFLARE_ACCOUNT_ID = "yyy"
    .\scripts\deploy.ps1 -Repo my-blog
#>
param(
    [string]$Repo = "blog",
    [ValidateSet("public", "private")][string]$Visibility = "public",
    [string]$SiteTitle = "",
    [switch]$SkipCloudflare
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Info($msg) { Write-Host "[deploy] $msg" -ForegroundColor Cyan }
function Warn($msg) { Write-Host "[deploy] $msg" -ForegroundColor Yellow }
function Fail($msg) { Write-Host "[deploy] $msg" -ForegroundColor Red; exit 1 }

# --------------------------------------------------------------------------
# 1. 工具链
# --------------------------------------------------------------------------
$toolDirs = @("C:\Users\Exia\tools\hugo", "C:\Users\Exia\tools\sass\dart-sass", "C:\Users\Exia\tools\gh\bin")
foreach ($d in $toolDirs) { if (Test-Path $d) { $env:PATH = "$d;$env:PATH" } }

if (-not (Get-Command hugo -ErrorAction SilentlyContinue)) {
    Fail "找不到 hugo。请把 hugo.exe 所在目录加入 PATH，或安装到 C:\Users\Exia\tools\hugo"
}
if (-not (Get-Command sass -ErrorAction SilentlyContinue)) {
    Warn "找不到 dart-sass，主题的 SCSS 会编译失败。下载：https://github.com/sass/dart-sass/releases"
}
Info ("hugo  " + (& hugo version))

# --------------------------------------------------------------------------
# 2. gh 登录状态
# --------------------------------------------------------------------------
if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
    Fail "找不到 gh。安装：winget install --id GitHub.cli  或解压 gh_*_windows_amd64.zip"
}
$authOk = $false
try { & gh auth status *> $null; $authOk = ($LASTEXITCODE -eq 0) } catch { $authOk = $false }
if (-not $authOk) {
    Warn "GitHub CLI 未登录。请先执行一次交互登录，然后重跑本脚本："
    Write-Host "    gh auth login --hostname github.com --git-protocol https --web" -ForegroundColor White
    exit 2
}
$ghUser = (& gh api user --jq .login).Trim()
Info "GitHub 账号：$ghUser"

# --------------------------------------------------------------------------
# 3. 改写配置
# --------------------------------------------------------------------------
$pagesUrl = "https://$Repo.pages.dev/"
$cfg = Join-Path $root "hugo.toml"
$raw = Get-Content $cfg -Raw -Encoding UTF8
$raw = [regex]::Replace($raw, '(?m)^baseURL\s*=\s*".*"$', "baseURL = `"$pagesUrl`"")
$raw = [regex]::Replace($raw, '(?m)^(\s*url\s*=\s*)"https://github\.com/yourname"$', "`$1`"https://github.com/$ghUser`"")
if ($SiteTitle) {
    $raw = [regex]::Replace($raw, '(?m)^title\s*=\s*".*"$', "title = `"$SiteTitle`"")
}
[System.IO.File]::WriteAllText($cfg, $raw, (New-Object System.Text.UTF8Encoding($false)))
Info "baseURL -> $pagesUrl"

# --------------------------------------------------------------------------
# 4. 本地构建自检
# --------------------------------------------------------------------------
Info "本地构建自检…"
& hugo --gc --minify *> $null
if ($LASTEXITCODE -ne 0) { Fail "构建失败，先修好再部署。跑 hugo --gc --minify 看报错。" }
Info "构建通过"

# --------------------------------------------------------------------------
# 5. git + GitHub
# --------------------------------------------------------------------------
if (-not (Test-Path (Join-Path $root ".git"))) {
    Info "初始化 git 仓库"
    git init -b main | Out-Null
}
git config user.name  "$ghUser"
git config user.email "$ghUser@users.noreply.github.com"

git add -A
$hasChange = $true
git diff --cached --quiet; if ($LASTEXITCODE -eq 0) { $hasChange = $false }
if ($hasChange) {
    git commit -m "chore: init Hugo site with Stack theme" | Out-Null
    Info "已提交"
} else {
    Info "无变更需要提交"
}

$remoteExists = $false
try { & gh repo view "$ghUser/$Repo" *> $null; $remoteExists = ($LASTEXITCODE -eq 0) } catch { $remoteExists = $false }

if (-not $remoteExists) {
    Info "创建 GitHub 仓库 $ghUser/$Repo ($Visibility)"
    & gh repo create "$Repo" "--$Visibility" --source . --remote origin --push
    if ($LASTEXITCODE -ne 0) { Fail "创建仓库失败" }
} else {
    if (-not (git remote | Select-String -SimpleMatch "origin")) {
        git remote add origin "https://github.com/$ghUser/$Repo.git"
    }
    git push -u origin main
    if ($LASTEXITCODE -ne 0) { Fail "push 失败" }
    Info "已 push 到 https://github.com/$ghUser/$Repo"
}

# --------------------------------------------------------------------------
# 6. Cloudflare Pages
# --------------------------------------------------------------------------
if ($SkipCloudflare) { Info "已跳过 Cloudflare 步骤"; exit 0 }

$token = $env:CLOUDFLARE_API_TOKEN
$account = $env:CLOUDFLARE_ACCOUNT_ID

if ($token -and $account) {
    Info "用 wrangler 直接上传 public/ 到 Cloudflare Pages"
    $env:CLOUDFLARE_API_TOKEN = $token
    $env:CLOUDFLARE_ACCOUNT_ID = $account
    & npx --yes wrangler@latest pages project create $Repo --production-branch main 2>$null
    & npx --yes wrangler@latest pages deploy public --project-name $Repo --branch main --commit-dirty=true
    if ($LASTEXITCODE -ne 0) { Fail "wrangler 上传失败，检查 token 权限（需 Cloudflare Pages:Edit）" }
    Info "已发布：https://$Repo.pages.dev/"
} else {
    Warn "未检测到 CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID，跳过自动发布。"
    Write-Host @"

  两种发布方式，任选其一：

  A. Git 集成（推荐，push 即自动构建）
     1. https://dash.cloudflare.com → Workers & Pages → Create → Pages → Connect to Git
     2. 选仓库 $ghUser/$Repo，分支 main
     3. Framework preset: Hugo
        Build command:       hugo --gc --minify --baseURL `$CF_PAGES_URL
        Build output dir:    public
     4. 环境变量：
        HUGO_VERSION   = 0.171.2
        DART_SASS_VERSION = 1.108.2
     5. Save and Deploy

  B. 令牌直传（改完代码一条命令上线）
     `$env:CLOUDFLARE_API_TOKEN  = "<Pages:Edit 权限的 token>"
     `$env:CLOUDFLARE_ACCOUNT_ID = "<账号 ID>"
     .\scripts\deploy.ps1 -Repo $Repo
"@ -ForegroundColor Gray
}
