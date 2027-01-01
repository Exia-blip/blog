---
title: "从 0/45 到 45/45：旧缓存、焦点环、暗色插图与文末节奏的收尾"
description: "十一项提交收掉四类没有报错却一直在的隐形债：P2 旧缓存对象清理查明两条 CF Pages 架构真相（自动 _routes.json 排除静态资源、边缘 HIT 不经过 Functions），用项目层 _routes.json + 中间件头改写 + sha384 内容指纹 ?v= 让旧 30 天头对象无人引用、自然过期；方向 5+10 把键盘焦点环从 0/45 补到 45/45、暗色 AA 不达标文本从 169–248 个降到 0、reduce-motion 有效动画降到 0；方向 7/8/9 把首页 6/6 被硬截的标题收敛成两行、暗色 50 张 SVG 信息图恢复原色、文末 12px 间距改成 32/36/36px。验证 audit-a11y 29/29、audit-vendor-cache 94/94、audit-directions 13/13，断链 0、SRI 22/22。文末附 exia.pvf.cc 悬案：freedns WHOIS 仍 active 却未发布到权威 DNS。"
date: 2027-01-02T01:40:00+08:00
cover: "/images/00241.0a3fa808.webp"
categories:
    - 拆解
tags:
    - Hugo
    - Cloudflare
    - 缓存
    - 美化
    - 收尾
image: ""
keywords:
    - 键盘焦点环
    - WCAG AA
    - prefers-reduced-motion
    - _routes.json
    - 内容指纹
    - CF Pages 缓存
pitfalls:
    - "Cloudflare Pages 的静态资源默认不经过 Functions：只要仓库里有 `functions/`，Pages 会自动生成 `_routes.json` 把已存在的静态文件排除在函数之外，中间件对 `/vendor/*` 根本不执行；而 zone 缓存 `cf-cache-status: HIT` 的响应更是在 Functions 之前就被边缘短路。判定顺序：先 `curl -sI https://exia.loc.cc/vendor/aos.css | grep -i -E 'cf-cache-status|cache-control'` 看是 HIT 还是 MISS，再 `curl -sI 'https://exia.loc.cc/vendor/aos.css?mwprobe=1' | grep -i x-mw-ver` 看中间件是否接住（有版本号才算执行）。要让中间件接管需项目层 `static/_routes.json`（include `/*`，exclude 重资产目录，函数路由不能 exclude），且只对新鲜回源有效；已缓存的旧对象只能等 TTL 过期、面板 Purge，或换 URL 指纹让旧键无人引用。"
    - "Hugo 模板里 `replace` / `substr` 走管道时的参数顺序和函数签名不一致：`$s | replace OLD NEW` 会得到错位结果，初版把指纹拼成了 `?v=/=/`。写 `strings.Replace $s OLD NEW` 与 `substr $h 0 12` 显式传参才稳。另外 `{{ return ... }}` 的覆盖模板不会输出模板里的 HTML 注释，排查时别指望注释出现在产物里，直接看返回值。"
    - "对比度审计要等过渡结束再量：主题切换时 `body` 有 1 秒背景过渡，切完立刻 `getComputedStyle` 会把大量文本量成中间色，得出 169–248 个假不达标；等约 1.15 秒（或双 rAF + 1300ms）再量。`getComputedStyle().color` 在新版 Chrome 会返回 `color(srgb r g b / a)`，解析要兼容斜杠与 alpha。Waline 的 `--waline-*` 变量由运行时往 head 追加的同权重 `<style>` 注入，静态声明必须 `!important` 才压得住，且 Hugo minifier 输出是 `#1d7a45 !important` 带空格，轮询字符串匹配别漏空格。"
    - "`prefers-reduced-motion` 全局降级会被主题里带 `!important` 的规则压过：暗色 `.lazyloaded` 的 `blur-darken !important` 与 `brightness(70%)` 必须用同级（或更高）选择器覆盖，否则 `animation: none` 写了也不生效。降级里保留 `transition-duration: 0.01ms` 而不是直接 `transition: none`，分享弹层等依赖 `transitionend` 的逻辑才不会卡住；验证时用 CDP `Emulation.setEmulatedMedia` 切 `prefers-reduced-motion: reduce` 后逐元素数出仍有效的 `animation-name` / `transition-duration`。"
---

![从 0/45 到 45/45：旧缓存、焦点环、暗色插图与文末节奏的收尾](/img/hidden-debt-sweep.svg)

上一篇把「好看、省流量、收尾连成网」串成一条链，这一篇处理的是另一类东西：**没有 404、没有报错、审计脚本也全绿，却一直存在的不对劲。** 十二月的最后一批提交加上两条 P2 尾巴，可以归成四笔隐形债——旧缓存、键盘焦点、暗色插图、文末节奏。写完正文再附一个至今未闭环的 DNS 悬案。

## 1. 四类隐形债一览

| 债 | 基线症状 | 处理 | 验证 |
| --- | --- | --- | --- |
| 旧缓存 | 16 个 `/vendor/*` 对象里，12-21 缓存的部分仍带 30 天头 | `_routes.json` + 中间件改写 + `?v=` 指纹自愈 | `audit-vendor-cache` 94/94 |
| 键盘焦点 | Tab 走过 45 个焦点位，0 个可见焦点环 | 裸 `:focus-visible` + 2px 环 + 关过渡 | 45/45 × 6 组合 |
| 对比度 | 暗色 `--grey-9` 仅 4.02:1，169–248 个文本不达标 | 灰阶分档提亮、浅粉底翻深色、Waline 变量 `!important` | 不达标 0，`--grey-9` 5.91:1 |
| 动效 | `prefers-reduced-motion` 下仍有 30+ 条动画/过渡 | 全局 `animation: none` + `0.01ms` 过渡 | 有效动画 0 |
| 首页卡片 | 6/6 标题被单行 `nowrap` 硬截 | 两行 clamp 23px/1.38/700，卡高 252px | 硬截 0/6 |
| 暗色插图 | 50 张深底 SVG 信息图被 `brightness(70%)` 压暗 | 暗色 `filter: none !important`，统一 10px 圆角 | 行号 5.3:1 |
| 文末节奏 | 相关文章与评论区只隔 12px | 32 / 36 / 36px 递进 + 1px 分隔 | `audit-directions` 13/13 |

这类问题的共同点：**页面 200、内容正确、肉眼扫一眼也说得过去**，只有拿脚本去量才现形。

## 2. 清不掉的缓存：两条 CF Pages 架构真相

12-21 前后，`/vendor/*` 有一批对象按旧规则（30 天）缓存在边缘。后来 `_headers` 改成了 `no-store`，新请求是新的，但**已经进了边缘缓存的对象不会因为源站换了规则而改头**。先逐个核对 16 个对象：内容 sha256 与仓库 `static/vendor/` 逐一相同——问题不在内容，只剩响应头。

第一版修复是在 `functions/_middleware.js` 里对 `/vendor/*` 改写 `Cache-Control: no-store`。上线后一测，完全没生效。由此挖出两条架构事实：

1. **Pages 有 `functions/` 时会自动生成 `_routes.json`，把已存在的静态资源排除在 Functions 之外。** 中间件对静态文件根本不执行。修法是加一份项目层 `static/_routes.json`：`include "/*"`，排除 `/css/ /js/ /og/ /fonts/ /katex/ /waline/ /favicon/ /img/ /images/ /avatar/ /photoswipe/ /live2d/` 这些重资产目录（`/music/*`、`/wl-*` 这类函数路由不能排除）。
2. **自定义域名 zone 缓存 `cf-cache-status: HIT` 的响应不经过 Functions。** 它在 Functions 之前就被边缘短路了；中间件只能改写新鲜回源（MISS / BYPASS）。**已经在边缘上的旧对象，代码层无解**——只能等 TTL 过期，或者去 CF 面板 Purge。

所以中间件最终形态只负责「以后不会再有旧头」：`/vendor/*` 每次新鲜回源都回 `Cache-Control: no-store` 与 `CDN-Cache-Control: no-store`（已经 no-store 的零开销直通）；另留一个 `?mwprobe=1` 按需输出 `X-MW-Ver`，用来确认部署的中间件版本，正常响应零开销。

## 3. 自愈：旧对象清不掉，就让没人再请求旧 URL

边缘旧对象动不了，但引用可以换。新增项目层 `layouts/partials/helpers/vendorCdn.html`，给本域 `/vendor/*` 与 `/live2d/js/*` 的引用统一追加 `?v=<sha384 integrity 前 12 位 base64url>`：

- `vendor/aos.css` → `vendor/aos.css?v=GMRP93c6Hkz9`
- `live2d/js/live2d-autoload.js` → `live2d-autoload.js?v=PDCKwm45I3b9`
- `vendor/bsz.pure.mini.js` 不再硬编码 `?v=4`，走同一套机制 → `?v=LrnKUgnFv30i`

换新缓存键 → 首次请求新鲜回源 → 拿到 `no-store` → 旧 HIT 对象从此无人引用，按计划约 **2027-01-20** 自然过期。以后升级 vendor 只要同步 `data/vendor.yml` 的 integrity，URL 自动换，不必手工升版；`local|live2d/` 这种用于 JS 路径拼接的 base 不受影响。顺带给被 `_routes.json` 排除的 `/live2d/js/*` 补上 `static/_headers` 的 `no-store`（原来落 CF 默认 14400 档）。

这一步踩到的坑很 Hugo：管道写 `replace` 会与 `strings.Replace STRING OLD NEW` 的参数顺序错位，初版拼出了 `?v=/=/`；必须显式写 `strings.Replace $s OLD NEW`，`substr` 同理不能管道（`substr $h 0 12`）。

## 4. 键盘、对比度与动效降级

### 4.1 焦点环：0/45 → 45/45

基线是在真浏览器里按 Tab 走一遍：45 个焦点位，**可见焦点环 0 个**。修法全在项目层 `assets/css/site.css` 末尾，不碰主题源码：

- 裸 `:focus-visible`（不加作用域）才覆盖得到 Chrome 自带焦点位的滚动容器（`ol[tabindex]`、`.table-wrapper`）与搜索输入框；
- `2px solid var(--a11y-focus-ring)` + `outline-offset: 2px`，浅色 `#be0d1b`、暗色另给一档；
- `transition: none !important`：主题的 `transition: 0.3s all` 会让焦点环延迟显形，键盘用户看到的是「按了没反应」。

### 4.2 对比度：169–248 → 0

- `--grey-9` 明暗分档提到 AA：浅 `#646464`、暗 `#a8a8a8`（实测量得 5.91:1）；
- 浅底红字与动态主色按 `color-mix(in srgb, var(--red-0, #be0d1b) 85%, #000)` 压暗一档；
- 暗色主题里所有「浅粉底 + 白字」翻成深色字 `#1c1c1c !important`：语言下拉当前项、侧栏当前菜单、评论选择器、看板娘橙标（实际 id 是 `#live2d-toggle`，不是 `#waifu-toggle`）；
- aplayer 的固定灰字改为跟随 `--grey-7`；
- **Waline 运行时会在 `<head>` 追加 `<style id="waline-darkmode">:root{...}`**，同权重后序把静态变量压掉，所以 Waline 的 `--waline-theme-color`、`--waline-active-color`、`--waline-light-grey`、`--waline-dark-grey`、`--waline-info-color`、`--waline-color` 全部加 `!important`（浅色主色降到 `#1d7a45`）。

量对比度本身也有两个小坑：切主题后 `body` 有 1 秒背景过渡，不等约 1.15 秒会量到一堆假低值；`getComputedStyle` 返回 `color(srgb r g b / a)` 时，解析要兼容斜杠与 alpha。另有一类「误报」可接受：banner 上的白字叠在 `<img>` 上，纯色背景算法会误判 1–2 条。

### 4.3 动效降级：30+ → 0

`@media (prefers-reduced-motion: reduce)` 全局收口：`animation: none !important`、`transition-duration: 0.01ms !important`（保留 `transitionend` 事件，分享弹层不受影响）、`scroll-behavior: auto !important`；AOS 的 `[data-aos]` 强制可见；还要**同级覆盖**主题的 `html[data-theme="dark"] img.lazyloaded { filter: blur-darken !important }`，否则暗色图片的模糊动画仍会生效。

## 5. 视觉收尾：卡片、插图与文末的 12px

三个方向都在项目层 CSS，各只动自己那一块：

| 方向 | 改动 |
| --- | --- |
| 方向 9 · 首页卡片 | `.post-title` 由单行 `nowrap` 改为两行 `line-clamp`（23px / 1.38 / 700），摘要 14px / 1.72 / `--grey-9`，元信息 12.5px；桌面卡高 232 → 252px 并补 `--shadow-card`；`.post-info` 改 flex 列排；移动端 400px 不溢出 |
| 方向 8 · 暗色插图与代码块 | 暗色 `.article-entry img { animation: none !important; filter: none !important }` 压过主题 `brightness(70%)` 与 `blur-darken`，50 张深色底 SVG 信息图恢复原色；插图与 `div.highlight` 统一圆角 10px / 1px `--color-border` / `--shadow-card`；代码行号从写死的 `#666` 改为 `--highlight-comment`（暗色 `#8b949e`，约 5.3:1） |
| 方向 7 · 文末节奏 | `.article-footer` mb 0 → `#article-nav` mt 32 → `.related-posts` mt 36 → `#comments` mt 36 / pt 24，评论区顶部加 1px 分隔；相关卡标题两行等高；补记 blockquote 与代码块相邻时留 2em 并弱化底色 |

`audit-directions.mjs` 在本地与线上均 13/13（明暗 × 桌面/移动断点）。方向 9 上线后首页 6/6 标题被硬截 → 0/6，截图上卡片的视觉重心从「标题被削掉一半」变成完整的四级字阶。

## 6. 悬案：exia.pvf.cc 的 NXDOMAIN

顺手把旧主域彻底查了一次。**结论是问题不在 Cloudflare，在 freedns.my 注册局侧：**

- freedns.my WHOIS：`exia.pvf.cc` 仍 `active`，Registry Domain ID 16947，最后更新 2026-12-09 00:47，记录集里挂着一条 `A 8.*.*.8`（公开接口打码）；
- 权威 NS `ns1/ns2.freedns.my` 对 A / AAAA / CNAME 全部回 **NXDOMAIN**；同后缀下 `000.pvf.cc`、`10086.pvf.cc` 解析正常；公开「已生效域名」列表里搜不到 exia——**记录没发布到权威 DNS**；
- CF Pages 项目 `blog` 的 `exia.pvf.cc` 自定义域仍 `active`，证书也是 active，CF 侧无需重绑。

freedns.my 现在是账号制（邮箱注册，也支持 GitHub / NodeLoc / Cloudflare 登录），控制台改记录提交后应立即发布、无人工审核。所以恢复只是一次面板操作：把旧 `A 8.x.x.8` 删掉，改 **CNAME → `blog-err.pages.dev`**；若控制台里看不到或提交后仍 NXDOMAIN，就带 Registry Domain ID 16947 找站内客服。恢复后按 `_middleware.js` 的规则会 301 → `exia.loc.cc`（保留 path/query），主域不变，不必动 `hugo.toml` 的 `baseURL`。

## 7. 验证基线

| 检查面 | 结果 |
| --- | --- |
| `audit-a11y.mjs`（线上） | 29/29：焦点环 45/45 × 6 组合、暗色 AA 不达标 0、reduce-motion 有效动画 0、`--grey-9` 5.91:1、0 JS/资源错误 |
| `audit-vendor-cache.mjs`（线上） | 94/94：引用内容 sha256 + no-store、15 个引用指纹全对、live2d-autoload no-store；旧裸路径 0 页面引用 |
| `audit-directions.mjs`（本地 / 线上） | 均 13/13 |
| 回归 | `audit-js-fingerprint` 10/10、`audit-favicon` 14/14、`audit-og-thumb` 19/19、`audit-optional-related` 21/21、`audit-new-post` 13/13、`audit-inbound-links` 8/8 |
| 站内与资源 | 568 页 / 57,010 条引用 / 断链 0；SRI 22/22；CI 各提交 success |

本篇的站内跳转：

- 上一篇：[从阅读进度条到 58 张 OG 图：好看、省流量和收尾连成一条链](/p/og-per-post/)
- 同线索：[从 NXDOMAIN 到 280 页全绿：主域掉线、旧缓存错位与一次全站体检](/p/domain-cache-recovery/) · [把 8 个坑写成手册：排障知识怎么从一次性复盘变成可复用资产](/p/pitfalls-playbook/) · [全绿之后还差三处：284 页体检、502 重试耗尽与多域 canonical](/p/green-but-not-done/)
- 相关：[性能账本](/p/perf-ledger/) · [favicon 模糊的根因](/p/favicon-blur-root-cause/)
- 友链：[友情链接](/links/)

## 8. 一句话

旧缓存清不掉是因为它停在 Functions 之前，焦点环按不出是因为它藏在 `transition: 0.3s` 后面，暗色插图发灰是因为主题的 `filter` 带着 `!important`——**这三类债都没有报错，只能靠「按一遍 Tab、量一次对比度、查一条响应头」把它们逼出来。** 收尾不是再加功能，而是把这些一直存在、却从不吱声的地方对齐到同一个标准。
