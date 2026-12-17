# 变更说明

记录会影响站点输出（页面 / sitemap / RSS / OG）的改动。纯内容更新不记。

本项目没有语义化版本号，按日期归档；每条注明提交哈希，可直接 `git show <hash>` 查看完整 diff。

---

## 2026-12-17 — 后台 OAuth 登录 404（/api/oauth 无路由）

**类型**：评论 / 线上故障 · **影响面**：Waline 管理后台 GitHub 等第三方登录

**现象**：面板停在 `/wl-v2/ui/profile`（野生后台路径）点 GitHub 登录，弹 `exia.pvf.cc/api/oauth` 404。

**根因**：后台 dashboard 原生 HTML 注入 `window.serverURL = new URL('/api/', location.href)`，面板按 `/api/oauth` 发请求；本站只有 `/wl-api`、`/wl-v2` 两条反代，无 `/api`，故 404。正路 `/ui/` 的反代有 `rewriteDashboard` 把 serverURL 改成 `/wl-api/`，不会踩坑——问题只出在野生后台路径（缓存 / 历史链接 / `/wl-v2/ui` 透出的旧页面）。更深的坑：上游 OAuth 302 把回调地址埋在 `redirect` 查询参数里（URL 编码），常规 Location 回写只解析最外层 host，碰不到；不修的话 GitHub 授权后浏览器直连被污染的 workers.dev 回调，国内必挂。

**做法**：① 新增 `functions/api/[[path]].js` 兼容路由兜底 `/api/*`；② `_lib/waline-proxy.js` 抽出 `rewriteLocation`，把上游 origin 的 raw / 单层编码 / 双层编码形态换成本站，并把 `/wl-v2/ui`、`/wl-api/ui`、`/api/ui` 野生路径归一到 `/ui`；③ `/ui` 与 `/wl-v2` 路由开 `uiPassthrough`，后台路径同源放行不套 API 前缀。

**验证**：`probe-oauth-location.mjs` 11/11（回调域名替换单/双层编码、野生路径归一、常规映射不回归、跨站保留）；全 Functions 语法通过，Hugo 构建正常。

---

## 2026-12-16 — 反馈接入第三方即时通知

**类型**：评论 / 功能增强 · **影响面**：全部文章页反馈表单

**做法**：新增 CF Pages Function `functions/feedback-notify/index.js`，反馈落库后前端 fire-and-forget `POST /feedback-notify`，服务端拿 env 里的密钥推第三方。支持 Server酱³ / PushPlus / 飞书 / 钉钉 / Telegram / 自定义 webhook 六渠道，密钥只在 `NOTIFY_KEY` / `NOTIFY_TARGET` / `NOTIFY_CHANNEL` 三个环境变量里，前端零接触。未配置时静默降级，不影响反馈提交。

**安全**：同源校验（Origin）、body 4 KB 上限、上游错误吞掉、8 秒超时。`layouts/partials/post/comment.html` 提交成功分支加旁路通知调用；README 补配置表。

**验证**：`probe-notify.mjs` 用 fetch stub 测 6 渠道 payload + 降级 + 校验 + 上游失败，23/23 通过；Hugo 构建确认通知调用进入产物、Function 语法通过。

---

## 2026-12-16 — baseURL 改为主域名 exia.pvf.cc

**类型**：站点配置 / SEO · **影响面**：全站 sitemap、OG、RSS、canonical

**问题**：`baseURL` 一直是 `https://blog-err.pages.dev/`，但主域名是 `exia.pvf.cc`。sitemap 110 条 URL、每篇文章的 `og:url` / `og:image`、`index.xml` 订阅地址全指向 pages.dev，分享到微信/推特时封面与回链走错域名。

**做法**：`config/_default/hugo.toml` 改 `baseURL = "https://exia.pvf.cc/"`；`.github/workflows/build.yml` 的 `--baseURL` fallback 同步改（原 `example.pages.dev` 是错的），避免将来 CI 链路覆盖回去。评论不受影响——按 `location.pathname` 存储，与域名无关。

**验证**：本地构建 sitemap 110/110 全为 `exia.pvf.cc`，文章 `og:url`、RSS 均为新域名，评论 `serverURL` 仍走 `location.origin` 同源。文章正文里残留的 `blog-err.pages.dev` 是 CDN 回源那篇的技术示例，属内容不动。

---

## 2026-12-16 — 反馈按钮改站内表单（原 mailto 点不开）

**类型**：评论 / 功能修复 · **影响面**：全部文章页评论区

**问题**：首版反馈按钮是 `<a href="mailto:...">`。邮件链接依赖本机注册了邮件客户端；在预览面板 / 内嵌浏览器 / 没配邮件客户端的机器上点击无反应，表现为「点不开」。

**做法**：`layouts/partials/post/comment.html` 把按钮改成 `<button>`，点击弹出站内模态框表单（昵称 / 邮箱 / 反馈内容 + 自动带来源页面）。提交走同源 `POST {{ waline.serverURL }}/comment`，与评论区共用 `/wl-v2` Functions 反代，固定 `url: "/feedback"` 让反馈在 Waline 后台聚合成一个「页面」，正文含来源页与标题。前端做必填 + 邮箱格式校验、提交中/成功/失败状态、限流错误友好化；Esc / 点遮罩 / 取消按钮均可关闭。PJAX 切页先删旧按钮/弹层再插，Esc 监听用全局标记防重复绑定。

**样式**：`assets/css/site.css` 追加 `.cf-modal` 弹层（毛玻璃遮罩 + 主题变量卡片，明暗自动适配），保留原描边胶囊按钮。主题源码零改动。

**验证**：端到端实测「点按钮→弹层→空字段校验→填表提交→显示成功→Waline 后台 /feedback 可见」全通；三档弹层可见、零控制台错误；全站 197 页 × 1440/390 两档零溢出；评论区请求无回归。新增工具 `probe-feedback-form.mjs`。

---

## 2026-12-15 — 评论区新增「反馈」按钮

**类型**：评论 / 功能 · **影响面**：全部文章页评论区

**做法**：`layouts/partials/post/comment.html` 在评论系统选择器（`waline` 标签）同行右侧注入一个「反馈」按钮。首版走 `mailto:`，因内嵌浏览器无邮件客户端点不开，已于 2026-12-16 改为站内表单（见上）。

**样式**：`assets/css/site.css` 追加描边胶囊样式（消息图标 + 「反馈」），颜色取主题朱砂红变量，明暗双模式自动适配；移动端零溢出。主题源码零改动。

---

## 2026-12-14 — 自定义域名下评论区 `Failed to fetch`（跨源 CORS）

**提交**：`a0800d8`（远端 `319a2b1`） · **类型**：评论 / 线上故障 · **影响面**：从 `exia.pvf.cc` 访问的全部文章页

**现象**：截图里输入框、登录、排序都在，列表区只有一个「刷新」按钮，并弹「exia.pvf.cc 显示 Failed to fetch」。预期是空列表文案「来发评论吧~」。

**根因**：`waline.serverURL` 写死 `https://blog-err.pages.dev/wl-v2`，而老板实际访问 `exia.pvf.cc` —— 跨源。CDP 抓包对照：

| 来源 | 请求 | 结果 |
|---|---|---|
| `exia.pvf.cc` | `OPTIONS /wl-v2/article` | `204`，但无 `Access-Control-Allow-Origin` |
| `exia.pvf.cc` | `GET/POST` ×3 | `undefined`，body 空，浏览器拦截 |
| `blog-err.pages.dev` | 同样 3 个请求 | 全 `200`，正常返回 JSON |

`functions/_lib/waline-proxy.js` 主动删 `access-control-*` 响应头，Functions 不带 CORS；预检即便回 204，后续请求照样被拦。Waline 捕获 `TypeError: Failed to fetch` 后 `alert()`，列表退化成「刷新」。**接口本身没坏**：同源直打 `exia.pvf.cc/wl-v2/comment` 返回 200。

**修法**：`serverURL` 改为跟随当前域名的同源路径。
1. `config/_default/params.yml`：`serverURL: "/wl-v2"`。
2. `layouts/partials/post/comment.html`：相对路径用 `location.origin` 补成绝对地址再交给 Waline（其归一化只认带协议的）；填绝对 URL 时原样使用，保留切外部后端的口子。

两个域名绑同一 CF Pages 项目，`/wl-v2` Functions 在两者下都可用，同源后 CORS 不再参与。此前「线上同域正常、只有本地是假象」的判断只对 `blog-err.pages.dev` 成立，对自定义域名不成立，已一并纠正。

**验证**：本地与线上 `exia.pvf.cc` 各 42/42 页 0 异常，每页 3 个 `/wl-v2` 同源请求全部成功、无 OPTIONS 预检，评论区显示「来发评论吧~」。线上单页请求轨迹：`GET /wl-v2/comment` → 200、`GET /wl-v2/comment?type=count` → 200、`POST /wl-v2/article` → 200。

---

## 2026-12-14 — 本地预览评论区只剩「刷新」按钮

**提交**：`d750482`（远端 `72190c9`） · **类型**：评论 / 开发工具 · **影响面**：只改本地预览；线上评论区行为不变

**现象**：截图里输入框正常、标题和排序正常，但列表区只有一个「刷新」按钮。用 CDP 复现，两种来源表现不同：

| 来源 | 请求 | 结果 |
|---|---|---|
| 线上 `https://blog-err.pages.dev/p/audit-log/` | 3 个 `/wl-v2/*` 全部同源 | 42/42 文章页 `empty` 或 `list`，**0 失败、0 报错** |
| 本地 `http://127.0.0.1:8899/p/audit-log/` | 3 个请求跨域打 `blog-err.pages.dev/wl-v2/*` | `net::ERR_FAILED` ×3，`TypeError: Failed to fetch` ×3，列表渲染成「刷新」 |

**根因**：`waline.serverURL` 必须是绝对地址（客户端归一化函数只认带协议的值），于是本地预览也会去打线上域名；而 `functions/_lib/waline-proxy.js` 会主动删 `access-control-*`，跨域被浏览器拦掉。**截图那个状态是本地预览的假象，不是线上回归。**

**修法**（两处配合）：
1. 新增 `dev-server.mjs`：吐 `public/` 的同时把 `/wl-v2/*`、`/wl-api/*`、`/ui/*` 原样反代到线上（同源）。`WALINE_UPSTREAM` 可指向本地 `wrangler dev`，用本地 D1、不写线上数据。
2. `layouts/partials/post/comment.html` 站点层覆盖（整份复制，只改一处）：`hostname` 是 `127.0.0.1` / `localhost` 时 `serverURL = location.origin + '/wl-v2'`，线上仍用配置值。

**验证**：本地 36 请求全同源、0 失败、0 控制台报错，评论区显示「来发评论吧~」，不再有「刷新」。线上 42 页批量复扫仍全部正常。README 的「构建 & 部署」与「评论（Waline）」两节同步更新。

---

## 2026-12-13 — 换成 reimu 主题，外链依赖全部本地化

**提交**：`efe74f6`（远端 `1142151`） · **类型**：主题 · **影响面**：全站换皮，页面数 188 → 184（旧 Stack 分类/标签分页形状不同），URL 规则不变

**起因**：看过线上效果后决定换 `hugo-theme-reimu`。

| 处理 | 内容 |
|---|---|
| 新增 | `themes/hugo-theme-reimu/`（v0.16.1，来源提交 `3be8426`，vendored 普通目录，非 submodule） |
| 删除 | `themes/…/static/resources/`（13 MB 主题自带第三方库，一条没引用）→ `public/` 23 MB → 9.7 MB |
| 删除 | Stack 期的项目层覆盖：`layouts/_partials/**`、`layouts/{baseof,rss,sitemap}.xml`、`assets/scss/custom.scss`、`config/_default/{menu,params}.toml`、`content/page/archives/` |
| 新增 | `config/_default/params.yml`、`data/vendor.yml`、`data/covers.yml`、`i18n/zh-CN.yml` |
| 新增 | 项目层覆盖 5 个模板 + 1 个 SCSS + `static/css/site.css`（清单见 README「站点层覆盖清单」） |

**外链本地化**：`npm.webcache.cn` 对 `lazysizes` / `clipboard` / `pace` / `aos.css` 实测四连 **403**（0.04–0.28 s）。用到的 9 条依赖全部落到 `static/`，`data/vendor.yml` 改 `local|` 前缀：lazysizes、clipboard、pace、mouse-firework、aos.css、photoswipe（css + 两个 ESM）、katex css、iconfont（`static/fonts/iconfont.woff2`，10 KB，与主题 `icon_font` 同文件）。SRI 逐条用 `sha384` 复核：**10 条一致，0 条不一致**。

**踩到的坑**：

1. **SRI 会被 git 的换行归一化打穿**。`photoswipe.css` 从 jsdelivr 下载就是 CRLF，`git add` 提示转 LF，转完 sha384 立刻不符——部署出去的字节和本地算哈希的字节不是一个文件。`.gitattributes` 给 `static/vendor/**`、`static/katex/**` 加 `-text`，字节原样入库。
2. **`/page/` 会变成空 section**（`content/page/` 有子页无 `_index.md`）→ 加 `_index.md` + `build: render: never`。
3. **`/archives/` 要 `type: archives`**：主题只有 `layouts/archives/section.html`，没有 `_default/list.html`。
4. **搜索页 `outputs` 只能 `html`**；`$idx` 必须在 `define "main"` 内构造；`jsonify` 要 `| safeJS`，否则 `JSON.parse` 拿到字符串。
5. **移动端标题被 `nowrap` 截成「2026-...」** → `site.css` 767px 断点放开。
6. **`.gitignore` 没管住的死规则**：`static/_headers` 还是 `/scss/`、`/ts/` 那套，匹配 0 个文件（见下一条提交）。

**验证**：159 页 / 184 HTML / 259 静态文件；`hugo --gc --cleanDestinationDir` 后 `public/` 9.7 MB；本地与线上 1440px、390px 各 **184/184 零横向溢出**；文章 / 列表 / 归档 / 搜索 / 404 控制台零报错、**跨域请求 0**；`/search/?q=hugo` 返回 22 条。

---

## 2026-12-13 — 修评论：客户端走 v2 兼容挂载

**提交**：`10b62fc`（远端 `08dd019`） · **类型**：评论 · **影响面**：评论区与阅读量，页面输出不变

**现象（线上实测）**：文章页只有输入框没有列表；`.waline-comment-count` 显示 `[object Object]`；控制台 `Spread syntax requires ...iterable[Symbol.iterator] to be a function`，栈顶 `waline.js` 的 `list.push(...t.data)`。

**根因**：客户端与服务端 API 代数不一致，两边都「官方」：

- 客户端是 reimu 钉死的 `@waline/client@2.15.8`：解包函数只判 `errno` 就原样返回 body，随后直读 `body.data / body.count / body.totalPages`；计数是 `json()` → `Array.isArray(e)?e:[e]` → 逐项 `.toString()`。
- 后端是 `@waline/worker@0.1.0`（v3 内核），同一套 handler 挂两个前缀：`addRoutes("/api", false)` 包 `{errno,data}`；`addRoutes("", true)` 走 `run(handler, deprecated=true)`，`raw=true` 让 `success()` 直接 `json(data)`，**不包 errno**。
- 原 `/wl-api` 回源到 `/api` → v2 客户端吃 v3 形状 → 全崩。

**本地 wrangler dev + 本地 D1 实测**（选方案的依据，不是猜）：

| 请求 | 返回 |
|---|---|
| `/api/comment?type=count` | `{"errno":0,"data":[0]}` |
| `/comment?type=count` | `0` |
| `/api/comment?path=…` | `{"errno":0,"data":{"page":1,…,"data":[]}}` |
| `/comment?path=…` | `{"page":1,"totalPages":0,"pageSize":10,"count":0,"data":[]}` |
| `/article?path=/x/&type=time` | `0`（多路径时 `[0,0]`） |

**改法**：新增 `functions/wl-v2/[[path]].js`，`/wl-v2/*` 回源到**根挂载**（不带 `/api`），`stripPrefixes` 置空；`/wl-api` 保持 v3 形状留给管理后台 `/ui`；`params.yml` 的 `waline.serverURL` 改 `https://blog-err.pages.dev/wl-v2`。

**验证（线上）**：`.waline-comment-count` = `0`、`.waline-pageview-count` = 递增数字、评论列表容器正常渲染；文章页 36 个请求全同源、**0 失败、0 控制台报错**。

---

## 2026-12-13 — _headers 按 reimu 路径重写

**提交**：`e465b8b`（远端 `27cbcd4`） · **类型**：缓存 · **影响面**：无 DOM 变化，只改响应头

`static/_headers` 还是 Stack 时期的 `/scss/*`、`/ts/*`、`/mermaid/*`、`/photoswipe/*`，换主题后全部匹配 0 个文件。按「文件名带不带内容哈希」重写：`/css/main.min.*`、`/css/loader.min.*`、`/fonts/*` 给 `immutable`；`/css/site.css`、`/js/*` 给 600 s（名字固定，升级后 URL 不变）；`/vendor/*`、`/katex/*`、`/waline/*` 给 30 天；`/img/*`、`/images/*`、`/avatar/*` 给 7 天。

**这条改了三轮，前两轮都是线上实测才发现不对**：

| 轮次 | 提交 | 发现的问题 |
|---|---|---|
| 1 | `e465b8b`（远端 `27cbcd4`） | 按 `/css/main.min.*` 这种**文件名通配**写，线上拿到 `max-age=0, must-revalidate` —— CF Pages 的 `_headers` 只认 `/dir/*` 目录通配，文件名通配匹配 0 个文件 |
| 2 | `2b8a12d`（远端 `eca901c`） | 改成 `/css/*` 整目录 immutable + 后面 `/css/site.css` 压回 600 s。线上响应头是 `public, max-age=31536000, immutable, public, max-age=600` —— **CF 把两条规则的值拼接，不是覆盖**，浏览器只认第一段 |
| 3 | `737df82`（远端 `c7540d6`） | 把 `site.css` 从 `static/` 挪到 `assets/`，改成 Hugo Pipes `minify + fingerprint`，产物 `site.min.<96hex>.css`。至此 `/css/` 下全部是「内容变则 URL 变」的指纹文件，只留一条 `/css/*` immutable 就够 |

另外这一轮还暴露了推送脚本的缺口：`git diff --name-status` 里重命名是 `R100 old new`，`push-api.mjs` 当时只写新路径、不写旧路径的 `sha:null`，远端就留了个幽灵文件（线上 `/css/site.css` 仍 200）。脚本已修（`R` 现在同时产出 `D` + `A`），幽灵靠下一提交的真实删除清掉。

---

## 2026-12-13 — 回退安知鱼外观，恢复 Stack 原版

**提交**：`76ff2a0`（走 Git Data API 落为远端 `e8e88cf`，tree 相同） · **类型**：主题/视觉 · **影响面**：全站 188 页 DOM 与 CSS 回到 Stack 原版，URL / sitemap / RSS / OG 不变

**原因**：看过上线效果后否掉这套外观。

**做法**（即 `9502e7a` 提交说明里写的那条回退路径）：

| 处理 | 路径 |
|---|---|
| 删 | `assets/scss/style.scss`、`assets/scss/anzhiyu/`（10 个文件） |
| 删 | `layouts/_partials/azy/`（7 个）、`layouts/{404,archives,home,list,single}.html`、`layouts/page/search.html` |
| 删 | `static/img/banner.webp`（142 KB，复刻版专用） |
| 恢复 | `layouts/baseof.html` → `9502e7a^`（`5bf6d49` 版本） |

`themes/hugo-theme-stack/` 全程未动，所以删掉项目层覆盖即回落到原版外观；`assets/scss/custom.scss` 保留，主题的 `style.scss` 自己 `@import "custom.scss"`，本地字体与既有定制照旧生效。

**验证**：重建 161 页 / 198 个 HTML；`--cleanDestinationDir` 后 `public/scss/style.min.*.css` 只剩 1 份 60,856 B，`azy-` 命中 **0**，`@font-face` **5** 个；CDP 实测首页 / 文章页 / 移动端**控制台零报错**、`bodyOver` 无溢出；全站扫描 **1440px 188/188** 与 **390px 188/188** 零横向溢出。

**保留**：`README` 里 `dart-sass` 必须进 PATH、`hugo --gc` 不清 `public/` 要配 `--cleanDestinationDir` 两条环境坑——与外观无关，仍然适用。

复刻版随时可取回：`git checkout 9502e7a -- assets/scss layouts static/img/banner.webp`。

---

## 2026-12-13 — 换成安知鱼外观：项目层重写视觉，主题一行未改

**提交**：`9502e7a` · **类型**：主题/视觉 · **影响面**：全站 188 页的 DOM 与 CSS 全换，URL / sitemap / RSS / OG 不变

**起因**：想把 Hexo 的安知鱼主题（`exia-blog-hexo`，v1.7.1）用到这个 Hugo 站上。

**结论：装不上，只能重写。** 两边不是「换个主题目录」的关系：

| 层面 | 安知鱼 v1.7.1 | 本站 |
|---|---|---|
| 模板 | Pug 121 + Stylus 72 + JS 57（320 文件 / 2.0 MB） | Go template + SCSS |
| 运行时 | `hexo.extend.helper.register` 注册 13 个 helper + 2 个 filter；模板内 `theme.*` 842 处、`url_for` 255 处、`_p()` 片段缓存 213 处 | Hugo 编译期，无 Node 运行时 |
| 数据 | 靠 `hexo-generator-searchdb` / `hexo-abbrlink` / `hexo-bilibili-bangumi` 注入 | Hugo 原生 |
| 许可 | GPL-3.0 | — |

搜过：无官方或成熟社区的 Hugo 移植版。所以按参考站线上 `index.css` 的 `:root` 与 `[data-theme="dark"]` 逐键抓令牌，重写一套视觉层。

**做法：全部落在项目层，`themes/hugo-theme-stack/` 一个字节没动。**

| 新增 | 作用 |
|---|---|
| `assets/scss/style.scss` | 项目级同名覆盖主题入口，`head/style.html` 一行不用改 |
| `assets/scss/anzhiyu/_tokens.scss` | 双套令牌（亮 `#425aef`/`#f7f9fe`，暗 `#f2b94b`/`#18171d`），暗色走既有的 `[data-scheme="dark"]` |
| `assets/scss/anzhiyu/_{base,nav,banner,layout,card,aside,article,highlight,footer}.scss` | 布局与组件 |
| `layouts/baseof.html`（改） | 换成 `#body-wrap` + banner + main + footer 结构，保留 `head/head.html`（SEO 全套）与 `footer/include.html`（cookie 条、图片懒加载、代码复制） |
| `layouts/{home,list,single,archives,404}.html`、`layouts/page/search.html` | 五个页面类型重写 |
| `layouts/_partials/azy/*` | nav / banner / post-card / aside / footer / pagination / script |
| `static/img/banner.webp` | 142 KB，从 hexo 站取来 |

**关键数值均取自参考站实测**：`.layout` max-width 1200px / padding 1.25rem 1.5rem、`#aside-content` 300px、`.recent-post-item` height 18em + radius 12px、卡片阴影 `0 8px 16px -4px rgba(44,45,48,.047)`、banner 渐变 `0.55 / 0.15 / 0.42`。

**封面兜底**：42 篇的 `image` 全是空串。先试主色渐变，出来是六张一样的色块；改按目录名匹配 `static/img/<slug>.svg`，命中 33 篇（站里现成的文章配图），余下走几何纹理封面。SVG 是终端截图型信息图，用 `cover` 会把左边半句切掉，改 `contain` + 深底完整显示。

**踩到的坑**：

- **Dart Sass 根本没装**。本地一直吃 `resources/_gen` 里的旧编译产物，`--ignoreCache` 后才暴露 `Dart Sass not found`。CI 已装 1.108.2，本地补了同版本的 `sass.bat`。
- `hugo --gc` 不删 `public/` 残留，堆了 **10 份** `style.min.*.css`，我前几轮 grep 的是排序第一的旧文件，结论全错。必须 `--cleanDestinationDir`。
- `lineNumbersInTable = true` 时 chroma 输出 `<table class=lntable>`，默认 `table-layout: auto` 会按最长代码行把表顶到 2700px，整页横滚。改 `fixed` + 固定行号列，滚动交给代码列的 `pre`。
- 给 Markdown 表格加的 `display: block` 不能连带命中 `.lntable`，否则行号列与代码列上下堆起来。
- 行内 `code` 的长路径不换行会把段落顶出视口，需 `overflow-wrap: anywhere`；但 `pre` 内必须 `normal`，不然代码被折成几段。
- `/categories/` 是 taxonomy 总览页，`.Pages` 是分类条目本身，直接喂给文章卡片会渲染成「复现 2026-12-08」这种空卡。得用 `.Data.Terms.Alphabetical`。
- 移动端菜单只靠 `translateY(-120%)` 收不干净，父级是 absolute 定位的 nav，会漏半截「友链」在视口顶；加 `visibility: hidden` 兜死。
- 搜索页放 `layouts/` 根目录不生效——被主题的 `layouts/page/search.html` 抢先，必须在同路径覆盖。

**验证**：`--cleanDestinationDir` 重建 161 页 / 188 个 HTML，桌面 1440 与移动 390 两档全站扫描 **188/188 零横向溢出**（改前移动端 18 页溢出）；五个页面类型控制台**零报错**；站内搜索索引 42 篇、搜「Hugo」命中 20 条。

---

## 2026-12-13 — 管理后台 `/ui/` 同域映射 + admin 包本地化

**提交**：`1189543`（初版挂 `/wl-ui`，白屏） + `7b9938b`（改挂 `/ui`，可用） · **类型**：基础设施 · **影响面**：新增 2 个路由（`/ui/*`、`/waline/admin/*` 静态），评论接口反代逻辑抽成共享内核，sitemap 不变

**起因**：上一轮只修了读者侧 `/wl-api/*`，管理后台仍在 `exia-waline.meitu.workers.dev/ui/`——同一个被污染的域名，国内打不开。

**上游 `/ui` 不是静态目录**，是 `dashboard()` 现场吐的 HTML，直接反代会得到「能打开、但所有请求打本站 `/api/*` 全 404、脚本还从 unpkg 拉」的面板：

```html
<script>
  window.serverURL = null ?? new URL('/api/', location.href).href;
</script><script src="https://unpkg.com/@waline/admin"></script>
```

| 改动 | 文件 |
|---|---|
| 反代内核抽成共享模块（含头处理、Location 回写、cookie 剥 Domain、502 兜底），`_` 前缀不挂路由 | `functions/_lib/waline-proxy.js`（新增） |
| `/wl-api/*` 改为薄入口，行为不变 | `functions/wl-api/[[path]].js`（重写） |
| `/ui/*` 映射上游 `/ui/*`，HTML 两处改写 + 无尾斜杠 308 | `functions/ui/[[path]].js`（新增） |
| `@waline/admin@0.36.2` 本地化，729,624 B 原样未改 | `static/waline/admin/{admin.js,LICENSE,NOTICE.txt}` |
| 30 天缓存规则 | `static/_headers` |
| 链路与坑位 | `README.md` |

**关键坑**：
- **路径形状不能改**。第一版挂 `/wl-ui/`，结果页面 200、`/wl-api/token` 也 200、控制台零报错，但 `.waline-root` 里是空 DOM —— 面板的 react-router 路由**硬编码**为 `/ui`、`/ui/login`、`/ui/user`，`Access` 组件未登录时直接 `location.href = `${basename}/ui/login?redirect=…``，换个前缀后没有一个路由匹配得上。改为挂在 `/ui/`（与上游同形状）后正常。
- 上游那行是**赋值**（`window.serverURL = null ?? …`），把覆盖脚本插在它**前面会被整行覆盖**。改为换掉 `new URL('/api/', location.href).href` 字面量，再在 admin 包脚本前插一条兜底。
- `admin.js` 是 `fetch(serverURL + n.url)` 字符串拼接，`n.url` 形如 `comment`、`user/${id}`（不带前导斜杠），所以基址**必须以 `/` 结尾**：`/wl-api/`。
- `/ui` 与 `/ui/` 必须分开处理：都当空路径 308 会自己 redirect 自己成死循环。
- `@waline/admin` 的 `package.json` 写 MIT，tarball 里附的 LICENSE 却是 GPL-2.0 全文（上游打包混入的错误文本）。原样保留该文件不做删改，另写 `NOTICE.txt` 说明来源与版本。

**验证**（`wrangler pages dev` + mock 上游复刻 dashboard 模板）：

| 用例 | 结果 |
|---|---|
| `/ui/?x=1` | 308 → `/ui/?x=1` |
| `/ui/` | 200 HTML，`window.serverURL = null ?? "/wl-api/"`，`<script src="/waline/admin/admin.js">`，无 unpkg |
| `/wl-api/comment?type=count` | 上游收 `GET /api/comment`，query 原样 |
| `POST /wl-api/comment/42?method=PUT` + body + `Authorization` | 方法/体/头全保留 |
| 同源 302 / 跨域 302 | 分别改写为 `/wl-api/comment?y=2` / 原值保留 |
| `Set-Cookie` 带 `Domain` | 已剥离 |
| 上游断连 | `502 {"errno":502,...}` |
| `/wl-api/api/*` 容错 | 归一化为 `/api/*` |

---

## 2026-12-13 — 评论同域反代：`/wl-api/*`（修国内读者评论区全挂）

**提交**：`31006cf` · **类型**：基础设施修复 · **影响面**：全部 45 个挂载评论的页面注入的 `serverURL` 变更，sitemap 不变（101），静态产物不变

**起因**：`serverURL` 原值 `https://exia-waline.meitu.workers.dev`。系统级 DNS 直连公共服务器（1.1.1.1）实测：

```
exia-waline.meitu.workers.dev → 2a03:2880:f127:83:face:b00c:0:25de
exia-waline.vercel.app        → 2a03:2880:f107:83:face:b00c:0:25de
blog-err.pages.dev            → 172.66.47.117   （正常 CF）
```

`2a03:2880::/32` 是 Meta 的段，`face:b00c` 是招牌字节——`*.workers.dev` 与 `*.vercel.app` 在境内均被污染。浏览器拿不到真 IP，评论区对国内读者 100% 不可用，且不报错，一直转圈。站点自己架在 `pages.dev`（解析正常），所以修法是把评论流量并到同域。

**改动**：

| 文件 | 改动 |
|---|---|
| `functions/wl-api/[[path]].js` | 新增。Pages Function 反代：`/wl-api/<sub>` → `https://<upstream>/api/<sub>`，边缘出网回源 |
| `layouts/_partials/comments/provider/waline.html` | `serverURL` 以 `/` 开头时用 `absURL` 展开成绝对同域 URL（客户端归一化只认 `^(https?:)?//`） |
| `config/_default/params.toml` | `serverURL` → `/wl-api`，注释说明污染与反代链路 |
| `README.md` | 评论章节补「同域反代」小节与五条坑位 |

**验证**（`wrangler pages dev public` + 本地 mock 上游，不消耗线上配额）：

| 用例 | 结果 |
|---|---|
| `GET /wl-api/comment?type=count&url=%2Fx%2F` | 上游收到 `GET /api/comment`，query 原样 |
| `POST /wl-api/comment/42?method=PUT` + body + `Authorization` | 方法 / body / 头全保留，`method=PUT` 留在 query |
| 上游 302 → 同源 `/api/comment?y=2` | 改写为 `/wl-api/comment?y=2`（削 `/api`） |
| 上游 `Set-Cookie: ...; Domain=.workers.dev` | `Domain` 已剥离 |
| 上游断连 | `502 {"errno":502,...}`，不是 500 白屏 |
| `/waline/waline.js`、`/waline/waline.css`、`/about/` | 均 200，Functions 未吞静态资源 |
| Hugo 重建后注入值 | `serverURL:"https://blog-err.pages.dev/wl-api"`，45 页全中 |

**线上验收**（部署后，同一台被污染的本机）：

```
直连 https://exia-waline.meitu.workers.dev/comment?type=count&url=/about/  → HTTP 000（握手失败）
走   https://blog-err.pages.dev/wl-api/comment?type=count&url=/about/       → 200 {"errno":0,"data":[0]}
```

CDP 真浏览器（Chrome headless，接受 cookie 同意后）：`#waline` 挂载成功（innerHTML 13265 字符，编辑器存在），网络面板里只有一条 `/wl-api/comment?path=%2Fabout%2F&pageSize=10...` → 200，对 `workers.dev` **零请求**。

**坑位**：
- 客户端 `z=e=>E(R(e))?R(e):'https://'+R(e)` 不认相对路径，`/wl-api` 直接喂进去会变成 `https:///wl-api`。必须模板侧展开。
- 上游 `@waline/worker` 同时注册 `/api/*` 与 `/*`（v2 兼容），Location 回写带 `/api`，不削前缀会撞成 `/api/api/xxx`。
- 前缀不能用 `/waline`——那是 `static/waline/` 的客户端目录，Functions 优先级高于静态资源，会把 `waline.js` 一起吃掉。
- `_headers` 里没有 CSP（只有 nosniff / XFO / Referrer / Permissions-Policy），同域请求无需放行清单。

---

## 2026-12-13 — 全站代码块溢出清零 + perf-ledger 后续追踪

**提交**：`0a15cb8` · **类型**：内容修复 · **影响面**：16 篇旧文代码块折行，perf-ledger 补现值注记，sitemap 不变（101）

**起因**：全站 47 页渲染层扫描（CDP 量 `pre.scrollWidth - pre.clientWidth`），16 篇文章约 30 个代码块有横向溢出，最严重的 `url-to-pixel` 1045 px、`https-handshake` 804 px、`dns-debug` 390 px。此前只修过互链五篇的 9 处，其余旧文未扫。

| 项 | 修前 | 修后 |
|---|---:|---:|
| 全站扫描页数 | 47 | 47 |
| 有溢出的页面 | 16 | **0** |
| 溢出代码块 | ~30 | **0** |
| 审计 | `OK=61 WARN=0 INFO=1 FAIL=0` | 同 |

**修法**：按显示宽度折行（CJK 按双宽计，安全线约 68 列）。长 curl 参数拆成多次 `-w` 或用 `\` 续行；目录树的中文注释拆行；JS 逻辑条件、`<img>` 属性各占一行；伪代码保留语义，不删参数。`dns-debug`/`url-to-pixel` 里各有一处长行在同一篇的两个代码块出现，成对替换。

| 文件 | 改动 |
|---|---|
| `content/post/{cdn-origin,cf-pages-cache-pitfall,dns-debug,hello-world,https-handshake,hugo-image-pipeline,hugo-render-pipeline,hugo-stack-cf-pages,lighthouse-mobile,pitfalls-01,repro-consistent-hashing,repro-rate-limiter,self-host-migration,stack-theme-custom,url-to-pixel}/index.md` | 代码块折行，消除横向滚动条 |
| `content/post/perf-ledger/index.md` | 新增「后续追踪（2026-12-13）」注记：`产物 486 文件 / 11.21 MB / RSS 996 KB / 42 篇 / sitemap 101 / 构建 4.17 s`，与 12-10 快照逐项对照；历史表格与正文结论不动，附复跑命令 |

**坑位**：
- CDP 探针里 `naturalWidth=0` 在 `cf-pages-quota` / `self-host-migration` 两页出现，但 SVG 资源本地与线上均 200、文件完整、Chrome 直接打开 `document.readyState=complete`——是 headless 下 `loading=lazy` 的 IntersectionObserver 未触发，**探针假象不是失效图片**。
- `perf-ledger` 的 RSS 从 486 KB 涨到 996 KB 是新增 17 篇全文进 RSS 的单调增长，不是配置退化；按现值斜率撞单文件 25 MiB 上限约需 1,070 篇。

---

## 2026-12-13 — 三篇新文：Git Data API 绕代理 / Pages skip 粒度 / Hugo 资源边界

**提交**：`b104dfd` · **类型**：内容 · **影响面**：新增 3 篇 + 3 张配图，sitemap 97 → 101，RSS / 首页 / 归档

### 变更内容

| 文件 | 改动 |
|---|---|
| `content/post/git-data-api/index.md` | 《push 被代理掐断之后》——git CONNECT 502 时走 Git Data API 四步写回 |
| `content/post/pages-skip-rule/index.md` | 《HEAD 带 skip，整次 push 被吞》——六个提交的 check-runs 实测 |
| `content/post/hugo-assets-static/index.md` | 《放进 assets 的文件为什么没上线》——资源边界对照实验 + 残留坑 |
| `static/img/{git-data-api,pages-skip-rule,hugo-assets-static}.svg` | 3 张 860px 暗色配图 |

### 关键实测（当场跑出）

- 等价提交判据：`9bbbc82` 与 `9834e68`、`5d3c0de` 与 `dc3c959` 两两 tree 完全相同，author 邮箱（noreply vs gmail）和时间差 159s / 9s 导致 SHA 不同
- check-runs 六个提交：`52d2fa5`=0、`bf60ded`=1(build)、`59f14ab`=2(Pages+build)、`29bfc3f`/`8154c0f`=2、`c9a7d0b`=1(build)；确认 skip 是 push 级，同 push 内容提交被吞
- assets/static 对照：探针放 assets → public ABSENT，放 static → PRESENT；删源后 `--gc` 仍 PRESENT，`--cleanDestinationDir` 才 ABSENT
- 当前资源分布：assets 9 个文件 / static 227 个 / public 7 份 LICENSE
- 验证：审计 OK=61 WARN=0 INFO=1 FAIL=0；46 个站内链接 0 缺失；CDP 三页 pre 溢出 0、配图 naturalWidth=860、body 0

### 坑

- GitHub Checks 按 SHA 索引，同 push 的非 HEAD 提交 `total=0` 不代表没 push，只代表没检查挂在它上面
- `--gc` 的 gc 是资源处理缓存，不是目标目录清理；清残留必须 `--cleanDestinationDir`

---

## 2026-12-13 — 抓帧闭环 enablePush 疑点：CF 未发 0x02，不违规

**提交**：`8154c0f` · **类型**：内容修正 · **影响面**：改 2 篇 + 1 张配图，sitemap 条数不变（97），RSS / 首页摘要与 OG 更新

### 变更内容

| 文件 | 改动 |
|---|---|
| `content/post/reading-rfc9113-settings/index.md` | 补 Chrome NetLog 抓帧证据；结论从「存疑」翻转为「CF 省略 0x02 合法、不违规」；对照表加「原始帧」列，纠正 6 项里 3 项实为 Node 填充 |
| `content/post/http2-single-connection/index.md` | SETTINGS 段加注：解析值 ≠ 服务端配置，链到抓帧篇 |
| `static/img/reading-rfc9113-settings.svg` | 重画为「只有 3 项真是 CF 发的」 |

### 关键实测

- Chrome NetLog 会话归属 `blog-err.pages.dev:443`：服务端 SETTINGS 只有 id=3(256)、id=4(65,536)、id=5(16,777,215)，**无 id=2**；另有 4 个无关 h2 会话（并发 100、窗口 1,048,576），未混入
- 客户端发的 SETTINGS 含 `id:2 value:0`；结合 RFC 9113 §6.5.2「A server MAY choose to omit this setting」，判定 CF 合规，违规结论不成立
- Node 走代理 CONNECT + `ALPNProtocols:['h2']` 独立复核：`remoteSettings.enablePush=true` 确为规范初始值填充
- 填充项共 3 个：`headerTableSize=4096`、`enablePush=true`、`maxHeaderListSize=4294967295`（2^32-1 表示 unlimited）
- 验证：审计 OK=61 WARN=0 INFO=1 FAIL=0；CDP 两页代码块溢出 0、配图 `naturalWidth=860`、body 溢出 0

### 坑

- 新版 NetLog 的 `events[]` 只存数字 `type`，事件名表 `constants.logEventTypes` 是 name→id 方向；`RECV_SETTING`=270、`SEND_SETTINGS`=266
- 沙箱 DNS 直连不通，Chrome 需显式 `--proxy-server`；Node 走代理缺 ALPN 会握手成功但报 `ERR_HTTP2_ERROR(-505)`

---

## 2026-12-12 — 第五线「轻量款」五篇：月度小结 / 工具测评 / 读规范 / 出处 / 复盘

**提交**：`52d2fa5` · **类型**：内容 · **影响面**：新增 5 篇 + 5 张配图，补 4 份上游 LICENSE，sitemap 86 → 97，RSS / 首页 / 归档

### 变更内容

| 文件 | 改动 |
|---|---|
| `content/post/month-review-2026-12/index.md` | 《78 次提交里，真正改变站点的只有 6 次》——逐日提交分桶 + 分类账 |
| `content/post/tool-bench/index.md` | 《三个工具实测》——glslang 93ms / Sass 162ms / Hugo 824ms |
| `content/post/reading-rfc9113-settings/index.md` | 《读 RFC 9113》——6 项 SETTINGS 逐字对照，enablePush 疑点 |
| `content/post/credits-and-links/index.md` | 《友链与出处》——7 类依赖许可证盘点 |
| `content/post/four-days-review/index.md` | 《开站 4 天复盘》——仓库年龄 vs 文章时间线两套口径 |
| `static/img/{month-review-2026-12,tool-bench,reading-rfc9113-settings,credits-and-links,four-days-review}.svg` | 5 张 860px 暗色配图 |
| `static/{photoswipe,mermaid}/LICENSE`、`static/fonts/LICENSE-{Inter,JetBrainsMono}.txt` | 盘点发现缺许可证，当场从上游补齐 4 份（放 `assets/` 不进产物，移到 `static/` 才上线） |

### 关键实测（当场跑出）

- 78 次提交按天：12-08 37 / 12-09 9 / 12-10 23 / 12-11 7 / 12-12 2；开仓第一天占 47.4%
- 34 篇按分类：记录 6 / 拆解 16 / 复现 8 / 折腾 4；39 个唯一标签，20 个是单篇 tag
- 工具：glslang 16.7.0 二进制 5,184,512 B、30 次编译 2.790 s；Dart Sass 1.108.2、5 次 0.810 s；Hugo 0.171.2 全站 824 ms
- RFC 9113 §6.5.2 逐字核对：6 项里仅 HEADER_TABLE_SIZE 等于默认值；CF 的 `enablePush:true` 与规范「服务端 MUST NOT 显式设 1」表面冲突，缺原始帧证据不定性 **（2026-12-13 已抓帧闭环，见上条：CF 合规）**
- 出处盘点：9 个 LICENSE → 补 4 份后 13 个；waline.js 里的 `0.7.0` 实为 marked 弃用提示
- 站龄两套口径：git 第一条 12-08（4 天）vs 最早文章 date 11-24（18 天），差 14 天是回填的叙事时间

### 验证

构建 978 ms；审计 `OK=60 WARN=0 INFO=1 FAIL=0`（+2）；5 篇 77 个站内链接 0 缺失（URL 编码路径先 `unquote`）；CDP 实测 5 页 `pre` 横向溢出 0（修了 3 处长行）、配图 `naturalWidth=860` 全中、`body` 溢出 0；sitemap 97 条。

### 配额

内容提交触发 1 次 Pages 构建；本条若单独 push 带 `[CF-Pages-Skip]` 不额外吃配额。

---

## 2026-12-12 — 复现线升级首篇：傅里叶级数逼近方波

**提交**：`9834e68`（本地等价提交 `9bbbc82`，同 tree / 同父 / 同 message，Git Data API 推送） · **类型**：内容与 demo · **影响面**：新增 1 篇 + 1 张配图 + 1 个可交互 demo，labs 索引与 2 篇旧文补链，sitemap / RSS / 首页

### 变更内容

| 文件 | 改动 |
|---|---|
| `content/post/repro-fourier-series/index.md` | 新文《把方波拆成正弦波，吉布斯过冲量在哪里》——三层实测：峰高、峰位、收敛速率 |
| `static/demo/fourier-series.html` | 独立静态 demo，拖 N 看逐项叠加；峰位 / 峰高 / 谷位由浏览器实时扫曲线得出 |
| `static/img/fourier-series.svg` | 860px 暗色配图，波形对照 + 峰高/峰位双轴 |
| `content/page/labs/index.md` | 新增「数学可视化」分组与 demo 卡片，description 补傅里叶 |
| `content/post/repro-shader-raymarching/index.md` | 结尾补回链 → 傅里叶篇，lastmod → 00:05 |
| `content/post/url-to-pixel/index.md` | 导航补 labs 与傅里叶篇入口，lastmod → 00:05 |

### 关键实测（当场跑出，Node 与浏览器交叉验证）

- **吉布斯常数**：`G = (2/π)∫₀^π sin t/t dt = 1.178979744472`（200 万等分中点积分）；过冲 17.897974%（半幅）/ 8.948987%（全幅）。
- **峰高不降**：N=11 → 501，过冲 17.967% → 17.898%。峰位严格 `x/π=1/(2N)`，谷位 `1/N`，逐位吻合。
- **下冲不对称**：收敛到 9.72%，只说过冲的 0.54 倍。
- **两种收敛**：全周期 RMS 按 `1/√N`（`√N·RMS → 0.45`）；远离跳变点按 `1/N`（`N·误差 → 1/π = 0.31831`）。
- **单帧预算**：4096 点 × 200 帧，N=11 / 101 / 501 / 1001 = 0.82 / 7.49 / 37.16 / 75.08 ms，滑杆上限据此定在 201。
- **浏览器复核**：N=201 实测过冲 17.8982%、峰位 0.002488（理论 `1/402=0.002488`），与 Node 对到小数点后四位；body 零横向溢出。

### 验证

| 项 | 结果 |
|---|---|
| Hugo 构建 | 139 页，`Total in 2248 ms`（`--ignoreCache`） |
| 代码块审计 | `OK=58 WARN=0 INFO=1 FAIL=0`（原 55，新增 3 块） |
| 浏览器实测 | headless Chrome 量新文 8 个 `pre`：1 处溢出（`for` 长行 31px），拆出 `lo/hi` 局部变量后复验 0 溢出；body 全程 749/749 |
| 配图与 demo | 新文配图 `naturalWidth=860`；labs 页 9 张 demo 卡全部在列，`/demo/fourier-series` 卡片正确 |
| demo 自测 | 浏览器拖 N=11/21/101/201，过冲峰位 / 峰高 / 下冲与 Node 对到小数点后四位；JS 异常 0（仅 favicon 404） |
| 站内链接 | 3 篇改动文 30 个唯一链接 0 缺失 |
| sitemap | 86 条 `<loc>`（原 83） |

### 提交

远端 `9834e68`（本地等价提交 `9bbbc82`，同 tree `3886d9ed`、同父 `8d84b64`）。本次 git 直推被本地代理 CONNECT 隧道 502 阻断、`api.github.com` 隧道正常，改用 Git Data API 逐 blob 建树 + 建 commit + 更新 ref 完成推送，只触发 1 次 Pages 构建（check-runs: Cloudflare Pages `completed success`）。线上三处 200：文章页 / demo / labs；新文与 labs 页 md5 与本地产物逐字节相同。sitemap 86 条。

---

## 2026-12-11 — 两篇新文：Hugo 增量构建账本、HTTP/2 单连接

**提交**：`416a663` · **类型**：内容与互链 · **影响面**：新增 2 篇 + 2 张配图，6 篇旧文补链，sitemap / RSS / 首页

### 变更内容

| 文件 | 改动 |
|---|---|
| `content/post/hugo-incremental-build/index.md` | 新文《改一个字母，重写 211 个文件》——425 个产物 / 211 个被重写 / 10 个字节真变的三层账 |
| `content/post/http2-single-connection/index.md` | 新文《HTTP/2 在这条链路上省了什么》——13 个请求在 h2 / h1.1 / h1.0 下的连接数 1 / 4 / 13 |
| `static/img/{hugo-incremental-build,http2-single-connection}.svg` | 两张配图，860 宽暗色面板 |
| `content/post/url-to-pixel/index.md` | 导航补 2 条，正文 ⑤ 传输段补 HTTP/2 篇硬链 |
| `content/post/https-handshake/index.md` | 结尾补「握手付一次的前提是复用」→ HTTP/2 篇 |
| `content/post/cdn-origin/index.md` | 结论段补协议层排列 → HTTP/2 篇 |
| `content/post/cf-pages-quota/index.md` | 「构建耗时留 98% 余量」处补 → 增量构建篇，并首发 `lastmod` |
| `content/post/pages-build-deploy/index.md` | 导航补增量构建篇 |
| `content/post/hugo-render-pipeline/index.md` | 结尾补「这次构建到底重做了什么」→ 增量构建篇 |

### 关键实测（均为本轮当场跑出）

- **增量构建**：425 个产物文件，改一句正文后 211 个 mtime 变（152 个 `index.html` + RSS/JSON），字节真变只有 10 个（文章页 + 5 个 tag RSS + 分类 RSS + 全站 RSS + 搜索索引）。什么都不改重跑，照样 211 个重写。
- **冷热缓存**：热 801 / 785 / 802 ms，冷（每次 `rm -rf resources/_gen`）801 / 803 / 877 ms，差在噪声内；`--ignoreCache` 1321 ms 的增量来自 Dart Sass 冷启动（单次编译 194 ms，9,743 B → 9,296 B）。
- **分段耗时**：`collect files` 15.28 ms、`render html` 425.57 ms、`render json` 32.05 ms、`render rss` 64.06 ms，`render pages 156 content 105`。
- **连接复用**：同页面 13 个请求，线上 h2 = 1 条连接（id 404，复用 12 次）；本地 node h1.1 keep-alive = 4 条（2/2/5/4）；本地 python h1.0 = 13 条。
- **握手成本**：`dns` 6.1–11.1 ms、`tcp` 6.8–12.0 ms、`tls` 144.4–169.3 ms、`ttfb` 206.1–255.9 ms。
- **SETTINGS 帧**：`maxConcurrentStreams 256`、`initialWindowSize 65536`、`maxFrameSize 16777215`、`headerTableSize 4096`。本站主 CSS 60,856 B，离触发窗口调整差 4,680 B。
- **两处工具坑**：`curl -sI` 状态行永远 `HTTP/1.1`；系统 libcurl 不支持 `--http2`（报错原文进了正文）。

### 验证

| 项 | 结果 |
|---|---|
| 本地构建 | `hugo --gc --minify --ignoreCache` 成功，134 页，927 ms |
| 产物体积 | 40,897 B / 42,028 B，配图 3,887 B / 4,641 B |
| 横向溢出 | headless Chrome 逐页量，两篇 `pre` 0 处、`body` 0；配图 `naturalWidth=860` |
| 代码块审计 | `OK=55 WARN=0 INFO=1 FAIL=0`（基线 53 → 55，新增两块走真实校验） |
| 站内链接 | 8 篇合计 62 个唯一链接，缺失 0 |
| sitemap | 83 条（原 81） |
| 线上 | 两篇 HTTP 200，字节 40,897 / 42,028 与本地完全一致；sitemap 83 |

### 一处过程记录

新文初稿是 CRLF 写入（Write 工具在 Windows 的默认行为），与仓库的 LF 不一致。git 提示「CRLF will be replaced by LF the next time Git touches it」，但工作区里还是 CRLF。转 LF 后重建，产物体积**没变**（40,897 B，CR 字节 0）——顺手做了个反向验证：把同一篇转回 CRLF 再构建，产物仍是 40,897 B、0 个 CR 字节。Hugo 渲染 Markdown 时已经把换行归一，CRLF 不会漏进 HTML。

体积从 40,370 涨到 40,897，是代码块折行那次改动带来的（长行拆成多行，多了反斜杠续行和缩进），不是换行符。两个数字差 527 B，看着小，但足够把人误判成「CRLF 漏进产物」——这类数字必须做反向验证才能定性。

### 配额

`416a663` 是内容变更，正常吃 1 次 Cloudflare Pages 构建。本篇变更说明走 `[CF-Pages-Skip]`。

---

## 2026-12-11 — 渲染线五篇代码块折行，横向溢出清零

**提交**：`4b7592c` · **类型**：内容格式修正 · **影响面**：4 篇正文代码块，页面 HTML 字节

### 原因

复核 `8c23382` 的互链环时，用 headless Chrome 逐页量 `pre.scrollWidth - pre.clientWidth`，发现四篇旧文的代码块有横向滚动条：`repro-css-particles` 308px、`webgl-pipeline` 129px 与 51px、`browser-event-loop` 50/141/54/50px、`repro-shader-raymarching` 13px。成因是中文注释按两个字符宽占位，加上 648px 的内容区，原本「看起来不到 70 字符」的行实际已经超宽。与互链无关，是旧文既有问题。

### 改动

| 文件 | 折行位置 |
|---|---|
| `content/post/webgl-pipeline/index.md` | `createQuery()` 行尾注释提到上一行；`QUERY_RESULT` 三元式按 `?` 分段；`getActiveUniform(...).name` 拆两步；`console.error` 换成换行续写 |
| `content/post/repro-shader-raymarching/index.md` | `vec3 c = vec3(...)` 参数按逗号断开 |
| `content/post/repro-css-particles/index.md` | `box-shadow`、`animation` 各拆两行；`60%` / `100%` keyframe 的 `translate3d` 参数断开，缩进 33 → 14 空格 |
| `content/post/browser-event-loop/index.md` | `Promise.resolve().then` 回调换行；`// 错：永不交还主线程` 提到行首；`performance.now()` 差值提成 `const gap` |

四篇 `lastmod` 同步到 `2026-12-11T00:25:00+08:00`；`repro-sorting` 内容未动，`lastmod` 保持 `2026-12-10T22:28:00+08:00`。代码语义零改动，只有换行位置和两处等价变量提取。

### 验证

| 项 | 结果 |
|---|---|
| 构建 | `hugo --gc --minify --ignoreCache` exit 0，132 页，788–1401 ms（含冷缓存） |
| 横向溢出 | 9 个页面逐页量，`pre` 溢出 0 处（改前 9 处），`body` 溢出 0 |
| 代码块审计 | `OK=53 WARN=0 INFO=1 FAIL=0` |
| 站内链接 | 25 个唯一链接，缺失 0 |
| sitemap | 81 `<loc>` / 81 `<lastmod>`；四篇 `<lastmod>` 随 front matter 更新 |

### 配额

本次是正文变更，必须重新渲染才生效，`4b7592c` 正常吃 1 次 Cloudflare Pages 构建（500 次/月）。文档类提交仍走 `[CF-Pages-Skip]`。

---

## 2026-12-10 — 拆解延伸三篇：Pages 构建、缓存键、模板查找

**提交**：`522e84b` · **类型**：内容与互链 · **影响面**：新增 3 篇 + 3 张配图，枢纽文与 2 篇旧文补链，sitemap / RSS / 首页

### 变更内容

| 文件 | 改动 |
|---|---|
| `content/post/pages-build-deploy/index.md` | 新文《拆 Cloudflare Pages 的构建》，16 个提交的 check-run 时序实测 |
| `content/post/cache-key/index.md` | 新文《缓存键不是 URL》，查询串 / 编码变体 / 三层缓存实测 |
| `content/post/hugo-template-lookup/index.md` | 新文《拆 Hugo 的模板查找顺序》，三组最小站点受控实验 |
| `static/img/{pages-build-deploy,cache-key,hugo-template-lookup}.svg` | 三张配图，860 宽暗色面板 |
| `content/post/url-to-pixel/index.md` | 枢纽文「这条链路的其他文章」补 3 条，正文两处补链 |
| `content/post/hugo-render-pipeline/index.md` | 正文补模板查找篇回链 |
| `content/post/cdn-origin/index.md` | 正文补缓存键篇与 Pages 构建篇回链 |

### 关键实测（均为本轮当场跑出）

- **Pages 时序**：commit → CF check-run 间隔 16 个样本落在 21–30s，集中 24–27s；CF check-run 的 `started_at == completed_at`（API 量不到构建耗时）；本机 Hugo 冷构建 1456ms / 125 页 / 211 静态文件。
- **缓存键**：同一 CSS 裸 URL / `?x=1` / `?x=2` 三个键同为 60,856 B；identity / gzip / br = 60,856 / 10,991 / 11,659 B，ETag 由强变弱（`W/`）；**`cf-cache-status` 与 `Age` 几小时内从 `HIT 5134` 变成全路径不返回**。
- **模板查找**：站点根同名模板胜出；删掉后逐文件回退主题；`partialCached` 无 variant 时 probe 页拿到另一页标题 `SECOND-PAGE`，带 `.RelPermalink` 正常。`--templateMetrics`：`math.html` count=1、`mermaid.html` count=0、`helper/icon.html` count=1632。

### 互链

枢纽文 → 三篇新文；三篇新文彼此互链并各自回到枢纽文 / pipeline / curl 篇。每篇末尾有「这条线的其他文章」导航段。与上一轮渲染线五篇的环独立，共同构成拆解线的两张子网。

### 验证

| 项 | 结果 |
|---|---|
| 本地构建 | `hugo --gc --minify --ignoreCache` 成功，805 ms；三篇产物 45,915 / 43,555 / 44,558 B，配图各 3 KB 全部产出 |
| 代码块审计 | `OK=53 WARN=0 INFO=1 FAIL=0`（基线不变） |
| 横向溢出 | headless Chrome CDP 逐页量 `pre.scrollWidth/clientWidth`，三篇 0 处溢出；配图 `naturalWidth=860` |
| 站内链接 | 三篇引用的 `/p/...` 链接全部指向存在的文章目录，0 缺失 |

---

## 2026-12-10 — 渲染线新文 + 五篇正文互链成环

**提交**：`8c23382` · **类型**：内容与互链 · **影响面**：新增 1 篇，5 篇旧文正文变更，sitemap / RSS / 首页

### 变更内容

| 文件 | 改动 |
|---|---|
| `content/post/glsl-compile-chain/index.md` | 新文《拆 fragment shader 的编译链》，302 行 |
| `static/img/glsl-compile-chain.svg` | 配图，860×640，四层面板可见度递减 |
| 渲染/动画线 5 篇 | 正文各加 1–2 条互链，`lastmod` 同步到 22:28 |

### 互链结构

主题的「相关文章」按 tags 自动生成，不算硬链。这次在正文里补成闭环，每篇另加一条指向新文：

```
管线 → raymarching → CSS 粒子 → 排序 → 事件循环 → 管线
```

### 验证

- sitemap 76 条（原 75），新条目 lastmod `2026-12-10T22:20:00+08:00`；
- 新页产出 `figure.gallery-figure` + `data-pswp-width=860 data-pswp-height=640`；
- `/img/glsl-compile-chain.svg` 200，6,583 B，`image/svg+xml`；
- 五篇正文链在线上逐篇抓取确认（切掉「相关文章」段，只数正文）；
- 审计 `OK=53 WARN=0 INFO=1 FAIL=0`（原 45，新增 8 块走真实编译而非补桩）。

---

## 2026-12-10 — 配图结构与灯箱改在构建期成立

**提交**：`23e5b20` · **类型**：修复（静默故障）· **影响面**：17 篇带配图的文章页

### 问题

文章里的配图点了没有任何反应。灯箱脚本正常加载、控制台零报错——因为 PhotoSwipe 初始化成功，只是监听的元素集合是空的：`childSelector: 'figure a.image-link'` 匹配 0 个。

### 根因

三段断在同一点上，本站 17 张配图全是 `static/img/*.svg`：

1. `helper/image` 对 SVG 返回不了宽高（`reflect.IsImageResourceWithMeta` 为 false），`render-image.html` 里的 `$galleryImage` 恒为 false → `<img>` 既没有 `class="gallery-image"`，也没有 `width/height`；
2. `gallery.ts` 只遍历 `img.gallery-image`，一个都匹配不到 → 从不生成 `<figure>`；
3. 于是 `figure a.image-link` 匹配 0 个 —— PhotoSwipe 不报错，正常监听一个空集合。

上一轮把 `gallery.ts` 改成 `await import` 只解决了「白下载 0.9 KB」，没有解决「灯箱不能用」。

### 变更内容

| 文件 | 改动 |
|---|---|
| `layouts/_markup/render-image.html` | **新增**。构建期输出 `<figure class="gallery-figure"><a class="image-link" data-pswp-width data-pswp-height>`；SVG 宽高从 `viewBox` 读（`os.ReadFile` + `findRESubmatch`）；位图继续走 `helper/responsive-image` 保留 srcset；拿不到尺寸的退化成裸 `<img>`，不输出 `image-link` |
| `layouts/_partials/article/components/photoswipe.html` | 不再调用 `gallery.ts`；灯箱改为**首次点击才 `import`**；`childSelector` 放宽为 `a.image-link`；模块加载失败时退回原图 |
| `assets/scss/custom.scss` | 配图块样式：`figcaption`、`cursor: zoom-in`、收掉 goldmark 留下的空 `<p>` |
| `static/_headers` | 删 `/ts/gallery.js` 规则 —— 该文件已不再产出 |
| `content/post/perf-ledger/index.md` | 补一段「后来发现这一步治不了根」，附两笔实测字节 |

### 行为变化

| 项 | 改前 | 改后 |
|---|---|---|
| 配图 DOM | `<p><img src=... alt=...></p>`，无宽高 | `<figure><a data-pswp-*><img width height class=gallery-image></a></figure>` |
| 点击配图 | 无反应 | 打开灯箱 |
| `gallery.js` | 每页请求 0.9 KB、不执行 | 不再产出，0 请求 |
| PhotoSwipe 请求时机 | 页面一有图就拉（且不影响功能） | **首次点击**才拉，加载路径 0 请求 |
| 每页标记增量 | — | **+61 B**（gzip，17 篇平均） |

`<p>` 的处理：goldmark 会把图片包在 `<p>` 里，而 `<figure>` 是块级元素，浏览器解析时就地闭合那个 `<p>`，留下空壳。模板主动补一个 `</p>`，让空 `<p>` 在生产（minify）与开发模式下都成立，再由 `.article-content > p:empty { display: none }` 收掉。**不能**写成 `p:not(:has(*))`——纯文字段落同样没有元素子节点，会被误杀。

### 验证

本地 `hugo --gc --minify` exit 0（用 Dart Sass 1.108.2 全量重编，清掉 `resources/_gen` 的旧 SCSS 缓存）。全站扫描：17 个带图页全部产出 `figure.gallery-figure`，`article-content` 内无裸 `<img>` 残留。

headless Chrome + CDP 实测 `/p/url-to-pixel/`：

- 页面加载完成时 photoswipe 相关请求 **0 个**；
- 点击配图 → 3 个请求到齐（css 7,003 B / lightbox 14,338 B / core 54,270 B 未压缩），`.pswp--open` 出现，`.pswp__item img` 的 `src` 指向 `/img/url-to-pixel.svg`、`naturalWidth` 为 860；
- 关闭后再点能重新打开，且不再发请求（走 PhotoSwipe 自己的监听）；
- 空 `<p>` 计算样式 `display: none`；
- 无配图页（`/p/dns-debug/`）：0 个 `image-link`、0 个 photoswipe 请求。

### 补一刀：第一版懒加载是坏的

第一版在首次点击里调 `lightbox.loadAndOpen(index)`，弹层确实开了（`pswp--open` 为真、`pswp__item` 有 3 个），但里面 **0 个 slide、0 个 img** —— `loadAndOpen` 不走 `getClickedIndex`，拿不到条目。**判据只看「弹层开了」就会漏掉这一层**，线上第一次验证就是这么被骗过去的。现在改成 `init()` 之后重新派发一次 `link.click()`，让 PhotoSwipe 走它自己的点击路径算索引；我们的监听在这个时刻 `pending` 已置位，直接返回，不会递归。

`scripts/audit-codeblocks.mjs` 基线未变：`OK=45 WARN=0 INFO=1 FAIL=0`。

### 回滚

```bash
git revert 23e5b20
```

回滚后灯箱回到「加载了但点了没反应」的状态——不会报错，也不会打开任何东西。

### 注意

- 站立图片（`![](x.svg)` 独占一段）是唯一支持的写法。图片混在文字段落中间会被那个主动补的 `</p>` 截断段落。
- 尺寸拿不到的图片（站外 URL、没有 `viewBox` 的 SVG）不会进灯箱，仍按普通图片显示。
- 本次改动消耗一次 Cloudflare Pages 构建配额（git 集成，500 次/月）。

---

## 2026-12-10 — lastmod 解析链改为 front matter 优先

**提交**：`1e60def` · **类型**：修复（静默故障）· **影响面**：全站 68 个 URL

### 问题

线上 sitemap 68 条 `<lastmod>` 里 64 条是同一个时间 `2026-12-10T00:48:49+08:00`，即 Cloudflare Pages 构建时刻。所有文章页底部「最后更新」都显示这个时间，包括 2026-11-24 发布、之后从未改动的 `hello-world`。

每次部署这个值都会整体刷新，搜索引擎会认为全站内容天天全变，`lastmod` 作为抓取调度信号失效。

本地构建正常（11 个不同值），故障只在线上，不报错、不 5xx、XML 语法合法。

### 根因

Hugo 默认的 lastmod 解析链是 `[":git", "lastmod", "modified"]`，`:git` 排第一，压过 front matter 手写值。Cloudflare Pages 用 `git clone --depth=1` 浅克隆，仓库里只有一个提交对象，因此每篇文件的「最后一次提交」都等于那次构建提交。`enableGitInfo` 在这种环境里不报错、不降级，直接返回一个技术上合法、语义上错误的时间。

完整取证见 `LASTMOD-DIAGNOSIS.md`。

### 变更内容

| 文件 | 改动 |
|---|---|
| `config/_default/hugo.toml` | 新增 `[frontmatter] lastmod = ["lastmod", "date"]`，摘掉 `:git`；`enableGitInfo` 的注释重写，说明它不再参与 lastmod |
| `layouts/sitemap.xml` | 仅注释：lastmod 来源与解析链指向 |
| `config/_default/params.toml` | 仅注释：「最后更新」触发条件 |
| `README.md` | 修正「线上能拿到真实提交时间」这条已被证伪的结论，加「不要把 `:git` 放回链里」警告；修补一处断句 |

`enableGitInfo = true` 保留 —— 它仍控制 `.GitInfo`（提交哈希等）元数据，只是不再影响 `lastmod`。`layouts/sitemap.xml` 的模板逻辑零改动。

### 行为变化

| 输出 | 改前 | 改后 |
|---|---|---|
| sitemap `<lastmod>` | 64/68 条 = 构建时刻 | 68 条各取自身 `date`（26 个唯一值），0 条 = 构建时刻 |
| RSS `<lastBuildDate>` | 每次构建刷新 | 稳定为最新文章的 `date` |
| 文章页「最后更新」 | 全站显示同一个假时间 | 仅当 front matter 手写 `lastmod` 时显示 |
| `og:article:modified_time` | 构建时刻 | 等于 `date` 或手写 `lastmod` |
| 页脚「最近更新」 | 构建时刻 | 全站最大 lastmod = 最新文章发布时间 |

### 验证

本地 `hugo --gc --minify` exit 0；sitemap 68 url / 68 lastmod / 26 唯一值，无构建时刻残留。

探针页（`date: 12-01`、`lastmod: 12-10T00:45`）验证四条出口全部认手写值：sitemap `<lastmod>`、footer「最后更新」、`og:article:modified_time`、RSS `<lastBuildDate>`。验完删页重建。

线上（推送后约 30–60 秒生效）：与本地 `public/sitemap.xml` 逐条比对，`loc` 68=68 一致、`lastmod` 68=68 一致；`hello-world` 页面 `article:modified_time` 回到 `2026-11-24T10:00:00+08:00`，「最后更新」出现 0 次；RSS 24 条 `pubDate` 全合 RFC 822，68 条 `lastmod` 全合 W3C Datetime。

### 使用上的变化

要给某篇文章标「改过」，在它的 front matter 加一行：

```yaml
lastmod: 2026-12-11T10:00:00+08:00
```

页面「最后更新」、`og:article:modified_time`、sitemap `<lastmod>`、RSS `<lastBuildDate>` 四条链路自动跟进，无需其他操作。

没写 `lastmod` 的文章，`Lastmod == Date`，不渲染「最后更新」行 —— 这是主题的既定行为（`ne .Lastmod .Date`），不是回归。

### 回滚

```bash
git revert 1e60def
```

回滚后 `lastmod` 重新依赖 git 提交时间，在 Cloudflare Pages 的浅克隆环境下会**立刻恢复成全站同一个构建时刻**。除回滚外没有中间态：要么信 front matter，要么信 `:git`。

### 注意

- 本次改动不影响排序。`params.toml` 的 `SortBy = "default"`，首页与分类页按 `date` 排，主题的 `ByLastmod` 分支不触发。
- 24 篇文章目前均未手写 `lastmod`，全站「最后更新」行整体不渲染。属预期结果。
- 本次改动消耗一次 Cloudflare Pages 构建配额（git 集成，500 次/月）。改配置类提交不能本地验证线上行为时，值得攒批再推 —— 但 `lastmod` 这种依赖构建环境的字段没法本地等效验证，只能推上去看。
