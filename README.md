# 石井的博客

Hugo + Stack v4 静态博客，托管在 GitHub + Cloudflare Pages。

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

# 2. 建仓 + push（顺手把 baseURL 改成 https://<repo>.pages.dev/）
bash scripts/deploy.sh -r blog

# 3. 想让脚本直接上传到 Cloudflare Pages
export CLOUDFLARE_API_TOKEN=<Pages:Edit 权限的 token>
export CLOUDFLARE_ACCOUNT_ID=<账号 ID>
bash scripts/deploy.sh -r blog
```

脚本做的事：改 `baseURL` 和 social 链接 → 本地构建自检（失败即停）→ git 提交 → 建仓库/push → 有 CF 令牌就 `wrangler pages deploy`，没有就打印 Dashboard 步骤。

## Cloudflare Pages 构建设置

Dashboard → Workers & Pages → Create → Pages → Connect to Git。

| 项 | 值 |
| --- | --- |
| Framework preset | Hugo |
| Build command | `hugo --gc --minify --baseURL $CF_PAGES_URL` |
| Build output directory | `public` |
| `HUGO_VERSION` | `0.171.2` |
| `DART_SASS_VERSION` | `1.108.2` |

`git submodule` 由 Cloudflare 自动拉取，仓库里必须提交 `.gitmodules` 和主题目录的 gitlink。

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
