# Exia 的博客

Hugo + Stack v4 静态博客，托管在 GitHub + Cloudflare Pages。

| | |
| --- | --- |
| 线上 | <https://blog-err.pages.dev/> |
| 源码 | <https://github.com/Exia-blip/blog> |
| 部署 | push 到 `main` 自动构建（Cloudflare Pages Git 集成） |
| Cloudflare 账号 | huaxia2012@gmail.com · `df3b6232a4668484576cb81486c74660` |

> 子域是 `blog-err.pages.dev` —— `blog.pages.dev` 已被别人占用，CF 自动加了后缀。

## 环境

| 组件 | 版本 | 位置 |
| --- | --- | --- |
| Hugo extended | 0.171.2 | `C:\Users\Exia\tools\hugo\hugo.exe` |
| Dart Sass | 1.108.2 | `C:\Users\Exia\tools\sass\dart-sass\sass.bat` |
| Git | 2.55 | 系统 |
| gh CLI | 2.106.1 | `C:\Users\Exia\tools\gh\bin\gh.exe` |

主题：[hugo-theme-stack v4.0.4](https://github.com/CaiJimmy/hugo-theme-stack)（`themes/hugo-theme-stack`，git 克隆固定版本）

> 主题的 SCSS 走 `dart-sass`，**必须**在 PATH 里，否则 `hugo` 直接报 `Dart Sass not found`。

## 日常命令

```bash
# 本地预览（含草稿，改文件自动刷新）
hugo server -D --navigateToChanged

# 构建
hugo --gc --minify

# 新建文章
hugo new content post/my-post/index.md

# 更新主题到最新 tag
cd themes/hugo-theme-stack && git fetch --tags && git checkout v4.0.4 && cd ../..
```

PowerShell 里如果 hugo 不在 PATH：

```powershell
$env:PATH = "C:\Users\Exia\tools\hugo;C:\Users\Exia\tools\sass\dart-sass;$env:PATH"
```

## 初始化并发布

```bash
# 1. 登录 GitHub（只需一次，浏览器里输 8 位码）
gh auth login --hostname github.com --git-protocol https --web

# 2. 建仓 + push（顺手把 baseURL 改成线上域名）
bash scripts/deploy.sh -r blog -d blog-err.pages.dev

# 3. 想让脚本跳过 push、直接上传构建产物到 Cloudflare Pages
export CLOUDFLARE_API_TOKEN=<Pages:Edit 权限的 token>
export CLOUDFLARE_ACCOUNT_ID=<账号 ID>
bash scripts/deploy.sh -r blog -d blog-err.pages.dev
```

脚本做的事：改 `baseURL` 和 social 链接 → 本地构建自检（失败即停）→ git 提交 → 建仓库/push → 有 CF 令牌就 `wrangler pages deploy`，没有就打印 Dashboard 步骤。`-d` 省略时默认用 `<repo>.pages.dev`。

## Cloudflare Pages 构建设置

已通过 API 建好并绑定了仓库（`blog` / `df3b6232a4668484576cb81486c74660`），无需再手动点。

| 项 | 值 |
| --- | --- |
| Framework preset | Hugo |
| Build command | `hugo --gc --minify` |
| Build output directory | `public` |
| `HUGO_VERSION` | `0.171.2` |
| `DART_SASS_VERSION` | `1.108.2` |
| Production branch | `main` |

**别加 `--baseURL $CF_PAGES_URL`** —— 那会让每次构建的 canonical / og:url 指向 `xxxx.blog-err.pages.dev` 这次部署的子域，而不是生产域名。`baseURL` 只在 `hugo.toml` 里维护一份。

`git submodule` 由 Cloudflare 自动拉取，仓库里必须提交 `.gitmodules` 和主题目录的 gitlink。

## 换自定义域名

1. Cloudflare Pages → `blog` → Custom domains → 添加域名（域名 DNS 要在同一个 Cloudflare 账号下，自动加 CNAME）
2. 改 `hugo.toml` 的 `baseURL` 为新域名 → `git push`
3. 等证书状态变 Active

## 目录说明

```text
content/post/     文章，一篇文章一个目录 + index.md
content/page/     独立页面（about / archives / search / links）
assets/img/       需要 Hugo 处理的图片（头像走这里）
static/           原样拷贝的文件（favicon、_headers）
layouts/          覆盖主题模板时才放东西
scripts/          deploy.sh 部署脚本、gen-assets.mjs 占位图生成
```

## 待办（自己填）

- [ ] `hugo.toml` 里 `title`、`params.sidebar.subtitle` 换成自己的
- [ ] `[[menu.social]]` 的 GitHub 地址
- [ ] giscus 评论区：`params.comments.enabled = true` 并填 4 个 ID
- [ ] 自定义域名：Cloudflare Pages → Custom domains，同时改 `baseURL`
- [ ] 头像：替换 `assets/img/avatar.png`（512×512）
