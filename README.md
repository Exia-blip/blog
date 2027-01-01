# Exia 的博客

Hugo + [hugo-theme-reimu](https://github.com/D-Sketon/hugo-theme-reimu) 静态博客，**界面中英双语、正文中文原文**，托管在 Cloudflare Pages。站点定位「记录、拆解、复现」。

| | |
| --- | --- |
| 线上主域 | <https://exia.loc.cc/>（旧绑定域 `logr.loc.cc` 与 `blog-err.pages.dev` 由 `_middleware.js` 按域名 301 到主域并保留路径；`exia.pvf.cc` 在 freedns 上已 NXDOMAIN，恢复解析后改回 `hugo.toml` 的 `baseURL` 与 `_middleware.js` 的 `CANONICAL_HOST`） |
| 源码 | <https://github.com/Exia-blip/blog> |
| 部署 | push 到 `main` → Cloudflare Pages Git 集成自动构建 |
| 旧域 | `blog-err.pages.dev`、`exia.pvf.cc` 由 `functions/_middleware.js` 301 到主域（保留 path/query） |
| 主题 | `hugo-theme-reimu` v0.16.1（MIT，来源提交 `3be8426`），**vendored** 在 `themes/hugo-theme-reimu/` |
| 工具链 | Hugo extended `0.171.2` · Dart Sass `1.108.2` · Node.js（本地预览）· Python 3（检查脚本） |
| 内容 | 60 篇中文文章 + 60 篇英文配对页；572 个产物页面、57,580 条站内引用、断链 0 |

> 主题以普通目录 vendored 进仓库而非 submodule：Cloudflare Pages 构建不保证 submodule 权限。升级时整目录替换，再逐个 diff 下方「站点层覆盖」清单；`static/resources/` 必须删掉（主题自带 13 MB 未引用的第三方库）。

## 快速开始

```bash
# 1. 把 Hugo 与 Dart Sass 放进 PATH（Windows / Git Bash 本机路径）
export PATH="/c/Users/Exia/tools/hugo:/c/Users/Exia/tools/dart-sass:$PATH"

# 2. 构建（改过样式/模板必须 --cleanDestinationDir，--gc 不会清 public/ 残留 CSS）
hugo --gc --minify --cleanDestinationDir

# 3. 本地预览（推荐：静态产物 + 评论/音乐接口反代到线上）
node dev-server.mjs                       # http://127.0.0.1:8899/
# 只用 Hugo 自带 server（无 Functions 反代）：
hugo server --buildDrafts --disableFastRender

# 4. 构建后校验站内链接（退出码 0 = 无断链）
python check-internal-links.py
```

新建文章：`hugo new content post/<slug>/index.md`，把 `draft` 改 `false`，填 `categories` / `tags` / `description`。如果要英文配对页，同目录补 `index.en.md`；未翻译时界面提示「仅界面提供中英切换」，不会露出误导性的「没有译文」报错。`date` 不要写成未来时间，否则 Hugo 默认不构建且不报错。

## 目录结构

```text
config/_default/     hugo.toml（baseURL/主题/语言/输出/frontmatter）、params.yml（功能开关）、
                     languages.toml、markup.toml、related.toml
content/post/        文章，一篇一个目录 + index.md / index.en.md
content/page/        独立页面（about / labs / links / search，均含中英双文）
archetypes/          文章模板
layouts/             站点层覆盖（见下表）
assets/              Hugo Pipes 处理的样式与图片；og/ 为每篇独立 OG 源图（构建时 fingerprint）
data/                vendor.yml（第三方依赖+SRI）、covers.yml（封面池）、external.toml
i18n/                zh.toml / zh-CN.yml / en.toml（界面双语）
static/              原样拷贝：_headers、fonts、images、img、avatar、favicon、
                     vendor、katex、waline、live2d、music、demo
functions/           Cloudflare Pages Functions（见下）
comments/            Waline 自建 Worker + D1 服务端
analytics/           访问统计 Worker（历史保留，站点当前用本地化 busuanzi + Waline）
scripts/             部署 / 素材 / OG 图生成（gen-og-images.mjs）/ demo 元信息 / 审计脚本
.github/workflows/   build.yml：CI 构建校验并上传 public artifact
```

### 站点层覆盖（升级主题前后必看）

Hugo 的 `layouts/`、`assets/` 是**文件级覆盖**；`static/`、`data/`、`i18n/`、`config/_default/` 是合并语义。

| 文件 | 作用 |
| --- | --- |
| `layouts/partials/head.html` | iconfont `preload` 改本地 `/fonts/iconfont.woff2`；输出 canonical、**hreflang**（每页恒 3 条：`zh-CN` / `en-US` / `x-default`，缺译文时对应语言回退自身、`x-default` 指中文版）、**`meta[name=build]` + `window.__reimuBuildId`**（`pjax_main.ts` 源文件内容指纹，全站恒同值，供 Pjax 发版护栏）、无条件 `meta robots`（search/404 `noindex`）；**CSS 分档按需加载**：`base`（main.scss + site.css）全站必载；`post`（post.scss + site-post.css）仅单页；`search` 仅搜索页；photoswipe 仅正文含图的单页；KaTeX 仅 `math: true`；Waline 仅启用评论的单页；404 跳过 loader/aos/aplayer；输出 `window.__reimuOptionalCss` 供 Pjax 补注入（按 href 去重，不重复注入）；**每篇独立 OG 图**：按 `assets/og/<slug>.jpg` 查找并 `fingerprint`，缺省回退 `assets/og/site.jpg`，输出 `og:image:width/height/alt` 与 `twitter:image`，`twitter_card: summary_large_image`；**favicon**：删掉未声明/无消费方的 512×512（357 KB，192 已覆盖）与从未声明的 48×48（6.8 KB，ICO 自带 48 层），其余 5 条统一 `?v=4` 手动破缓存 |
| `layouts/partials/helpers/vendorFont.html` | **字体延迟加载**：`custom_font` 的 CSS 不再 `<link rel=preload>`，改为首屏 `load` 后空闲（或首次交互）再注入，293KiB LXGW WenKai 不抢首屏带宽 |
| `layouts/partials/article.html` | 正文后插入 `partial "pitfalls.html"`（渲染 front matter 的 `pitfalls`）；数学文章带 `data-page-math`；文末挂 `post/nav.html` 与 `post/related.html` |
| `layouts/partials/css/prelude.txt` | SCSS 变量前导（从主题 `main.scss` 抽出，用文本 partial 避免引号被 HTML 转义），供 `main.scss` 与 `post.scss` 共用 |
| `layouts/partials/post.html`、`post/date.html` | `Lastmod ≠ Date` 时才输出更新时间；卡片补主分类/主标签胶囊与阅读时长强调 |
| `layouts/partials/post/comment.html` | `localhost` 下 `serverURL` 走同源 `/wl-v2`，避免本地预览 CORS |
| `layouts/partials/post/nav.html` | 文末上一篇/下一篇纯文字卡片（方向标签+箭头、标题两行截断、日期与主分类；仅一侧有文章时单卡占满整行） |
| `layouts/partials/post/related.html` | 文末相关文章（沿用 `related.toml`：tags 100 / categories 200，阈值 60，最多 3 篇，排除自身）；卡片顶部带封面缩略图（有 `cover` 用 `cover`，缺省回退封面池首图；`loading=lazy` + `decoding=async`，桌面 16:9、移动 4:3 横排） |
| `layouts/partials/pitfalls.html` | 站内自建：文末踩坑列表 |
| `layouts/post/list.html`、`layouts/page/search.html` | `/post/` 列表页、本地索引搜索页 |
| `layouts/_default/list.algolia.json` | **项目层覆盖搜索弹层索引模板**：原版按 `WordCount > 1000` 才截断，中文站 32 条、英文站 59 条仍全文入索引（`/en/algolia.json` 388 KB）；改为无条件 `replaceRE \s+ " "` + `truncate 1000`（短文章保留全文），两份索引从 517 KB 降到 227 KB（中文 117 KB / 英文 115 KB，省 278 KB）；弹层本身在点开 `.popup-trigger` 时才 fetch、按 URL 缓存不重复请求 |
| `layouts/robots.txt`、`layouts/sitemap.xml` | 屏蔽 `/page/` 分页路径、规范 `lastmod` 格式 |
| `layouts/_shortcodes/demo.html` | `{{< demo name="..." >}}` 把 `static/demo/*.html` 包成卡片 |
| `assets/css/iconfont.scss`、`assets/css/site.css` | 本地图标字体；站内补丁样式拆三份：`site.css` 全站基础件（反馈弹层/页脚统计/动效/首页卡片胶囊/侧栏胶囊/首页封面统一裁切与渐变遮罩），`site-post.css` 单页专属（正文排版、踩坑块、评论反馈、阅读进度条、目录高亮、文末导航与相关文章缩略图），`site-search.css` 搜索页专属 |
| `assets/css/post.scss`、`assets/css/_post-vars.scss` | 单页专属主题样式：从主题 `main.scss` 拆出 `article / highlight / sponsor / comment / share` 五个片段，只复制 SCSS 变量、不重复输出 `:root` |
| `themes/hugo-theme-reimu/assets/css/main.scss` | **主题目录内改写**：顶部改为引用 `css/prelude.txt`；移除已拆出的 5 个单页片段 import（全局布局/列表/侧栏/搜索/播放器等仍在 base 包） |
| `themes/hugo-theme-reimu/assets/js/pjax.ts` | 同步 head meta（含 `og:image`、`og:image:width/height/alt`、`twitter:card`、`twitter:image`、canonical、hreflang、`meta[name=build]`、keywords、robots）；`ensureOptionalCss()` 在 Pjax 换页后按新 DOM 特征补注入 post / search / photoswipe / KaTeX / Waline 样式（不重复注入）；**buildId 护栏**：`pjax:success` 比较 `meta[name=build]` 与 `window.__reimuBuildId`，不一致（JS 发过版）整页刷新一次，避免 immutable 旧 JS 配新 HTML |
| `themes/hugo-theme-reimu/assets/js/algolia_search.ts` | **主题目录内改写**：读 `/algolia.json` / `/en/algolia.json` 做前端过滤，零凭证零外域 |
| `themes/hugo-theme-reimu/assets/js/pjax_main.ts` | **阅读体验**：顶部阅读进度条 + 目录滚动高亮（桌面侧栏与移动抽屉共用状态；点击目录锁定高亮并带偏移平滑滚动；`window.__reimuReadingCleanup` 在 Pjax 重放前清理旧监听器/进度条，避免重复绑定与旧回调操作新页面） |
| `layouts/partials/helpers/vendorCdn.html` | **项目层覆盖**：给本域 `/vendor/*` 与 `/live2d/js/*` 的引用统一追加 sha384 内容指纹 `?v=<12位>`（取自 `data/vendor.yml` integrity，base64url 化），破 CF 旧 30 天缓存键；升级 vendor 同步 integrity 即自动换 URL，不必手工升版；`local\|live2d/` 这类用于 JS 路径拼接的 base 不受影响 |
| `themes/hugo-theme-reimu/layouts/partials/afterFooter.html` | 去掉 algolia/instantsearch SDK（本地索引搜索）、SW 已关闭（`service_worker.enable: false`，内联注销脚本 + 清空 Cache Storage）、保留 AOS 初始化；**Live2D 延迟加载**：`load` 后空闲或首次交互才 `live2d.init()`（桌面端约 200KiB 库+模型）；**移除 Mermaid 加载分支**（`.Store.Get "hasMermaid"` + `.Params.mermaid` 门控的 93 行，含 svg-pan-zoom 逻辑）；busuanzi 脚本不再硬编码 `?v=4`，改走统一指纹 |
| `themes/hugo-theme-reimu/layouts/partials/helpers/ts.html` | **主题目录内改写**：production 分支在 `js.Build` 后按 `fingerprint "sha256"` 输出 `/js/<name>.<hash>.js`（显式传 `target` 的站根 `sw.js` / `sw-register.js` 保持固定名不走指纹），配合 `/js/*` immutable；显式 `target` 的产物仍站根固定名 + no-store 语义 |
| 主题 `data/vendor.yml`、`config/_default/params.yml`、`archetypes/default.md`、`assets/css/partials/highlight.scss` | **主题目录内改写**：Mermaid 整体下线——两层 vendor 表条目（站点层 `local|` 与主题层 `webcache|` 同 sha384）、`mermaid.zoom` 配置、archetype 的 `mermaid: false`、`.article-entry .mermaid` 样式一并删除；配套删 `_default/_markup/render-codeblock-mermaid.html` |
| `themes/hugo-theme-reimu/layouts/partials/sidebar/commonBar.html` | 侧栏简介新增 `params.tagline` 一行定位展示 |
| `static/live2d/js/live2d-autoload.js` | `apiPath` 指向 `/live2d/api/`，工具栏图标内联 SVG |

> 改过主题目录内文件后，须同步更新 `data/vendor.yml` 对应条目的 sha384，否则 SRI 会拦。

## 功能与本地化现状

**主题官方功能**：`params.yml` 开启 APlayer/Meting、Live2D、AOS、动态主题色（Material You）、Pjax、Pace、鼠标烟花、代码复制、数学公式 KaTeX、分享、返回顶部、文章版权、页面更新提示等；风格对齐官方 demo，不保留自定义视觉层。

**第三方依赖全部本地化**：`data/vendor.yml` 中 24 条 `local|` 指向 `static/vendor/`、`static/live2d/`、`static/katex/`、`static/waline/`，其中 22 条经 `check-sri.py` 逐条 sha384 一致、当前 22/22（已删 `instantsearch`、`algoliasearch-lite`、`mermaid` 三个死条目）；加载期外域请求仅 Cloudflare Insights 与本地化后的 busuanzi（无 `npm.webcache.cn` / `fastly.jsdelivr.net` / `api.injahow.cn` / `p3.music.126.net`）。

**Mermaid 已整体下线**：全站 0 篇文章使用 `mermaid: true` / mermaid 代码块，却留着两份共 6.81 MiB 的 `mermaid.min.js`（`static/vendor/` 进产物、`assets/` 不进产物）、`static/mermaid/LICENSE`、两层 vendor 表条目与 93 行模板分支。现已全部删除，`functions/_middleware.js` 对 `/vendor/mermaid.min.js`、`/mermaid/LICENSE` 精确返回 404（防 CF 边缘对已缓存对象软保留 200）；`svg_pan_zoom` 等无关条目不动。提到它的 9 篇历史文章（中英 18 个文件）正文保留当时实测数字，仅在文末加「补记」说明现状。

| 模块 | 实现 |
| --- | --- |
| 搜索 | 构建期产出 `public/algolia.json` 与 `public/en/algolia.json`（各 60 条、content 截断 1000 字符、约 117–120 KB / 份）；弹窗走主题 `algolia_search.ts` 本地过滤（点开搜索才 fetch，`dataCache` 防重复，Pjax 后仍可用），`/search/` 页走 `layouts/page/search.html` 内嵌索引（不拉 `algolia.json`），**零 Algolia 凭证、零外部请求** |
| 音乐播放器 | APlayer + Meting 对齐官方 demo，歌单 2265921590；`preload: none` 避免首屏预下载 10.2 MB 音频 |
| 歌单本地化 | `static/music/playlist.json`（152 首、24.8 KB）、`pic/*.webp`（132 张、约 980 KB）、`lrc/*.txt`（152 份）；`meting_api: "/music/playlist.json"` |
| 音频解析 | `functions/music/url.js` → `/music/url?id=<songId>`：取网易外链 302 的 Location 并升级 `http://` → `https://` 解决混合内容；CF 边缘直连被回 404 时 fallback 到 Meting 解析 |
| Live2D | 模型 / 动作 / WebP 贴图 / 静态 API（`/live2d/api/`）/ 工具栏图标全在 `static/live2d/`，默认 Pio 模型；**延迟加载**：首屏 `load` 后空闲或首次交互才初始化（移动端本就 `screen<768` 不加载） |
| 评论 | Waline v2 客户端 + 表情全本地化，同域反代 `/wl-v2/*`（站内客户端，裸 payload）与 `/wl-api/*`（管理后台 v3），`/ui/` 为管理面板；数据存自建 D1 |
| 反馈通知 | `functions/feedback-notify/index.js`：反馈落库后前端 fire-and-forget POST，服务端用 CF 环境变量密钥推第三方，前端零接触 |
| 访问统计 | `footer.busuanzi: true` 用本地 `/vendor/bsz.pure.mini.js?v=4`（JSONP 失败自动重试 4 次，全部失败时回显 `localStorage` 上次成功值，缓解 `busuanzi.ibruce.info` 双 IP 后端偶发 502 导致页脚空白）；文章阅读量走 Waline `/article`（`waline.pageview: true`） |
| 缓存 & SW | `static/_headers` 按「文件名有无内容哈希」分档（`/css/*`、`/og/*`、`/fonts/*` immutable；`/js/*` 已由 `helpers/ts.html` 全量指纹化（`main.<sha256>.js` 等），也 immutable；`/favicon/*`、`/favicon.ico`、`/img/*`、`/avatar/*` 固定名 7 天，favicon 换图靠 head 里的 `?v=` 升版破缓存）；发版后旧会话（Pjax 中跑旧 JS）由 head 的 `meta[name=build]`（内容指纹，全站恒同值）+ `pjax.ts` 的 buildId 护栏整页刷新一次恢复一致；`/`、`/vendor/*` 设 `no-store` + `CDN-Cache-Control: no-store` 绕开 CF 4h 缓存与固定名 vendor 脚本陈旧（已缓存对象不受新规则影响，必要时用 `?v=` 破缓存）；SW 已关闭（`service_worker.enable: false`），构建不再产出 `sw.js` / `sw-register.js`，页面内联脚本会让老访客注销旧 SW 并清空其 Cache Storage；`functions/_middleware.js` 对旧路径与退役资产直接返回 404/301。**/vendor/* 旧缓存对象治理（2027-01-01）**：Pages 自动生成的 `_routes.json` 会把静态资源排除在 Functions 外，且边缘缓存 HIT 的响应不经过 Functions——`static/_routes.json`（include `/*`、排除重资产目录）让中间件接管 `/vendor/*` 新鲜回源响应并改写 `Cache-Control: no-store`（`?mwprobe=1` 可探针中间件版本）；2026-12-21 前后按旧 30 天规则缓存的对象不改动已缓存响应头，故由项目层 `helpers/vendorCdn.html` 给 `/vendor/*` 与 `/live2d/js/*` 引用统一追加 sha384 内容指纹 `?v=`，全站改走新缓存键 → 新鲜回源 → `no-store`，旧 HIT 对象无人请求并在约 2027-01-20 自然失效，无需 CF 面板 Purge；`/live2d/js/*` 同步补 `no-store` + `CDN-Cache-Control: no-store`（该目录被 `_routes.json` 排除在 Functions 外，靠 `_headers` 生效），替代 `/live2d/js/live2d-autoload.js` 原先的 CF 默认 14400 档；回归 `audit-vendor-cache.mjs` |

| 可访问性 & 动效 | `assets/css/site.css` 末尾「方向 5+10」全局收口（不碰主题源码）：裸 `:focus-visible` 2px 焦点环（仅键盘显形、关闭过渡避免 0.3s 延迟，覆盖滚动容器与搜索输入框）；`--grey-9` 明暗分档提到 WCAG AA（浅 `#646464` / 暗 `#a8a8a8`）、动态主色浅底红字压暗一档、暗色浅粉底白字翻深色（语言菜单 / 侧栏当前项 / 评论选择器 / 看板娘橙标）、aplayer 固定灰字跟随主题；`prefers-reduced-motion: reduce` 全局停动画与位移（`transition-duration: 0.01ms` 保留 `transitionend` 给分享弹层，并同级覆盖主题 `blur-darken !important`）。回归 `audit-a11y.mjs` 29/29 |
| 视觉收尾（方向 7/8/9） | 仍在项目层 CSS 收口：方向 9 首页卡片 `.post-title` 由单行 `nowrap` 改两行 clamp（原 6/6 标题被硬截），桌面卡高 252px、标题 23px / 摘要 14px `--grey-9` / 元信息 12.5px 四级字阶，浅色补 `--shadow-card`；方向 8 暗色 `.article-entry img` 取消主题 `brightness(70%)` 与 `blur-darken` 动画（50 张深色底 SVG 信息图恢复原色），插图与代码块统一圆角 10px / 1px `--color-border` / `--shadow-card`，代码行号改 `--highlight-comment`；方向 7 文末按 32/36/36px 递进（上下篇 → 相关文章 → 评论区），评论区顶加 1px 分隔与 24px 留白、相关卡标题两行等高、补记 blockquote 与代码块拉开间距并弱化底色。回归 `audit-directions.mjs` 13/13 |

### Cloudflare Pages Functions

| 路径 | 文件 | 说明 |
| --- | --- | --- |
| 全局 | `_middleware.js` | `blog-err.pages.dev` / `exia.pvf.cc` → `https://exia.loc.cc` 301；预览域放行 |
| `/music/url` | `music/url.js` | 网易音频 Location 升级 https + Meting fallback |
| `/wl-v2/*` | `wl-v2/[[path]].js` | Waline v2 同域反代（站内客户端） |
| `/wl-api/*`、`/api/*` | `wl-api/[[path]].js`、`api/[[path]].js` | 管理后台 v3 与 OAuth 兼容路由 |
| `/ui/*` | `ui/[[path]].js` | 重写 dashboard 注入的 `serverURL`，OAuth 302 的 `redirect` 回调域名改同域 |
| `/feedback-notify` | `feedback-notify/index.js` | 同源 POST 校验 + 4 KB 上限，密钥只在 Pages 环境变量 |

`functions/_lib/waline-proxy.js` 主动删掉 `access-control-*` 响应头，所以评论接口**只服务同源**；`serverURL` 在 `config/_default/params.yml` 写相对路径 `/wl-v2`，由 `layouts/partials/post/comment.html` 用 `location.origin` 补成绝对地址，保证主域 / 预览域 / 本地反代都能用。

## 构建与验证

- **CI**：`.github/workflows/build.yml` 在 push / PR 时用 Hugo `0.171.2` + Dart Sass `1.108.2` 跑 `hugo --gc --minify --baseURL "${{ vars.SITE_BASEURL || 'https://exia.loc.cc/' }}"` 并上传 `public` artifact。
- **生产部署**：Cloudflare Pages Git 集成，push `main` 自动构建。不要给 CF 构建命令加 `--baseURL $CF_PAGES_URL`，canonical / og:url 只认 `config/_default/hugo.toml` 的 `baseURL`。
- **发布前自检**：`hugo --gc --minify --cleanDestinationDir && python check-internal-links.py`；当前基线为 572 页 / 57,580 条引用 / 断链 0。
- **独立 OG 图**：`node scripts/gen-og-images.mjs`（本机 Chrome headless + Node 22，无 npm 依赖）读取 `content/post/*/index.md` 的标题/摘要/分类/标签/日期与正文首个 `/img/*.svg` 插图，批量生成 1200x630 JPEG 到 `assets/og/<slug>.jpg`（另有全站默认图 `assets/og/site.jpg`）；`--only=slug1,slug2` 只重生成指定篇、`--site` 只重生成默认图。**新增文章或改标题/分类后需重跑并把产物一起提交**（CI / Cloudflare Pages 构建不跑该脚本）；`head.html` 用 `resources.Get` + `fingerprint` 输出带内容哈希的 `/og/<slug>.<hash>.jpg`，改图即换 URL。
- **SRI**：`data/vendor.yml` 中 `local|` 条目的 `integrity` 与 `static/` 文件逐条 sha384 一致（工作区根 `check-sri.py` 可复跑，当前 22/22）。

## 文档索引

| 文件 | 内容 |
| --- | --- |
| `CHANGELOG.md` | 逐次变更与排障记录 |
| `SELF-CLAIM-CLOSURE-2026-12-21.md` | 「文章里承认过的问题 → 站上当前状态」对照表与闭环证据 |
| `SCAN-REPORT-2026-12-20.md` | 全站扫描报告（外域、缓存、SRI、断链） |
| `AUDIT-SUMMARY.md` | 早期站点审计结论 |
| `LASTMOD-DIAGNOSIS.md` | `lastmod` 浅克隆漂移取证与修复 |
| `INTERLINK-CHANGES.md` | 站内互链改造记录 |
| `PITFALLS-PLAYBOOK.md` | 8 条真实排障坑位速查手册（DNS / 双层缓存 / 点击命中链 / 审计盲区 / Hugo 日期等，含判定命令与防复发检查） |
| `README.legacy.md` | Stack v4.0.4 时期的完整维护文档（历史存档，命令/路径已不适用，仅作排障知识参考） |
