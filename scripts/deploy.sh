#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# 一条命令：建 GitHub 仓库 + push，可选直接发布到 Cloudflare Pages
#
#   bash scripts/deploy.sh -r blog
#   CLOUDFLARE_API_TOKEN=xxx CLOUDFLARE_ACCOUNT_ID=yyy bash scripts/deploy.sh -r blog
#
# 选项：
#   -r <name>    仓库名，默认 blog（同时决定默认域名 https://<name>.pages.dev/）
#   -p           私有仓库
#   -t <title>   站点标题
#   -d <domain>  线上域名，默认 <repo>.pages.dev（CF 分配的子域可能带后缀，用它覆盖）
#   -s           跳过 Cloudflare 步骤
# ---------------------------------------------------------------------------
set -euo pipefail

REPO="blog"
VISIBILITY="public"
TITLE=""
DOMAIN=""
SKIP_CF=0

while getopts "r:pt:d:sh" opt; do
    case $opt in
        r) REPO="$OPTARG" ;;
        p) VISIBILITY="private" ;;
        t) TITLE="$OPTARG" ;;
        d) DOMAIN="$OPTARG" ;;
        s) SKIP_CF=1 ;;
        h) sed -n '2,14p' "$0"; exit 0 ;;
        *) exit 1 ;;
    esac
done

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

info() { printf '\033[36m[deploy]\033[0m %s\n' "$*"; }
warn() { printf '\033[33m[deploy]\033[0m %s\n' "$*"; }
fail() { printf '\033[31m[deploy]\033[0m %s\n' "$*"; exit 1; }

# --- 1. 工具链 -------------------------------------------------------------
for d in "/c/Users/Exia/tools/hugo" "/c/Users/Exia/tools/sass/dart-sass" "/c/Users/Exia/tools/gh/bin"; do
    [ -d "$d" ] && PATH="$d:$PATH"
done
export PATH

command -v hugo >/dev/null || fail "找不到 hugo，把 hugo.exe 目录加进 PATH"
if ! command -v sass >/dev/null && [ ! -f "/c/Users/Exia/tools/sass/dart-sass/sass.bat" ]; then
    warn "找不到 dart-sass，主题 SCSS 编译会失败"
fi
info "hugo  $(hugo version | cut -d' ' -f2)"

# --- 2. gh 登录 ------------------------------------------------------------
command -v gh >/dev/null || fail "找不到 gh。装：https://github.com/cli/cli/releases"
if [ -n "${GH_TOKEN:-}" ]; then
    GH_USER="$(gh api user --jq .login)" || fail "GH_TOKEN 无效"
elif gh auth status >/dev/null 2>&1; then
    GH_USER="$(gh api user --jq .login)"
else
    warn "GitHub CLI 未登录。先跑一次："
    echo "    gh auth login --hostname github.com --git-protocol https --web"
    exit 2
fi
info "GitHub 账号：$GH_USER"

# --- 3. 改配置 -------------------------------------------------------------
PAGES_URL="https://${DOMAIN:-${REPO}.pages.dev}/"
python - "$REPO" "$GH_USER" "$TITLE" "$PAGES_URL" <<'PY'
import re, sys, pathlib
repo, user, title, pages_url = sys.argv[1:5]
p = pathlib.Path("config/_default/hugo.toml")
s = p.read_text(encoding="utf-8")
s = re.sub(r'(?m)^baseURL\s*=\s*".*"$', f'baseURL = "{pages_url}"', s, count=1)
s = re.sub(r'(?m)^(\s*url\s*=\s*)"https://github\.com/yourname"$', rf'\1"https://github.com/{user}"', s)
if title:
    s = re.sub(r'(?m)^title\s*=\s*".*"$', f'title = "{title}"', s, count=1)
p.write_text(s, encoding="utf-8", newline="\n")
PY
info "baseURL -> $PAGES_URL"

# --- 4. 本地构建自检 -------------------------------------------------------
info "本地构建自检…"
hugo --gc --minify >/dev/null || fail "构建失败。跑 hugo --gc --minify 看报错"
info "构建通过"

# --- 5. git + GitHub -------------------------------------------------------
[ -d .git ] || { git init -b main >/dev/null; info "git 已初始化"; }
cur=$(git branch --show-current)
if [ "$cur" != "main" ]; then git branch -m "$cur" main; info "分支 $cur -> main"; fi
git config user.name "$GH_USER"
git config user.email "${GH_USER}@users.noreply.github.com"

git add -A
if git diff --cached --quiet; then
    info "无变更需要提交"
else
    git commit -q -m "chore: 更新站点配置"
    info "已提交"
fi

if gh repo view "$GH_USER/$REPO" >/dev/null 2>&1; then
    git remote get-url origin >/dev/null 2>&1 || git remote add origin "https://github.com/$GH_USER/$REPO.git"
    info "仓库已存在，推送变更"
else
    info "创建仓库 $GH_USER/$REPO ($VISIBILITY)"
    gh repo create "$REPO" "--$VISIBILITY" --source . --remote origin
    info "已创建 -> https://github.com/$GH_USER/$REPO"
fi

# push：有 GH_TOKEN 时用一次性的 Basic 头，不把令牌写进 remote
if [ -n "${GH_TOKEN:-}" ] && ! gh auth status >/dev/null 2>&1; then
    AUTH=$(printf 'x-access-token:%s' "$GH_TOKEN" | base64 -w0)
    git -c http.extraheader="Authorization: Basic $AUTH" push -u origin main
else
    git push -u origin main
fi
info "已 push -> https://github.com/$GH_USER/$REPO"

# --- 6. Cloudflare Pages ---------------------------------------------------
[ "$SKIP_CF" -eq 1 ] && { info "跳过 Cloudflare"; exit 0; }

if [ -n "${CLOUDFLARE_API_TOKEN:-}" ] && [ -n "${CLOUDFLARE_ACCOUNT_ID:-}" ]; then
    export CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID
    info "wrangler 上传 public/ 到 Cloudflare Pages"
    npx --yes wrangler@latest pages project create "$REPO" --production-branch main >/dev/null 2>&1 || true
    npx --yes wrangler@latest pages deploy public --project-name "$REPO" --branch main --commit-dirty=true
    info "已发布 -> $PAGES_URL"
else
    warn "未检测到 CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID，跳过自动发布。"
    cat <<EOF

  两种发布方式，任选其一：

  A. Git 集成（推荐，push 自动构建）
     https://dash.cloudflare.com -> Workers & Pages -> Create -> Pages -> Connect to Git
     仓库 $GH_USER/$REPO，分支 main
       Framework preset   : Hugo
       Build command      : hugo --gc --minify --baseURL \$CF_PAGES_URL
       Build output       : public
       HUGO_VERSION       : 0.171.2
       DART_SASS_VERSION  : 1.108.2

  B. 令牌直传（改完代码一条命令上线）
     export CLOUDFLARE_API_TOKEN=<Pages:Edit 的 token>
     export CLOUDFLARE_ACCOUNT_ID=<账号 ID>
     bash scripts/deploy.sh -r $REPO

EOF
fi
