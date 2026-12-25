# Exia 的博客

Hugo + [reimu](https://github.com/D-Sketon/hugo-theme-reimu) 静态博客，托管在 GitHub + Cloudflare Pages。

| | |
| --- | --- |
| 线上 | <https://blog-err.pages.dev/> |
| 源码 | <https://github.com/Exia-blip/blog> |
| 部署 | push 到 `main` 自动构建（Cloudflare Pages Git 集成） |
| Cloudflare 账号 | huaxia2012@gmail.com · `df3b6232a4668484576cb81486c74660` |

> 子域是 `blog-err.pages.dev` —— `blog.pages.dev` 已被别人占用，CF 自动加了后缀。

## 主题

| | |
| --- | --- |
| 主题 | [hugo-theme-reimu v0.16.1](https://github.com/D-Sketon/hugo-theme-reimu)（MIT），来源提交 `3be8426` |
| 位置 | `themes/hugo-theme-reimu/`，**普通目录 vendored 进仓库**，不是 submodule |
| 要求 | Hugo **extended** ≥ 0.158.0（本地 0.171.2 满足，短代码/TS/SCSS 全走内置管道） |
| 切换点 | `config/_default/hugo.toml` 的 `theme = "hugo-theme-reimu"` 一行 |

**为什么 vendored 而不是 submodule**：Cloudflare Pages 构建时不能保证拿到 submodule 权限，vendored 目录最省事。代价是升级要手动：

```bash
# 升级：整目录替换后，必须重新核对下面「站点层覆盖清单」里每个文件的 diff
mv themes/hugo-theme-reimu themes/_reimu-old
tar xzf <新版本 tarball> -C themes && mv themes/D-Sketon-hugo-theme-reimu-* themes/hugo-theme-reimu
rm -rf themes/hugo-theme-reimu/{images,_example,.github,static/resources}
```

> **`static/resources/` 一定要删**：主题自带 13 MB 第三方库（twikoo / live2d / aplayer / photoswipe 旧壳…），本站一条都没引用，留着就是纯打包体积（实测 `public/` 从 23 MB 降到 9.7 MB）。

旧主题 `themes/hugo-theme-stack/`（submodule，v4.0.4）仍在仓库里，仅作回退依据；把 `theme` 改回 `hugo-theme-stack` 并取回已被删的 Stack 期覆盖文件即可切回去（`git log` 里都能捞）。

## 站点层覆盖清单（改主题前后必看）

Hugo 的覆盖是**文件级**的：项目层 `layouts/`、`assets/` 同名文件顶掉主题同名文件；`static/`、`data/`、`i18n/`、`config/_default/` 是合并语义。下表是当前所有覆盖，每一条都只差一两行，升级后逐个 diff 即可：

| 文件 | 做了什么 |
| --- | --- |
| `layouts/partials/head.html` | 只改一处：iconfont `preload` 从 `//at.alicdn.com/...` 改成本站 `/fonts/iconfont.woff2` |
| `layouts/partials/article.html` | 整份复制自主题，正文后插入 `partial "pitfalls.html"`（渲染 front matter 的 `pitfalls`） |
| `layouts/partials/post.html` | 列表卡片的「更新时间」只在 `Lastmod ≠ Date` 时输出，避免两行一模一样的日期 |
| `layouts/partials/post/date.html` | 同上，文章页那一处 |
| `layouts/partials/post/comment.html` | 整份复制自主题，只改一处：`localhost` 下 `serverURL` 走同源 `/wl-v2`，否则本地预览会被 CORS 拦 |
| `layouts/partials/pitfalls.html` | 站内自建：`<div class="article-pitfalls">` 列表，标题走 `i18n "pitfalls"` |
| `layouts/post/list.html` | 新增：`/post/` 这个 section 的列表页，复用主题 `partials/list.html` 的按月分组 + 分页 |
| `layouts/page/search.html` | 新增：本地索引搜索页（见下「搜索」） |
| `assets/css/iconfont.scss` | 整份复制，只改 `$icon-url` 指向本站字体 |
| `assets/css/site.css` | 站内补丁集合：字体 `@font-face`、`.article-pitfalls`、搜索页样式、表格横滚、移动端断点 |
| `static/fonts/iconfont.woff2` | 与主题 `icon_font: 4552607_ex15nbittbh` 同一个文件，10 KB |
| `data/vendor.yml` | 主题全部第三方依赖的地址表，本站把用到的 9 条改成 `local|`（见下） |
| `data/covers.yml` | 36 张站内封面池，替掉主题默认的单张外链封面 |
| `i18n/zh-CN.yml` | 只补 `posts` / `labs` / `pitfalls` 三个键 |
| `content/archives/_index.md` | `type: archives`，让主题 `layouts/archives/section.html` 接管 `/archives/` |
| `content/page/_index.md` | `build: {render: never, list: never}`，阻止 `/page/` 变成空 section |

## 第三方依赖全部本地化

主题默认从 `npm.webcache.cn` / `cdn.jsdelivr.net` 拉 20+ 个库。实测 `npm.webcache.cn` 对下列资源**全部 403**（0.04–0.28 s 返回），所以用到的 9 条一律落到 `static/`，`data/vendor.yml` 里改前缀 `local|`（`local: /`）：

| 依赖 | 本地路径 | 备注 |
| --- | --- | --- |
| lazysizes 5.3.2 | `/vendor/lazysizes.min.js` | 图片懒加载，卡片和头像都靠它 |
| clipboard 2.0.11 | `/vendor/clipboard.min.js` | 代码块复制 |
| pace-js 1.2.4 | `/vendor/pace.min.js` | 顶部加载进度 |
| mouse-firework 0.2.0 | `/vendor/mouse-firework.umd.js` | 点击烟花 |
| @reimujs/aos 0.1.3 | `/vendor/aos.css` | **只有 CSS 是外链**，`aos.js` 由主题自己的 `assets/js/aos.ts` 编译产出 |
| photoswipe 5.4.4 | `/vendor/photoswipe.css`、`/vendor/photoswipe.esm.min.js`、`/vendor/photoswipe-lightbox.esm.min.js` | 图片灯箱；ESM 走 `import`，因为 `vendorLocalCheck` 认 `local|` |
| katex 0.16.47 | `/katex/katex.min.css` + 本地 `fonts/`（20 个 woff2） | CSS 无条件 `preload`；`math.katex.enable = false`，没有文章用公式 |
| busuanzi 2.3.0 | 已停用 | 见「访问统计」 |

SRI 全部保留且**逐条核对过**：`openssl dgst -sha384 -binary | openssl base64 -A` 的结果与 `data/vendor.yml` 里 `integrity` 逐字节一致（同源资源带 SRI 也有效，等于防止误改）。

实测结果：文章页、列表页、归档、搜索、404 的**跨域请求数为 0**；只有评论页（文章 / 关于 / 友链）会往 `https://blog-err.pages.dev/wl-api/*` 发请求，那是同域。

## 搜索

主题只内置 Algolia（要账号 + 上传索引），本站改成**构建期本地索引 + 零依赖前端过滤**：

- `layouts/page/search.html` 在构建时把 `site.RegularPages` 压成 JSON 塞进页面（`{{ $idx | jsonify | safeJS }}`）
- 前端 `document.createElement` + `textContent` 渲染，不用 `innerHTML`，标题/摘要里的尖括号不会变成标签
- 支持 `/search/?q=xxx` 直达

查询里踩过的三处，改这个文件前先读：

1. **`$idx` 必须在 `define "main"` 内部构造**。`define` 和文件顶层不共享变量作用域，放外面就是 `undefined variable "$idx"`。
2. **`jsonify` 会被模板上下文再包一层引号**，`JSON.parse` 拿到的是字符串而不是数组。加 `| safeJS`，前端再加 `Array.isArray` 兜底二次 parse。
3. **摘要字段要 `htmlUnescape`**，否则摘要里出现 `&#xA;` 这类实体。
4. 搜索页 front matter 的 `outputs` **只能写 `html`**：主题没有 `list.algolia.json` 模板，留着 `json` 就是 `found no layout file for "json"`。

## 评论（Waline）

数据面是两个同域反代（`/wl-v2/*` 给站内客户端，`/wl-api/*` 给管理后台）→ 自建 Waline 服务，
前端是本地 ESM 客户端。

**reimu 下的三个关键点**：

1. **`serverURL` 必须写绝对地址**。Waline 内部有个归一化函数（压缩后叫 `z`）——
   `z = e => E(e) ? e : 'https://' + e`，只认带协议的绝对 URL。写 `/wl-api` 会被拼成
   `https:///wl-api`，浏览器解析成 `https://wl-api/comment`，直接 `ERR_NAME_NOT_RESOLVED`。
   所以 `params.yml` 写绝对地址，换域名时**必须同步改这一行**。
2. **客户端必须是 ESM**。主题是 `await import(url)` 后取 `module.init`，UMD 版拿不到。
   `static/waline/waline.esm.js` 就是把 UMD 包一层：`export const init = Waline.init.bind(Waline)`。
3. **要打 `/wl-v2/`，不是 `/wl-api/`** —— 这是踩过一次的坑，两个前缀形状不同：

   | 前缀 | 回源路径 | 响应 | 谁在用 |
   | --- | --- | --- | --- |
   | `/wl-api/*` | 上游 `/api/*` | `{"errno":0,"data":…}` | 管理后台 `/ui`（v3 形状） |
   | `/wl-v2/*` | 上游根挂载 `/*` | **裸 payload，不包 errno** | 站内客户端 v2.15.8 |

   后端 `@waline/worker@0.1.0` 把同一套 handler 挂了两次：
   `addRoutes("/api", false)` 和 `addRoutes("", true)`；后者 `run(handler, deprecated=true)`
   里 `raw=true`，`success()` 直接 `json(data)`。

   而 reimu 钉死的客户端是 `@waline/client@2.15.8`：解包函数只判 `errno` 就原样返回
   body，然后直接读 `body.data / body.count / body.totalPages`；计数是
   `json()` 后 `Array.isArray(e)?e:[e]` 再逐项 `.toString()` 写进 DOM。

   打 `/wl-api`（v3 形状 `data = {page,totalPages,…,data:[]}`）的后果，线上实测：
   评论列表一片空白、控制台 `Spread syntax requires ...iterable[Symbol.iterator]`、
   阅读/评论数显示 `[object Object]`。改成 `/wl-v2` 后三处全好。

   **改这块前先在本地验证**，别靠线上试：`cd comments && npx wrangler dev --local
   --port 8799 --var JWT_TOKEN:<32+ 位>`，然后对比
   `curl localhost:8799/api/comment?type=count&url=/x/` 与 `curl localhost:8799/comment?type=count&url=/x/`
   的返回 —— 前者 `{"errno":0,"data":[0]}`，后者 `0`。

表情包本地化：`static/waline/emojis/{weibo,tieba}`（92 + 57 个文件），`params.yml` 里写站内路径。

**`/wl-api` / `/wl-v2` 只服务同源**：`functions/_lib/waline-proxy.js` 会主动删掉 `access-control-*` 响应头。所以只要页面域名与 `serverURL` 的域名不一致，跨域请求必报 `Failed to fetch`，评论区只剩一个「刷新」按钮。两个来源都踩过：本地普通静态服务器（`python -m http.server`、`hugo server`）从 `localhost` 打线上接口；以及从自定义域名 `exia.pvf.cc` 打写死的 `blog-err.pages.dev`。**后者是线上故障**，不是本地假象 —— 预检 `OPTIONS` 虽然回 204，后续 GET/POST 仍全部被浏览器拦掉。

修法是让 `serverURL` 恒走当前域名：`config/_default/params.yml` 写相对路径 `/wl-v2`，`layouts/partials/post/comment.html` 用 `location.origin` 补成绝对地址（Waline 归一化只认带协议的）。这样 `exia.pvf.cc`、`blog-err.pages.dev`、本地预览三种入口全部同源，共用同一套 Functions。若要改回外部后端，在 `params.yml` 填绝对 URL 即可，模板会原样使用。

### 反馈通知（第三方即时推送）

站内反馈表单提交后，正文落进 Waline 后台的 `/feedback` 聚合页。要第一时间收到而不必主动去后台看，用 `functions/feedback-notify/index.js` —— 反馈落库后前端 `fire-and-forget` `POST /feedback-notify`，由服务端拿密钥推到第三方。**密钥只在 CF Pages 环境变量里，前端零接触**；通知失败不影响「已收到」提示（旁路）。

**配置**（Cloudflare Pages → 项目 → Settings → Environment variables，Production + Preview 都加）：

| 变量 | 说明 |
|---|---|
| `NOTIFY_CHANNEL` | 渠道：`serverchan`（默认，微信 / Server酱³）、`pushplus`（微信）、`feishu`、`dingtalk`、`telegram`、`webhook` |
| `NOTIFY_KEY` | 该渠道凭证：Server酱 SendKey（`SCT...`）/ PushPlus token / 飞书或钉钉完整 webhook URL（或尾段 token）/ Telegram bot token / 自定义 webhook URL |
| `NOTIFY_TARGET` | 仅 Telegram 需要：接收消息的 `chat_id` |

加完触发一次重新部署才生效。**不配也能正常提交反馈**——Function 检测无凭证时静默降级（`notified:false`），不报错。各渠道 payload 与降级 / 校验逻辑用 `probe-notify.mjs` 本地验证（23 项）。

**安全**：只接受同源 POST（校验 `Origin`），body 上限 4 KB，上游失败吞掉不回传详情，避免被当开放通知代理滥用。

---

**后台 OAuth 登录为什么可能撞 404**：管理面板正确的入口是 `/ui/`，其反代（`functions/ui/[[path]].js`）会把 dashboard 注入的 `window.serverURL` 从 `/api/` 改写成 `/wl-api/`。但如果落在野生后台路径（历史链接 / 缓存 / 从 `/wl-v2/ui` 透出来的旧页面），面板按原生 `/api/oauth` 发请求——本站原本只有 `/wl-api`、`/wl-v2`，于是 404。修法两层：`functions/api/[[path]].js` 兼容路由兜底 `/api/*`；`functions/_lib/waline-proxy.js` 的 `rewriteLocation` 把 OAuth 302 里**埋在 `redirect` 参数中的上游回调域名**（编码形态）换成本站——否则 GitHub 授权后浏览器会直连被污染的 workers.dev，国内必挂。另外 `/wl-v2/ui`、`/api/ui` 这类野生后台路径统一归一到 `/ui`。用 `probe-oauth-location.mjs` 验证（11 项）。

本地要看真评论区，用仓库自带的 `dev-server.mjs`：它一边吐 `public/`，一边把 `/wl-v2/*`、`/wl-api/*`、`/ui/*` 原样反代到线上。本地实测 42/42 页 0 异常、0 控制台报错，评论区显示「来发评论吧~」。

```bash
node dev-server.mjs                                   # http://127.0.0.1:8899/
# 想用本地 D1、不写线上数据：
# WALINE_UPSTREAM=http://127.0.0.1:8799 node dev-server.mjs
```

## 访问统计

- **busuanzi 已关**（`footer.busuanzi: false`）。它的脚本自己往 `//busuanzi.ibruce.info` 发 JSONP，实测在本机不可达（`CONNECT tunnel failed, 502`），留着就是每页挂一个外部单点、还拖慢首屏。
- 阅读量改走 **Waline `/article` 接口**（`waline.pageview: true`）。`GET /wl-v2/article?path=/p/xxx/&type=time` 实测 `200 0`（裸数字，v2 客户端要的形状；`/wl-api` 那版包 `errno` 是给管理后台的），计数在自建库里，不依赖第三方。

## 构建 & 部署

```bash
# dart-sass 必须在 PATH 里（Hugo extended 自己不带 sass，主题 SCSS 靠它）
export PATH="/c/Users/Exia/tools/hugo:/c/Users/Exia/tools/sassemb/node_modules/sass-embedded-win32-x64/dart-sass:$PATH"

# 构建：改过样式/模板一定要 --cleanDestinationDir
# hugo --gc 只清缓存，不清 public/，旧的 main.min.<hash>.css 会残留
hugo --gc --cleanDestinationDir

# 本地预览（带评论反代，推荐）
node dev-server.mjs          # http://127.0.0.1:8899/

# 只看页面、不关心评论时也可以用 Hugo 自带的 server
hugo server --buildDrafts --disableFastRender
```

部署走 Cloudflare Pages Git 集成，push 到 `main` 自动构建。**必须让内容提交先落地、skip 提交后落地**，否则 `[CF-Pages-Skip]` 提交会顺带把内容一起带进去（详见 `CHANGELOG.md` 里 `HEAD 带 skip, 整次 push 被吞` 那条）。

## 本次迁移踩到的坑（reimu 专项）

1. **`/page/` 会变成空 section**：`content/page/` 有子页却没有 `_index.md`，Hugo 就报 `found no layout file for "html" for kind "section"`。加 `_index.md` + `build: render: never` 解决。
2. **`/archives/` 要 `type: archives`**：主题只有 `layouts/archives/section.html`，没有 `_default/list.html`，不指定 `type` 就渲染不出来；顺带删掉旧的 `content/page/archives/`。
3. **主页分页路径就是 `/page/N/`**（`pagerSize = 6`），别再新建 `content/page/index.md`，会撞车。
4. **移动端卡片 meta 被截成「2026-...」**：主题 `.post-title` / `.post-meta span` 强制 `nowrap + ellipsis`。`assets/css/site.css` 在 767px 断点放开三行标题与 meta 换行。
5. **长 URL / 长代码撑破容器**：`.article-content { overflow-wrap: anywhere }`，但 `pre` 内改回 `normal`，代码块自己横向滚动；表格在窄屏 `display: block; overflow-x: auto`。
6. **上游域名教训仍然有效**：`github.com:443` 不通、`api.github.com` 通，所以推送走 Git Data API（`push-api.mjs`）。

---

# 附录 · Stack 版记录（2026-12 之前，仅存档）

> 下面这一整段写于 Stack v4.0.4 时期，主题已经换成 reimu，**命令、路径、模板名都不再适用**，当历史笔记读：里面的 CDN 污染排查、`/wl-api` 反代原理、Waline 部署、Cloudflare Pages 构建设置、内容结构与 front matter 约定等与主题无关的部分仍然有效。

## 环境

| 组件 | 版本 | 位置 |
| --- | --- | --- |
| Hugo extended | 0.171.2 | `C:\Users\Exia\tools\hugo\hugo.exe` |
| Dart Sass | 1.108.2 | `C:\Users\Exia\tools\sass\dart-sass\sass.bat` |
| Git | 2.55 | 系统 |
| gh CLI | 2.106.1 | `C:\Users\Exia\tools\gh\bin\gh.exe` |

主题：[hugo-theme-stack v4.0.4](https://github.com/CaiJimmy/hugo-theme-stack)（`themes/hugo-theme-stack`，git 克隆固定版本），原版外观。

> 2026-12-13 曾按安知鱼配色在项目层重写过一套视觉层（提交 `9502e7a`），当日回退。
> 复刻版仍在 git 历史里，需要时 `git show 9502e7a --stat` 查文件、`git checkout 9502e7a -- <path>` 取回。
> 回退后的教训留在下一条：本地 Sass 与 `public/` 残留是那轮踩的两个坑。

> 主题的 SCSS 走 `dart-sass`，**必须**在 PATH 里，否则 `hugo` 直接报 `Dart Sass not found`。
> 本地这份在 `C:\Users\Exia\tools\sassemb\node_modules\sass-embedded-win32-x64\dart-sass\`（`sass.bat`，1.109.0），
> 构建前把它加到 PATH；CI 用官方 1.108.2，不用管。
> 另：`hugo --gc` 不清 `public/` 残留 CSS，改样式后要加 `--cleanDestinationDir`，否则会堆一串 `style.min.*.css`。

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

# 代码块静态审计（JS + GLSL，改动代码后跑）
node scripts/audit-codeblocks.mjs

# 额度体检（构建后跑，看文件数 / 单文件 / 构建次数余量）
node scripts/check-quota.mjs .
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

人类可读用两个键，Go time layout（**不是 strftime**），写错会原样输出字面量：

```toml
[params.dateFormat]
    published = "2006年1月2日"         # 默认 "Jan 02, 2006"
    lastUpdated = "2006年1月2日 15:04"  # 默认 "Jan 02, 2006 15:04 MST"
```

| 占位 | 含义 | | 占位 | 含义 |
| --- | --- | --- | --- | --- |
| `2006` | 四位年 | | `15` | 24 小时制时 |
| `01` | 两位月 | | `04` | 分 |
| `02` | 两位日 | | `MST` | 时区缩写 |
| `Jan` | 英文月缩写 | | `Mon` | 英文星期缩写 |

作用于三处：列表卡片日期、文章页发布日期、文章页「最后更新」。

机器可读用另外两个键，同样归 `dateFormat` 管。**这两个必须走规范格式，不能中文化**：

```toml
[params.dateFormat]
    rss     = "Mon, 02 Jan 2006 15:04:05 -0700"   # RFC 822，RSS 2.0 要求
    sitemap = "2006-01-02T15:04:05-07:00"         # W3C Datetime，sitemaps.org 要求
```

- `layouts/rss.xml`：覆盖主题同名文件，`lastBuildDate` 与每个 `pubDate` 读 `dateFormat.rss`
- `layouts/sitemap.xml`：覆盖 Hugo 内置模板，`lastmod` 读 `dateFormat.sitemap`，保留 `changefreq` / `priority` / 多语言 `xhtml:link`

四处时间各走各的格式（`pubDate` 例外，它固定取 `date`，所以是 00:00）：

| 位置 | 当前输出（同一篇文章） | 格式来源 |
| --- | --- | --- |
| 文章页发布日期 / 列表卡片 | `2026年12月8日` | `dateFormat.published` |
| 文章页「最后更新」 | `2026年12月8日 20:37` | `dateFormat.lastUpdated` |
| `sitemap.xml` 该页条目 | `2026-12-08T20:37:00+08:00` | `dateFormat.sitemap` |
| `index.xml` 该条 `pubDate` | `Tue, 08 Dec 2026 00:00:00 +0800` | `dateFormat.rss` |

**为什么这两处不能中文化（2026-12-10 已实测回滚）**：RSS 2.0 规范要求 `<pubDate>` 是 RFC 822，sitemaps.org 要求 `<lastmod>` 是 W3C Datetime。中途按「全站日期统一中文」把这两个键也改成 `2006年1月2日 15:04`，产出 XML 语法合法、浏览器能看，但机器读不懂：Feedly / Inoreader 一类阅读器会把 `pubDate` 当无效值跳过，Search Console 直接忽略 `lastmod` —— 等于主动放弃「文章有更新」这个抓取信号。现在已切回规范格式，校验通过：24 条 `pubDate` 全部匹配 RFC 822 正则、68 条 `lastmod` 全部匹配 W3C Datetime 正则。

**规则**：人读文本用 `published` / `lastUpdated`（可以中文），机器接口用 `rss` / `sitemap`（必须规范格式）。两者不要混。

### 踩过的两个坑 · 修复步骤

**坑 1：`time.Format` 把月份和星期本地化，RFC 822 报废**

- **现象**：`index.xml` 输出 `<lastBuildDate>周二, 08 12月 2026 00:00:00 +0800</lastBuildDate>`，订阅器全部漏读。
- **原因**：Hugo 的 `time.Format` 函数按站点语言做本地化，`Mon` → 「周二」、`Jan` → 「12月」。Go 原生的 `Time.Format` 方法不做这件事。
- **修复步骤**：
  1. 打开 `layouts/rss.xml` 和 `layouts/sitemap.xml`，搜索 `| time.Format`。
  2. 全部改成 Go 方法调用，注意是 `.Format` 直接接在变量后面，不是管道：

     ```diff
     - {{ (index $pages.ByLastmod.Reverse 0).Lastmod | time.Format $dateFmt }}
     + {{ (index $pages.ByLastmod.Reverse 0).Lastmod.Format $dateFmt }}
     - {{ .PublishDate | time.Format $dateFmt }}
     + {{ .PublishDate.Format $dateFmt }}
     - {{ .Lastmod | time.Format $dateFmt }}
     + {{ .Lastmod.Format $dateFmt }}
     ```

  3. 验证：`hugo --gc --minify && grep -o '<pubDate>[^<]*</pubDate>' public/index.xml | head -1`
  4. 用机器格式时，正确输出必须是英文 `Tue, 08 Dec ...`；出现中文星期就是没改干净。

  例外：人类可读文本（文章页日期）**该用** `time.Format` 做本地化，别一起改掉。

**坑 2：`enableGitInfo` 写在 TOML 表里，静默失效**

- **现象**：开了 `enableGitInfo = true`，但 `sitemap.xml` 里所有 `lastmod` 仍是 `2026-12-08T00:00:00+08:00`（取的是 front matter 的 `date`，date 没写时间就是 00:00），文章页「最后更新」永远不出现。
- **原因**：这行当时写在 `[outputs]` 表之后。TOML 里一个键属于**最近定义的那个表**，所以它其实进了 `[outputs]`，Hugo 根本没读到顶层配置，也不报错。
- **修复步骤**：
  1. 打开 `config/_default/hugo.toml`，把 `enableGitInfo = true` 连同注释整块剪掉。
  2. 粘贴到**第一个 `[table]` 之前**，也就是跟 `baseURL` / `title` / `timeZone` 同一段：

     ```toml
     timeZone = "Asia/Shanghai"
     enableGitInfo = true     # 顶层键必须在第一张表之前

     [pagination]             # 从这里开始才是表
         pagerSize = 6
     ```

  3. 验证：`hugo config | grep -i '^enablegitinfo'` 必须输出 `enablegitinfo = true`。出现在 `[outputs]` 段里的 `enablegitinfo = ['true']` 不算。
  4. 通用规则：以后往 `hugo.toml` 加顶层键（如 `enableGitInfo`、`enableRobotsTXT`），一律放第一张表之前；放表后面不会报错，只会静默失效。

- **后续（2026-12-10）**：`lastmod` 已不再取 git 提交时间（见下方「最后更新」触发条件与 `LASTMOD-DIAGNOSIS.md`），所以上面第 4 步原来的「验证 lastmod 出现提交时刻」不再适用。这个 TOML 位置坑本身仍然有效，只是不再由 `enableGitInfo` 触发。

**「最后更新」触发条件**：主题只在 `Lastmod ≠ Date` 时渲染（`themes/hugo-theme-stack/layouts/_partials/article/components/footer.html` 第 11 行 `ne .Lastmod .Date`）。现在的解析链由 `config/_default/hugo.toml` 的 `[frontmatter]` 显式指定：

```toml
[frontmatter]
    lastmod = ["lastmod", "date"]
```

即 **先读 front matter 手写的 `lastmod`，没写就回退 `date`**。想让某篇显示「最后更新」，在它的 front matter 加一行 `lastmod:` 即可，四条链路（页面 footer / `og:article:modified_time` / sitemap `<lastmod>` / RSS `<lastBuildDate>`）自动跟进。

> **不要再把 `:git` 放回这条链里**。原来的默认链是 `[":git", "lastmod", "modified"]`，`:git` 排第一，而 Cloudflare Pages 用 `git clone --depth=1` 浅克隆，每篇文件的「最后一次提交」都等于那一次构建提交 —— 实测线上 64/68 条 `lastmod` 全变成构建时刻，所有文章页「最后更新」显示同一个时间。完整取证与复现命令见 `LASTMOD-DIAGNOSIS.md`。

注意：`<time datetime>` 属性、opengraph `article:published_time` 不受 `dateFormat` 影响，模板里写死 RFC 3339；归档页年份由 `GroupByDate "2006"` 决定。

## 文章

配置全在 `[params.article]`，其中 `math` / `toc` / `license` 每篇都能在 front matter 覆盖。

| 键 | 默认 | 当前 | front matter 覆盖 |
| --- | --- | --- | --- |
| `headingAnchor` | `false` | `true` | — |
| `math` | — | `true` | `math = false` |
| `toc` | — | `true` | `toc = false` |
| `readingTime` | `true` | `true` | — |
| `license.enabled` | `false` | `true` | `license = false` 或自定义 Markdown |
| `license.default` | CC BY-NC-SA 4.0 | 同（带链接） | 同上 |
| `mermaid.look` | `classic` | `classic` | — |
| `mermaid.lightTheme` / `darkTheme` | `default` / `dark` | 同 | — |
| `mermaid.securityLevel` | `strict` | `strict` | — |
| `mermaid.htmlLabels` | `true` | **`false`** | — |
| `mermaid.transparentBackground` | `false` | `false` | — |
| `alertIcon.{note,tip,important,warning,caution}` | 📝 💡 📌 ⚠️ 🚨 | 同 | — |
| `list.showTags` | — | `true` | 文档没列，主题 4.0.4 实际支持，控制列表卡片标签 |

三件容易踩的：

1. **`toc = true` 不等于目录会出现。** 官方文档专门警告过：还得在 `params.widgets.page` 里有 `{ type = "toc" }`。本站配了，所以文章页右侧能看到目录；首页列表不需要。
2. **`securityLevel = "strict"` 和 `htmlLabels = true` 互斥。** 文档原文「Set to `loose` to enable HTML labels」。原本这两个值同时设着，等于写了不生效的配置；现已把 `htmlLabels` 改为 `false` 与 strict 对齐。要用 HTML 标签，两个键一起改（`strict`→`loose`、`false`→`true`），代价是 Mermaid 允许图里执行 HTML。
3. **Mermaid 只在页面真出现 mermaid 代码块时才加载脚本**，不是每篇都拉。KaTeX 已自托管（`static/katex/`），`math = true` 时也不发外部请求，详见下面「KaTeX 自托管」。

alertIcon 五个键改 emoji 即时生效，不需要改模板。

## KaTeX 自托管

`math = true` 时主题走 `partial "helper/external" "KaTeX"`，原本读主题 `themes/hugo-theme-stack/data/external.toml` 里的三个 jsdelivr 链接。现在用站点 `data/external.toml` **整个文件覆盖**（Hugo 同名 data 文件是文件级替换，不是按键合并，所以复制了全文再只改 KaTeX 段）：

```toml
KaTeX = [
    { src = "/katex/katex.min.css", type = "style" },
    { src = "/katex/katex.min.js", type = "script", defer = true },
    { src = "/katex/contrib/auto-render.min.js", type = "script", defer = true },
]
```

资源在 `static/katex/`：

```
static/katex/
├── katex.min.css          21 KB（已删掉 woff / ttf 的 url fallback）
├── katex.min.js          277 KB
├── contrib/
│   └── auto-render.min.js 3.4 KB
├── fonts/                 20 个 woff2，296 KB
└── LICENSE
```

共 612 KB。CSS 原文的 `@font-face` 每个字体有 woff2 / woff / ttf 三层 `src`，只保留 woff2 再删掉另外两层引用——不然浏览器虽不会请求，CSS 里仍挂着本地不存在的文件。

**踩坑**：`auto-render.min.js` 必须放 `static/katex/contrib/`，不是 `static/katex/`。放错时 CSS 和主 JS 都 200，只有 auto-render 404，页面直接显示原始 `$...$` 文本而不渲染。验证：`curl -o /dev/null -w '%{http_code}' http://localhost:1313/katex/contrib/auto-render.min.js` 必须是 200。

升级 KaTeX：从 npm 取新版本 `dist/`，替换三个文件 + `fonts/*.woff2`，再按上面规则精简 CSS 的字体引用；模板不用动。

## 评论

从 giscus 换成 **Waline 自托管**：服务端跑在 Cloudflare Workers，数据存 D1，客户端和表情全本地化。

| 项 | 值 |
| --- | --- |
| 服务端 | `comments/`（官方 cloudflare-starter + `@waline/worker`） |
| Worker | <https://exia-waline.meitu.workers.dev>（国内 DNS 污染，**不要**直连） |
| 浏览器侧入口 | `/wl-api/*` → `functions/wl-api/[[path]].js` → 上面那个 Worker |
| 管理后台 | <https://blog-err.pages.dev/ui/>（同域反代，国内可用；登录后才可操作） |
| D1 | `exia-waline`，ID `8ed245f5-a4d2-4dd6-9aa9-005652178646`，APAC |
| 客户端 | `static/waline/`（v2 client + weibo/tieba 表情），896 KB |

### 同域反代（为什么不能直连 workers.dev）

`*.workers.dev` 在国内被 DNS 污染，1.1.1.1 直查返回 `2a03:2880:fxxx:83:face:b00c:0:25de`（Meta 的 `/32` 黑洞段），浏览器握手直接失败——评论区对国内读者是死的，而且不会报错，只会一直转圈。

解法：浏览器只跟本站说话，由 CF 边缘节点出网回源。`functions/wl-api/[[path]].js` 把 `/wl-api/<sub>` 映射成 `https://<upstream>/api/<sub>`，边缘出网不走国内链路，污染影响不到。

```
浏览器  /wl-api/comment?type=count  →  Function  →  worker /api/comment?type=count
```

细节（都是踩过的）：

- **客户端不认相对路径**。`waline.js` 的归一化函数是 `z=e=>E(R(e))?R(e):'https://'+R(e)`，`E` 只匹配 `^(https?:)?//`。配置里写 `/wl-api` 会被拼成 `https:///wl-api` 全盘失效。所以 `params.toml` 写 `/wl-api`，模板侧用 `absURL` 展开成绝对同域 URL。
- **query 必须原样透传**。客户端部分写操作用 `POST ?method=PUT|DELETE` 绕预检，重组 query 就废了。
- **上游 Location 带 `/api` 前缀**，回写时要削掉，否则 `/wl-api/api/xxx` 再进来会被拼成 `/api/api/xxx` 404。
- **`/wl-api` 这个前缀不能改叫 `/waline`**：`static/waline/` 是客户端资源目录，Functions 优先级高于静态资源，会把 `waline.js` 一起吞掉。
- **不改 CSP**：本站 `_headers` 里没有 CSP，同域请求本来就过。

配置（`config/_default/params.toml`）：

```toml
[params.comments]
    enabled = true
    provider = "waline"

    [params.comments.waline]
        serverURL = "/wl-api"          # 模板 absURL 展开成 https://blog-err.pages.dev/wl-api
        lang = "zh-CN"
        dark = 'html[data-scheme="dark"]'
        emoji = ["/waline/emojis/weibo"]
        requiredMeta = ["nick", "mail"]
        pageSize = 10
        pageview = false    # PV 已由自建 analytics Worker 统计，不重复
```

上游地址可用 `WALINE_UPSTREAM` 环境变量覆盖（Pages → Settings → Environment variables），换 Worker 域名不用改代码。

### 管理后台 `/ui/`

`functions/ui/[[path]].js` 把 `/ui/*` 映射到上游 `/ui/*`。但上游 `/ui` 不是静态目录，是 `dashboard()` 现场吐的一页 HTML，里面有两处必须改，否则「能打开但用不了」：

```html
<script>
  window.serverURL = null ?? new URL('/api/', location.href).href;  <!-- ① 落在本站域上 -->
</script>
<script src="https://unpkg.com/@waline/admin"></script>             <!-- ② 国内拉不动 -->
```

| 问题 | 处理 |
|---|---|
| ① 面板会请求本站 `/api/*`（Pages 上没这路由，全 404） | 把 `new URL('/api/', location.href).href` 字面量换成 `"/wl-api/"`，再在 admin 包脚本前插一条 `window.serverURL="/wl-api/"` 兜底。**注意上游那行是赋值不是 `||=`**，插在前面会被覆盖 |
| ② 脚本从 unpkg 加载 | 包本地化到 `static/waline/admin/admin.js`（`@waline/admin@0.36.2`，729,624 B，原样未改），HTML 里的 `src` 换成本地路径 |

结尾斜杠不能少：`admin.js` 用 `fetch(serverURL + n.url)` 字符串拼接，`n.url` 形如 `comment`、`user/${id}`，不带前导斜杠。

**路径必须是 `/ui`，不能自己换个前缀**。面板的 react-router 路由硬编码为 `/ui`、`/ui/login`、`/ui/user`，未登录时 `Access` 组件直接 `location.href = `${basename}/ui/login?redirect=…``。挂到 `/wl-ui/` 这类路径上，路由一个都匹配不到，结果是「页面能打开、接口也通、React 渲染出空 DOM」的白屏——不是反代坏了，是路径形状不对。

`/ui`（无尾斜杠）由 Function 本地 308 到 `/ui/`，省一次回源（上游自己也会 302 到 `/ui/`，Location 同样会被改写成同域）。

升级 admin 包：`curl -O https://registry.npmjs.org/@waline/admin/-/admin-<ver>.tgz`，解包后把 `dist/admin.js` 覆盖到 `static/waline/admin/admin.js`，同步改 `NOTICE.txt` 里的版本号。`static/_headers` 里 `/waline/admin/*` 给 30 天缓存（文件名不带哈希，不能 immutable）。

**单篇关闭**：front matter 写 `comments = false`（两篇文章原来写死过 `comments: false`，已删掉，现在默认全开）。

### 离线化的三处改动

1. **客户端外链**：主题模板 `themes/.../comments/provider/waline.html` 写死 `//unpkg.com/@waline/client@v2/...`。站点用同名文件覆盖（`layouts/_partials/comments/provider/waline.html`），改成 `/waline/waline.js` 和 `/waline/waline.css`。
2. **客户端内部硬编码**：`waline.js` 里藏着默认表情 `//unpkg.com/@waline/emojis@1.1.0/weibo` 和 5 张默认头像 `//unpkg.com/@waline/emojis/tieba/*.png`。这批图片已落到 `static/waline/emojis/`，JS 里 7 处字符串全部改成本地路径。
3. **主题默认 emoji**：主题 `params.toml` 默认给的是 `https://unpkg.com/@waline/emojis@1.0.1/weibo`。站点显式设 `emoji = ["/waline/emojis/weibo"]` 覆盖。

构建后文章页 `unpkg.com` 出现次数为 0，`/waline/` 下 151 个文件全部本地可达。

### 几个容易踩的点

- **Provider 配置段必须存在**：主题模板是 `{{- with .Site.Params.comments.waline -}}`，没有这一段时 `Waline.init()` 根本不会输出，页面只有一个空容器。
- **`requiredMeta` 用 `nick` / `mail` / `link`**，主题默认示例写的 `name` / `email` / `url` 是旧版键，v2 客户端不认。
- **文章级开关优先于站点**：`comments: false` 会让整页跳过评论，配置 `enabled = true` 也救不回来——这轮就踩过，一开始还以为模板没渲染。
- **`JWT_TOKEN` 是 Worker Secret**，不在仓库里。升级时保留原值，换了所有登录态失效。部署/升级步骤见 `comments/README.md`。
- **评论本身是动态服务**，跟静态博客的离线化不冲突：HTML/CSS/JS/表情全在本地，只有提交和读取评论时请求自己的 Worker。

## 开放图谱

官方文档这节只有两个键：

```toml
[params.opengraph.twitter]
    site = ""                    # X 账号名，不带 @；留空则不输出 twitter:site / creator
    card = "summary_large_image" # 另有 summary
```

**`card` 只在有图片时才输出**。主题 `twitter.html` 把 `twitter:card` 和 `twitter:image` 放在 `if $image` 里；本站文章 front matter 的 `image` 全是空字符串，所以原版配置下这两个标签一个都没有，社交平台分享出来纯文字。

### 本站扩展：站点级默认图

主题 `helper/image` 只读页面 front matter 的 `image`，没有站点级回退。本站加了一个键并覆盖两个 provider 模板：

```toml
[params.opengraph]
    image = "/img/og-cover.png"   # 页面 front matter image 为空时的回退
```

| 文件 | 改动 |
| --- | --- |
| `layouts/_partials/head/opengraph/provider/base.html` | `og:image` 用 `default .Site.Params.opengraph.image .Params.image`；顺手修掉主题 `og:updated_time` 格式串前后各带一个空格的 bug |
| `layouts/_partials/head/opengraph/provider/twitter.html` | 同上回退，`twitter:card` / `twitter:image` 因此能正常输出 |

**优先级**：文章 front matter `image` > `params.opengraph.image`。要给某篇换封面，在 front matter 写 `image = "xxx.png"` 即可（本地文件放 `assets/`，或填完整 URL）。

`static/img/og-cover.png` 是 1200×630、82 KB 的深色封面。`og:image` 走 `absURL` 生成绝对地址，所以 `hugo.toml` 的 `baseURL` 必须是对的——本地预览时会看到 `localhost:1313/...`，线上才是 `https://blog-err.pages.dev/...`。

重生成封面（sharp 从 `comments/node_modules` 借，美化时改 SVG 里的文字和颜色）：

```sh
cd blog
node -e "const sharp=require('./comments/node_modules/sharp');const svg=\`<svg xmlns='http://www.w3.org/2000/svg' width='1200' height='630'><rect width='1200' height='630' fill='#0f172a'/><text x='80' y='300' font-family='Microsoft YaHei' font-size='82' font-weight='700' fill='#f8fafc'>Exia 的博客</text></svg>\`;sharp(Buffer.from(svg)).png().toFile('static/img/og-cover.png')"
```

`article:published_time` / `article:modified_time` / `og:updated_time` 由模板硬编码 RFC3339，不受 `dateFormat` 影响（跟 RSS / sitemap 那两个键是两回事）。

## 侧边栏

Stack v4 只有左侧边栏（没有传统 header）。四个键全在 `params.sidebar`：

| 键 | 默认 | 当前 | 说明 |
| --- | --- | --- | --- |
| `compact` | `false` | `false` | 收紧侧栏排版，跟主容器的宽窄无关 |
| `avatar` | `img/avatar.png` | `img/avatar.png` | 本地文件放 `assets/`（当前 `assets/img/avatar.png`，512×512）；也能填完整 URL |
| `emoji` | 空 | `⚡` | 头像右下角的小圆标，留空则整个不渲染 |
| `subtitle` | 空 | `记录、拆解、复现。` | 站点名下方那行小字 |

三个容易踩的点：

1. **avatar 必须放 `assets/`，不是 `static/`。** 模板走 `helper/image` 资源管道读图片宽高，放 `static/` 能显示但拿不到尺寸属性；填 URL 也行。
2. **文档说 emoji "displayed above the avatar"，实际是右下角**——`sidebar.scss` 里 `.emoji` 是 `position:absolute; bottom:0; right:0` 的小圆标。
3. **`sidebar.compact` 跟 `baseof.html` 里的 `extended/compact` 不是一回事。** 后者看 `params.widgets` 有没有内容，自动决定主容器宽度；前者只控制侧栏自身的疏密。

侧栏的社交图标和主菜单不在这里配，走 `config/_default/menu.toml` 加页面 front matter，见上面「菜单」一节。

## 小工具

右侧栏由 `params.widgets` 控制，两个作用域：`homepage`（首页列表）和 `page`（文章页）。数组顺序就是显示顺序。`type` 必须是主题 `_partials/widget/<type>.html` 里存在的名字，写错不会报错，只会 `warnf` 后整块跳过——看不到 widget 时先查这里。

| type | 参数 | 本站 | 依赖 |
| --- | --- | --- | --- |
| `search` | — | 首页 | `content/page/search/index.md` 写 `layout: "search"` |
| `archives` | `limit`（默认 10） | 首页，`limit = 5` | `content/page/archives/index.md` 写 `layout: "archives"` |
| `categories` | `limit`（默认 10） | 首页，`limit = 10` | — |
| `tag-cloud` | `limit`（默认 10） | 首页，`limit = 10` | — |
| `toc` | — | 文章页 | `params.article.toc = true` + 文章有标题层级 |
| `taxonomy` | `taxonomy`（必填）、`limit`、`icon`、`showLink`、`title` | 未启用 | 自定义 taxonomy 需先在 `hugo.toml` 里定义 |

当前配置：

```toml
[params.widgets]
    homepage = [
        { type = "search" },
        { type = "archives", params = { limit = 5 } },
        { type = "categories", params = { limit = 10 } },
        { type = "tag-cloud", params = { limit = 10 } },
    ]
    page = [{ type = "toc" }]
```

### taxonomy：文档新增的通用 widget

官方文档说它可以替代 `categories` 和 `tag-cloud`，差别是**标题带图标、且可点进 taxonomy 汇总页**（`showLink` 默认 `true`）：

```toml
homepage = [
    { type = "search" },
    { type = "archives", params = { limit = 5 } },
    { type = "taxonomy", params = { taxonomy = "categories", title = "分类", icon = "categories", limit = 10 } },
    { type = "taxonomy", params = { taxonomy = "tags", title = "标签云", icon = "tag", limit = 10 } },
]
```

本站保留原来的 `categories` / `tag-cloud`：两者视觉等价，且 `taxonomy` 的 `title` 没有默认值，配置多一项、升级时多一处要盯。要用上面的写法直接替换这两行即可，不用改模板。

### 三个容易踩的

1. **`search` / `archives` 少了对应页面会静默消失**。模板用 `where .Site.Pages "Layout" "==" "search"` 找页面，找不到只 `warnf`；两个页面本站都在 `content/page/`，别删。
2. **`taxonomy.title` 必填**。模板写的是 `{{ .Params.title }}`，没有 `default`，不填就是空标题。`icon` 则有默认值（取 taxonomy 名，如 `categories` → 主题 `assets/icons/categories.svg`）；站点 `assets/icons/` 里的同名文件优先。
3. **`toc` 不是配了就一定出现**。模板先判断 `.Scratch.Get "TOCEnabled"`，由 `params.article.toc` 和文章标题层级共同决定；没有二级标题的文章整块不渲染。

标题文案走 i18n：主题 `zh.toml` 提供 `widget.archives/tagCloud/categoriesCloud`，本站只覆盖了 `widget.archives.more = "查看全部"`（主题默认「更多」）。要改别的标题，往 `i18n/zh.toml` 的 `[widget]` 下加键即可。

## 页眉 / 页脚

Stack 没有独立 header 组件——「页眉」就是左侧边栏（`params.sidebar` 控制头像 / 标题 / 副标题 / 紧凑模式）。

官方 `/config/footer` 只有两个原生键，当前都已配好：

| 键 | 类型 / 默认 | 当前 | 行为 |
| --- | --- | --- | --- |
| `since` | `int` | `2026` | 只在 **≠ 当前年** 时才输出 `2026 - 当前年`；同年只输出一个年份，不会变成 `2026 - 2026` |
| `customText` | `string`，支持 HTML | CC BY-NC-SA 4.0 授权行 | 插在「使用 Hugo 构建」上方，模板用 `safeHTML` 渲染，可直接写 `<a>` |

除这两个键之外，本站加了 `params.footer.custom` 扩展块（统计 / 导航 / 备案 / 脚本），以及可插代码的位置：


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
        showStats = true     # 文章数 / 标签数 / 最近更新（格式走 dateFormat.lastUpdated）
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

埋点在 `layouts/_partials/head/custom.html`：`navigator.sendBeacon` 上报 `{p: pathname, r: referrer.hostname}`，用 `text/plain` 避免 CORS 预检；localhost 与 DNT 不报。GDPR 开启后埋点会等 `analytics` 类同意才发出（见下节）。关掉：`params.toml` → `[params.analytics] enabled = false`。

重新部署 Worker：

```bash
cd analytics && wrangler deploy
```

## 配色方案 / 图像处理 / GDPR

三节按官方文档对齐，配置全部集中在 `config/_default/params.toml`。

### 配色方案（`/config/color-scheme`）

```toml
[params.colorScheme]
    toggle = true      # 侧栏底部显示明暗切换按钮
    default = "auto"   # light | dark | auto，auto 跟随系统
```

`default` 只在首次访问或 `toggle = false` 时生效；用户手动切过之后以 localStorage 的 `StackColorScheme` 为准。

### 图像处理（`/config/image-processing`）

```toml
[params.imageProcessing]
    autoOrient = false
    [params.imageProcessing.content]
        enabled = true
        widths = [800, 1600, 2400]
    [params.imageProcessing.thumbnail]
        enabled = true
```

Hugo 构建时用内置管道处理本地图片（page bundle）并生成 `srcset`。当前文章没有本地插图，所以产物里看不到 `srcset`，配置本身已生效。图片多了构建会变慢，把两个 `enabled` 改成 `false` 即可停掉。`external.timeout = "5s"` 是主题抓远程图片用的，文档未列。

### GDPR / Cookie 同意（`/config/cookies`）

```toml
[params.cookies]
    enabled = true          # 新访客弹同意横幅
    showSettings = true     # 显示「管理偏好设置」，可分项勾选
    [params.cookies.categories]
        analytics = true
        functional = true
```

选择结果存 `cookie_consent` cookie（365 天）。两级联动：

| 类别 | 门控对象 | 实现位置 |
| --- | --- | --- |
| `analytics` | 自建访问统计 | `layouts/_partials/head/custom.html` 监听 `onCookieConsentChange`，同意后才发 `sendBeacon` |
| `functional` | Waline 评论 | 主题 `comments/include.html` 把评论区塞进 `<template>`，`commentsConsent.ts` 在同意后挂载 |

主题自带的 `cookies/analytics.html` 只管 Google Analytics，本站没用 GA，所以自建埋点必须自己接事件——这是唯一需要维护的覆盖点。中文文案在 `i18n/zh.toml` 的 `[cookies]` 段（主题自带中文，这里改成贴合本站实际用途的说法）。

**关闭横幅**：`enabled = false`。consent 脚本和评论占位会一起消失，统计恢复直接上报。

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

## 内容结构与写作约定

站点定位是「记录、拆解、复现」三条线，站内结构按这三条对齐：

| 线 | 站内形式 | 入口 |
| --- | --- | --- |
| 记录 | 分类 `记录` | `/categories/记录/` |
| 拆解 | 分类 `拆解` | `/categories/拆解/` |
| 复现 | 分类 `复现` | `/categories/复现/` |

分类 / 标签的 landing 页在 `content/categories/<名称>/_index.md` 和 `content/tags/<名称>/_index.md`，只放 title + description，正文靠模板生成。

**标签只放技术关键词**（Hugo / DNS / Cloudflare / 一致性哈希 …），「记录 / 复盘 / 年度总结 / 主题定制」这类泛词走分类，不占标签位。文章 `date` 按发布节奏排布，别全挤在同一天——归档页按年月分组，RSS 也按 `date` 排序。

**每篇技术文末尾固定「踩坑记录」**，靠 front matter 的 `pitfalls` 数组自动渲染，不用手写章节：

```yaml
pitfalls:
    - "TOML 顶层键必须写在第一个 `[table]` 之前，否则静默失效。"
    - "支持行内 `Markdown` 和[链接](https://example.com)。"
```

渲染模板 `layouts/_partials/article/components/pitfalls.html` 由 `layouts/_partials/article/article.html` 自动插入正文之后；没写 `pitfalls` 的文章不输出任何东西。样式在 `assets/scss/custom.scss` 的 `.article-pitfalls`，标题走 i18n 键 `article.pitfalls`。`archetypes/post.md` 已带空数组。

新增文章：

```bash
hugo new content post/<slug>/index.md
# 改 draft: true → false，填 categories / tags / pitfalls
```

### Shortcodes

Stack 自带 6 个，主题模板在 `themes/hugo-theme-stack/layouts/_shortcodes/`，站点根 `layouts/_shortcodes/` 可同名覆盖或新增：

| Shortcode | 用法 |
|---|---|
| `bilibili` | `{{< bilibili BV1xx411c7mD 2 >}}`，第二参数是分 P，AV/BV 都支持 |
| `tencent` | `{{< tencent g0014r3khdw >}}` |
| `youtube` | `{{< youtube VIDEO_ID >}}`，走站点 privacy 配置，可切 nocookie 域 |
| `video` | `{{< video src="/video/a.mp4" autoplay="true" poster="/img/p.png" >}}`，路径相对 `static/` |
| `gitlab` | `{{< gitlab SNIPPET_ID >}}` |
| `quote` | `{{< quote author="..." source="..." url="..." >}}正文{{< /quote >}}` |

本站新增 `demo`：`{{< demo name="sort-visualizer" title="..." desc="..." >}}`，把 `static/demo/<name>.html` 包成一张卡片。`name` 必填，其余可选。样式在 `assets/scss/custom.scss` 的 `.demo-card`。

四个 demo 的索引页在 `content/page/labs/index.md`（`/labs/`，侧栏菜单项，图标 `assets/icons/flask.svg`）。新增 demo 时同步在这里加卡片和笔记链接。

技术文的「踩坑记录」只写在 front matter 的 `pitfalls` 数组里，由 `layouts/_partials/article/components/pitfalls.html` 自动注入文末——不要在正文再手写一节，会出现两个踩坑列表。测 WebGL 性能别用同步循环加 `performance.now()`：GPU 命令异步入队，量到的是 CPU 入队时间；要量 GPU 耗时用 `EXT_disjoint_timer_query_webgl2`，看整体流畅度就采样 rAF 帧间隔。

### Frontmatter 字段

文档列出的 9 个字段，`archetypes/post.md` 已全部带齐（留空的走 `config/_default/params.toml`）：

| 字段 | 本站用法 |
|---|---|
| `description` | 文章必填；缺失时主题会从正文截取，SEO 不可控 |
| `keywords` | `[]string`，主题 head 输出 `<meta name="keywords">` |
| `image` | 空字符串走站点级 OG 封面回退 |
| `comments` | 默认 `true`，单篇可关 |
| `license` | 空值走 `params.article.license.default`（CC BY-NC-SA 4.0），`false` 可隐藏 |
| `math` | 空/`true` 时加载自托管 KaTeX（站点级 `math=true`） |
| `toc` | 空值走 `params.article.toc=true`，还需文章有标题层级 |
| `readingTime` | 空值走 `params.article.readingTime=true` |
| `style` | 仅 list page 有效；本站四个分类用它给分类徽章固定配色 |

本站扩展字段 `pitfalls`（文末踩坑记录）见上一节；`categories` / `tags` / `date` / `draft` 是 Hugo 原生字段。

## 目录说明

```text
config/_default/  站点配置（hugo / params / menu / languages / markup / related）
content/post/     文章，一篇文章一个目录 + index.md
content/page/     独立页面（about / archives / search / links / labs）
i18n/zh.toml      站级文案覆盖（只写要改的键）
assets/scss/      custom.scss —— 字体 @font-face 与主题变量覆盖
assets/img/       需要 Hugo 处理的图片（头像走这里）
static/fonts/     自托管 woff2
static/katex/     自托管 KaTeX（含 woff2 字体）
static/waline/    自托管评论客户端 + emoji
static/img/       配图 SVG（握手时序、渲染管线、CDN 链路、排序/粒子示意、缓存排查）
static/demo/      可运行前端 demo（sort-visualizer / css-particles / shader-raymarching / webgl-pipeline），走 /demo/<name> 直接访问
static/           原样拷贝（favicon、_headers）
layouts/          覆盖主题模板（head 埋点、rss/sitemap、footer、waline 本地化）
analytics/        访问统计 Worker + wrangler.toml
comments/         Waline 评论 Worker + D1 migration
scripts/          deploy.sh 部署脚本、gen-assets.mjs 占位图生成（含 apple-touch-icon）、audit-codeblocks.mjs 代码块审计、check-quota.mjs 额度体检、gen-demo-meta.py 给 demo 页补 head 元信息
```

## 代码块审计（2026-12-09）

入口：`node scripts/audit-codeblocks.mjs`。脚本在仓库内，换会话 / 换机器都能直接复跑；传参可指定别的仓库根目录。退出码 0 = 无 FAIL，有 FAIL 时非零。

**基线**：JS 32 块（文章 21 + layouts/static-demo 内联 11）+ GLSL 11 块（文章 7 + demo shader 4）= 43 块。当前结果 `OK=43 WARN=0 INFO=1 FAIL=0`（另 1 块 `@audit-skip` 标注的反面教材不参与），GLSL **11 块全部过 glslang 真编译**（5 个完整 shader + 6 个补桩片段）。

**校验范围**：
- JS：`content/` 的 ` ```js ` / ` ```javascript ` 块、`layouts/` 与 `static/demo/` 的内联 `<script>`。走 `node --check`；Hugo 模板占位 `{{ ... }}` 先替成字符串字面量，模拟渲染后产物。
- GLSL：`content/` 的 ` ```glsl ` 块、demo 里 `type="x-shader/*"` 的 shader、JS 中 ` ```#version ` 模板字符串。含 `#version` 的完整 shader 直接送 glslang（5 个）；无 `#version` 的文章片段先补最小桩——`#version 300 es` + `precision highp float;` + 缺失的 `map`/`sdSphere`/`sdPlane` 函数桩和 `uBalls`/`uSteps`/`uTime`/`uRes` uniform 桩 + 裸循环包进 `main()`——再送编译（6 个）。**桩只补外部依赖，不动片段本身**：片段里写伪代码会真报错。外加 uniform 声明与 JS 侧 `getUniformLocation` / `U()` 双向比对。
- uniform 比对以「文件 + program」为单位：VS/FS 的声明合并成一个集合再对，不能拿单个 shader 的声明去套 JS。
- **编译级抓到的第 4 处伪代码**：`repro-shader-raymarching#glsl2` 原写 `vec3 c = /* 随时间运动的球心 */;`，注释占位导致 `vec3 c = ;` 语法错，glslang 报 `syntax error, unexpected SEMICOLON`。已换成真实球心公式（与 demo 一致）。这处静态配平抓不到——括号是配平的，只有真编译会炸。

**glslang 安装**（16.7.0，2026-12-01 发布）：本机无 winget / choco / scoop，从 KhronosGroup/glslang 官方 release 直接下载 `glslang-16.7.0-windows-x86_64-release.zip`（约 13 MB），解压到 `C:/Users/Exia/tools/glslang/`，二进制在 `bin/glslang.exe`。新版把 `glslangValidator` 合并进 `glslang.exe`，`--version` 输出 `Glslang Version: 11:16.7.0`。脚本按 `GLSLANG` 环境变量 → PATH → 上述固定路径顺序探测；缺失时自动退回静态配平，不会让审计失败。
- 关键用法：直接 `glslang.exe file.vert|frag` 是纯编译校验（退出码 0 / 2）；**不要加 `--client opengl100` 或 `-G/-V`**——那会切到 SPIR-V 路径，ES 3.00 直接报 `ES shaders for SPIR-V require version 310 or higher`。
- 编译级能力已用变异验证：`gl_Position = vec5(...)` → `ERROR: 'vec5' : no matching overloaded function found`，退出码 2。

**排除项**：`themes/`、`node_modules/`、`static/katex/`、`static/waline/`（第三方 vendor）。这些目录里的 `placeholder` / `TODO` 命中是噪声。

**已知 INFO**：`webgl-pipeline.html` 的 FS 声明了 `uTime` 但 JS 未取，shader 里也没实际使用——编译器 DCE 会消除它，属于预期静默，正是 `b0c4f26` 那篇讲的坑，不要用「补一个 getUniformLocation」去"修"。

**2026-12-09 修复记录**（commit `c852342`，此前 `b0c4f26` / `1d98547`）：
1. `EXT_disjoint_timer_query_webgl2` 取扩展后未判空就在同步路径读结果 → 补 `ext &&` 判空 + 下一事件循环轮询 `QUERY_RESULT`，并检查 `GPU_DISJOINT_EXT`。
2. 一致性哈希 `remove` 片段注释承诺统计迁移去向却没实现 → 补实测迁移率数字。
3. 快排片段顶层 `await` 在顶层上下文复制即用会报错 → 补 `async function` 签名。**定性为可复制性缺陷，不是伪代码 / 假阳性**：片段在原上下文合法，但读者直接抄走跑不动。
4. 两个 JS 块各自 `const before` 合法、粘贴到同一作用域即重复声明 → 校验脚本逐块跑抓不到，此处靠人工拼接复核。
5. GLSL 片段 `vec3 c = /* 随时间运动的球心 */;`（2026-12-09 编译级校验抓到）→ 注释占位是伪代码，补成真实球心公式。定性为伪代码，不是"教学简写"。

## 线上验证须知（四个已踩过的坑）

下面四条各踩过一次，再踩就是重复劳动：

1. **沙盒出口可能拦请求**。我们的沙盒里 `curl` 直连 `blog-err.pages.dev` 会拿到 403 + 332 字节响应体，那是出口拦截，不是站点状态。加 `--noproxy '*'` 拿真实状态码；`curl -I` 贴原始响应头（含 `CF-RAY`），不要靠被拦的请求推线上结论。已知正确路径：`/p/webgl-pipeline/` 200；不存在 `/p/webgl-render-pipeline/`（404）。
2. **Cloudflare 回源会 gzip / Brotli**。`curl` 不加 `--compressed` 时拿到压缩字节，`grep` 关键字会落空并误判「内容没生效」。
3. **Hugo `--minify` + 代码高亮会把 token 拆进 `<span>`**。产物里 `async function` 中间可能插了标签，直接 `grep` 整词匹配不到。先 `sed 's/<[^>]*>//g'` 去标签再匹配，或改抓短子串。
4. **去标签会连链接一起删掉**。`minify` 后产物里是 `href=/demo/event-loop` 这种无引号属性，整个 `<a ...>` 标签会被 `sed 's/<[^>]*>//g'` 一并吃掉。验证「页面上有没有这个链接」时不要先去掉标签，直接对原始产物 `grep -o 'demo/[a-z-]*'`。

## 文章 front matter 的日期陷阱

`date` 写成未来时间，Hugo 默认（`buildFuture = false`）**不构建**这个页面——构建输出里 Pages 数量不涨、产物目录没有对应文件夹，但也不报错。症状是「文件明明存在，构建成功，线上就是 404」。

判断方法：`ls public/p/<slug>/` 看有没有产物；有 front matter 但没产物，先查 `date:` 是不是超过当前时间。

## 待办（自己填）

- [ ] `config/_default/hugo.toml` 的 `title`、`params.toml` 的 `sidebar.subtitle` 换成自己的
- [ ] `[[menu.social]]` 的 GitHub 地址
- [ ] Waline 管理后台：首次访问 `/admin` 注册管理员账号（Worker 与 D1 已部署）
- [ ] 自定义域名：Cloudflare Pages → Custom domains，同时改 `baseURL`
- [ ] 头像：替换 `assets/img/avatar.png`（512×512）
