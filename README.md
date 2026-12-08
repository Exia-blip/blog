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

## 配置结构

按 Stack v4 官方约定拆成 `config/_default/` 多个文件（根目录不放 `hugo.toml`）：

| 文件 | 内容 |
| --- | --- |
| `hugo.toml` | `baseURL` / `title` / 语言 / 分页 / permalinks / outputs |
| `params.toml` | 主题参数、统计开关、widgets、评论、cookie |
| `menu.toml` | 首页、文章、社交链接（页面级菜单写在各页 front matter） |
| `languages.toml` | `zh` 语言块、`hasCJKLanguage`、`locale` |
| `markup.toml` | goldmark（passthrough / unsafe）、代码高亮、TOC |
| `related.toml` | 相关文章权重 |

> `hugo.toml` 里的 `languageCode`、`languageName` 在 0.158 已废弃，改用 `locale` / `label`，否则每次构建 WARN。

## 菜单

主题两个菜单：`menu.main`（文字 + 图标，侧边栏）和 `menu.social`（纯图标，头像下方，`name` 只进 `title`）。

**写法一（推荐）—— 页面类菜单项写各页 front matter**，主题才能判定当前页并输出 `class=current` 高亮：

```yaml
menu:
    main:
        identifier: about      # Item ID，用来保持稳定
        name: 关于
        weight: -100           # 越小越靠前
        params:
            icon: user
```

**写法二 —— 非页面项只能写 `config/_default/menu.toml`**（首页不是 content page，`/post/` 是 section 列表页）。这类菜单项只有在 URL 与当前页完全相等时才会高亮。

| 字段 | 说明 |
| --- | --- |
| `identifier` | 菜单项 ID |
| `name` | 显示文字 |
| `url` | 链接 |
| `weight` | 权重，越小越靠前 |
| `params.icon` | 图标名，对应 `assets/icons/<name>.svg`，未指定回退 `link` |
| `params.newTab` | `true` 时输出 `target="_blank"` |

**自定义图标**：`layouts/_partials/helper/icon.html` 用 `resources.GetMatch "icons/<name>.svg"` 解析，先查**站点** `assets/icons/`，再回退主题 `assets/icons/`（内置 Tabler Icons）。当前「文章」用的就是站点自建的 `assets/icons/file-text.svg`。要加新图标，从 <https://tabler.io/icons> 下载 svg 丢进 `blog/assets/icons/` 即可，不用改模板。

当前状态：主菜单 6 项（首页 / 文章 / 关于 / 归档 / 搜索 / 友链），社交 2 项（GitHub 新标签打开、RSS 订阅）。

## 文案（i18n）

`i18n/zh.toml` 是**站级覆盖**，只写要改的键，未列出的继续用主题 `i18n/zh.toml`。已覆盖：阅读时长、列表计数、代码块「复制代码」、搜索占位符、归档「查看全部」、分页跳转。

## 日期格式

只两个键，Go time layout（**不是 strftime**），写错会原样输出字面量：

```toml
[params.dateFormat]
    published = "2006年1月2日"        # 默认 "Jan 02, 2006"
    lastUpdated = "2006年1月2日 15:04" # 默认 "Jan 02, 2006 15:04 MST"
```

| 占位 | 含义 | | 占位 | 含义 |
| --- | --- | --- | --- | --- |
| `2006` | 四位年 | | `15` | 24 小时制时 |
| `01` | 两位月 | | `04` | 分 |
| `02` | 两位日 | | `MST` | 时区缩写 |
| `Jan` | 英文月缩写 | | `Mon` | 英文星期缩写 |

**影响三处人类可读文本**：列表卡片日期、文章页发布日期、「最后更新」。

机器可读格式单独两个键，同样归 `dateFormat` 管，但默认值必须守规范：

```toml
[params.dateFormat]
    rss     = "Mon, 02 Jan 2006 15:04:05 -0700"   # RFC 822，RSS 2.0 要求
    sitemap = "2006-01-02T15:04:05-07:00"         # W3C Datetime，sitemaps.org 要求
```

- `layouts/rss.xml`：覆盖主题同名文件，`lastBuildDate` 与每个 `pubDate` 都读 `dateFormat.rss`
- `layouts/sitemap.xml`：覆盖 Hugo 内置模板，`lastmod` 读 `dateFormat.sitemap`，保留 `changefreq` / `priority` / 多语言 `xhtml:link`

**别把这两个改成中文**。RSS 规范要求 RFC 822，Search Console 要求 W3C Datetime，改了不是"显示不统一"而是直接解析失败。想验证可以改成 `"2006年1月2日"` 构建一次，`pubDate` 里出现 `2026年12月8日` 就是那个后果。

**模板里必须用 `.Format`，不能用 `time.Format`**：后者按站点语言本地化，`Mon` 会变成「周二」，`Jan` 变成「12月」，RFC 822 直接报废——这坑真踩过。

`<time datetime>`、opengraph `article:published_time` 仍是各自的机器格式，不受 `dateFormat` 影响。归档页年份由 `GroupByDate "2006"` 决定。

「最后更新」默认不出现——主题只在 `Lastmod ≠ Date` 时渲染。`hugo.toml` 里开了 `enableGitInfo = true`，所以**文章改过一次之后就会显示**（时间取该文件最后一次 git 提交，front matter 手写 `lastmod` 优先）。Cloudflare Pages 若是浅克隆拿不到历史，Hugo 回退到 `date`，不会构建失败。

## 日期格式

只两个键，Go time layout（**不是 strftime**），写错会原样输出字面量：

```toml
[params.dateFormat]
    published = "2006年1月2日"        # 默认 "Jan 02, 2006"
    lastUpdated = "2006年1月2日 15:04" # 默认 "Jan 02, 2006 15:04 MST"
```

| 占位 | 含义 | | 占位 | 含义 |
| --- | --- | --- | --- | --- |
| `2006` | 四位年 | | `15` | 24 小时制时 |
| `01` | 两位月 | | `04` | 分 |
| `02` | 两位日 | | `MST` | 时区缩写 |
| `Jan` | 英文月缩写 | | `Mon` | 英文星期缩写 |

**只影响三处人类可读文本**：列表卡片日期、文章页发布日期、「最后更新」。RSS `pubDate`、`sitemap lastmod`、`<time datetime>`、opengraph 全走各自的机器格式，不受这里影响。归档页年份由 `GroupByDate "2006"` 决定，也不读这两个键。

「最后更新」默认不出现——主题只在 `Lastmod ≠ Date` 时渲染。`hugo.toml` 里开了 `enableGitInfo = true`，所以**文章改过一次之后就会显示**（时间取该文件最后一次 git 提交，front matter 手写 `lastmod` 优先）。Cloudflare Pages 若是浅克隆拿不到历史，Hugo 回退到 `date`，不会构建失败。

## 页眉 / 页脚

Stack 没有独立 header 组件——「页眉」就是左侧边栏（`params.sidebar` 控制头像 / 标题 / 副标题 / 紧凑模式）。可插代码的位置一共四个：

| 用途 | 文件 |
| --- | --- |
| `<head>` 里的样式 / 脚本 | `layouts/_partials/head/custom.html`（访问统计埋点在这） |
| 自定义字体 `preload` | `layouts/_partials/head/custom-font.html` |
| 页脚结构（统计 / 导航 / 备案） | `layouts/_partials/footer/extra.html` |
| 页脚脚本（`</body>` 前） | `layouts/_partials/footer/custom.html` |
| 顶部公告条（本站在主题外加的） | `layouts/_partials/header/custom.html` |

页脚内容全部由配置驱动，不写死在模板里：

```toml
[params.footer]
    since = 2026
    # 主题原生位，支持行内 HTML，显示在「使用 Hugo 构建」上方
    customText = '本站文字按 <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">CC BY-NC-SA 4.0</a> 授权，转载请注明出处。'

    [params.footer.custom]
        enabled = true
        showStats = true     # 文章数 / 标签数 / 最近更新
        links = [
            { name = "RSS", url = "/index.xml" },
            { name = "站点地图", url = "/sitemap.xml" },
            { name = "关于", url = "/about/" },
        ]
        icp = ""             # ICP 备案号，留空不输出
        police = ""          # 公安备案，填完整 HTML，留空不输出
        scripts = ""         # 第三方挂件 / 统计脚本，raw HTML
```

顶部公告条默认关闭，开法：

```toml
[params.header.notice]
    enabled = true
    text = "新文章：xxx"
    link = "/p/xxx/"
    linkText = "去看看"
    until = "2026-12-31T00:00:00+08:00"   # 过期自动不渲染，留空永久
    dismissible = true                     # 用户可关，localStorage 记住
```

样式都在 `assets/scss/custom.scss` 末尾（`.footer-custom` / `.site-notice`），只吃主题 CSS 变量，深浅色自动跟随。

一个维护点：`layouts/_partials/footer/footer.html` 是**覆盖主题的同名文件**，改动只有最后一行插入 `footer/extra.html`（这样页脚块和版权行同处 `site-footer` 内，横向对齐天然一致）。升级主题时 diff 一下这个文件即可。

## 字体

自托管，不请求 Google Fonts：

- `static/fonts/` 放 woff2（Inter 400/500/700 + JetBrains Mono 400/700，均 latin 子集）
- `layouts/_partials/head/custom-font.html` 做 `preload`
- `assets/scss/custom.scss` 定义 `@font-face` 并覆盖主题的 `--base-font-family` / `--code-font-family`
- 中文走系统字体栈（苹方 / 微软雅黑 / 思源），不塞 CJK webfont —— 那种一个文件就 5 MB 起

换字体：把新 woff2 丢进 `static/fonts/`，改 `custom.scss` 里的 `src` 和变量即可。

## 访问统计

自建，不依赖第三方：Cloudflare Worker + KV，代码在 `analytics/`。

| 项 | 值 |
| --- | --- |
| Worker | `exia-analytics` → <https://exia-analytics.meitu.workers.dev> |
| 面板 | <https://exia-analytics.meitu.workers.dev>（自带 HTML 面板，含 30 天走势 / 热门页 / 来源） |
| 接口 | `GET /stats?days=30` 返回 JSON |
| KV | `blog-analytics` · `c023975c08a74159ad9e419963bfd814` |

埋点在 `layouts/_partials/head/custom.html`：`navigator.sendBeacon` 上报 `{p: pathname, r: referrer.hostname}`，用 `text/plain` 避免 CORS 预检；localhost 与 DNT 不报。关掉：`params.toml` → `[params.analytics] enabled = false`。

重新部署 Worker：

```bash
cd analytics && wrangler deploy
```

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

**别加 `--baseURL $CF_PAGES_URL`** —— 那会让每次构建的 canonical / og:url 指向 `xxxx.blog-err.pages.dev` 这次部署的子域，而不是生产域名。`baseURL` 只在 `config/_default/hugo.toml` 里维护一份。

`git submodule` 由 Cloudflare 自动拉取，仓库里必须提交 `.gitmodules` 和主题目录的 gitlink。

## 换自定义域名

1. Cloudflare Pages → `blog` → Custom domains → 添加域名（域名 DNS 要在同一个 Cloudflare 账号下，自动加 CNAME）
2. 改 `config/_default/hugo.toml` 的 `baseURL` 为新域名 → `git push`
3. 等证书状态变 Active

## 目录说明

```text
config/_default/  站点配置（hugo / params / menu / languages / markup / related）
content/post/     文章，一篇文章一个目录 + index.md
content/page/     独立页面（about / archives / search / links）
i18n/zh.toml      站级文案覆盖（只写要改的键）
assets/scss/      custom.scss —— 字体 @font-face 与主题变量覆盖
assets/img/       需要 Hugo 处理的图片（头像走这里）
static/fonts/     自托管 woff2
static/           原样拷贝（favicon、_headers）
layouts/          覆盖主题模板（head/custom.html 埋点、head/custom-font.html preload）
analytics/        访问统计 Worker + wrangler.toml
scripts/          deploy.sh 部署脚本、gen-assets.mjs 占位图生成
```

## 待办（自己填）

- [ ] `config/_default/hugo.toml` 的 `title`、`params.toml` 的 `sidebar.subtitle` 换成自己的
- [ ] `[[menu.social]]` 的 GitHub 地址
- [ ] giscus 评论区：`params.comments.enabled = true` 并填 4 个 ID
- [ ] 自定义域名：Cloudflare Pages → Custom domains，同时改 `baseURL`
- [ ] 头像：替换 `assets/img/avatar.png`（512×512）
