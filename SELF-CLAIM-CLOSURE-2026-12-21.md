# 文章里承认过的问题 → 站上当前状态对照表

**日期**：2026-12-21
**目的**：48 篇的核心资产是"实测立信"。站上不能还留着自己写过、却没修的坑。这张表把六类自承问题逐条钉死，标明已修 / 待修 / 误报，附证据。
**结论**：六类里 **3 类已修、1 类本轮修、1 类需决策、1 类误报**；另附本轮新发现的性能账。

---

## 1. 12/19《开关全打开不等于功能上线》— 10 条 403 vendor 映射

**文章断言**：10 条 vendor 映射仍指向实测 403 的 CDN；material_theme 一直在拉 403 源；Live2D 的 src 被拼成站点根；SW 预缓存里两个指纹化后不存在的 CSS。

| 子项 | 站上当前状态 | 判定 | 证据 |
|---|---|---|---|
| 10 条依赖本地化 | 全部 `local\|`，落在 `static/vendor/`、`static/live2d/` | ✅ 已修 | `data/vendor.yml` 27 条 `local\|`；mermaid/pjax/qrcode/snapdom/algolia/instantsearch/katex/live2d/material-theme 全部存在 |
| material_theme 加载源 | 从 403 源改为本地，SRI 已算 | ✅ 已修 | `local\|vendor/material-theme.umd.js`，sha384 一致 |
| Live2D 空 src | 模板读 `src` 键，vendor 补 `src` | ✅ 已修 | 产物 `src=/live2d/js/live2d-autoload.js` |
| SW 预缓存 2 个假 CSS | 预缓存改为 3 个确实存在的资源 | ✅ 已修 | `public/sw.js` 预缓存 3 项，逐个存在 |
| 生成页外链残留 | 0 | ✅ 已修 | `public/index.html` 无 `npm.webcache.cn` / `fastly.jsdelivr.net` 引用 |

> 注：`vendor.yml` 里还有 16 条 `webcache|`（valine / twikoo / gitalk / mathjax / fontawesome 等），但都是**未启用功能**的依赖，线上首页、文章页实测 0 请求。文章里"10 条"指的是当时新开的 8 项带来的那 10 条，已全部处理。

---

## 2. 12/18《按三条指纹全站复扫》— 18 处旧 canonical

**文章断言**：9 个 demo 页 18 处 canonical/og:url 硬编码旧域名 `blog-err.pages.dev`，源头是 `scripts/gen-demo-meta.py` 的 `BASE` 常量。

| 渠道 | 站上当前状态 | 判定 | 证据 |
|---|---|---|---|
| demo 页 canonical | 0 处旧域名 | ✅ 已修 | `static/demo/*.html` 搜 `blog-err.pages.dev` = 0 |
| 生成器 BASE | 已改成 `https://exia.pvf.cc` | ✅ 已修 | `scripts/gen-demo-meta.py:18` |
| sitemap | 260 条 loc 全是 `exia.pvf.cc` | ✅ 已修 | 三个 sitemap 域名统计只有 `exia.pvf.cc` 260 |
| RSS | 10 处旧域名 | ⚠️ **误报，不改** | 全部来自文章正文里的 `comment-cors-cross-origin` 代码块（`serverURL: 'https://blog-err.pages.dev/wl-v2'`），是故障复盘证据。文章自己定的原则：**内容里的旧域名是证据，不能动** |
| 友链 | 0 处旧域名 | ✅ 干净 | `content/page/links/` 无命中 |
| Waline 评论数据 | 0 处旧域名 | ✅ 干净 | 评论走同源 `/wl-v2`，无硬编码 |
| 旧域名 301 | `blog-err.pages.dev` 返回 200，不是 301 | ⛔ **待修（外部）** | 该域名是另一个 Cloudflare Pages 项目，不在本仓库控制范围。需在 CF 侧配重定向或关停旧项目；本仓库能做的已做完 |

---

## 3. i18n 兜底 — "本文章没有找到对应的语言版本"露给访客

**问题**：语言切换下拉点 English 时，若当前页无译文，弹 tooltip 说"没找到对应语言版本"——暗示站点承诺了文章双语却没兑现。48 篇全补译文不现实。

**老板给的选项**：① 明确只做 UI 双语，把 English 切换收成"界面语言"；② 挑 5 篇补译文。

**采用选项 ①，本轮已修**：

| 位置 | 改动 | 判定 |
|---|---|---|
| 主题 i18n（zh-CN / en）`multi_language.not_found` | 改为"本站仅界面提供中英切换，文章正文为中文原文" / "Interface switches between Chinese and English; article text is in Chinese." | ✅ 已修 |
| 51 篇 `index.en.md` 配对页提示 | "This article is not yet translated" → "This site offers a bilingual interface; article text is in Chinese (original)." | ✅ 已修 |
| 产物残留 | 搜旧文案 = 0 | ✅ 已修 |

> 站点层 `i18n/zh.toml` 与主题 `i18n/zh-CN.yml` 是不同字典、不合并，所以覆盖必须改主题文件。这一点踩过一次：先改站点层没生效，重建后产物仍是旧文案。

---

## 4. 统计口径 — 17 / 4 与 87.9k | 03:18 混着放

**问题**：快照里的 87.9k | 03:18 和实时抓到的 17 / 4 是两套完全不同的东西，页脚排在一起容易被误读。

| 数字 | 实际含义 | 来源 |
|---|---|---|
| 17 / 4 | **PV / UV**（访问量 / 访客量） | 不蒜子 JSONP，实时 |
| 93.3k（旧快照 87.9k） | **全站字数**（WordCount） | Hugo 构建时累加所有文章 `.WordCount` |
| 03:31（旧快照 03:18） | **累计阅读时长**（ReadingTime，时:分） | Hugo 构建时累加所有文章 `.ReadingTime` |

**本轮已修**：给字数/阅读时长加显式 label（`全站字数` / `累计阅读`，英文 `Words` / `Reading`），与 PV/UV 的 `总访问量` / `总访客量` 分开表述。样式弱化，不抢主数字。

---

## 5. 性能账 — 旧站 99 分，新主题重跑剩多少

**问题**：《Lighthouse 99 分是怎么来的》《性能账本》是旧站 Stack 主题的数据。Reimu 带播放器、Live2D、PWA、Waline，不是一个量级。

**本轮实测**（Lighthouse 12 移动端预设，2026-12-21）：

| 页面 | 旧站 | 新主题 | FCP | LCP | TBT | CLS | 传输量 |
|---|---|---|---|---|---|---|---|
| 首页 | 99 | **75** | 1.1s | 4.3s | 310ms | 0 | **12,644 KiB** |
| 文章页 | 100 | **63** | 2.4s | 4.7s | 530ms | 0 | **11,048 KiB** |

**根因**：首页最大单个请求是 `api.injahow.cn/meting` 返回的一首 MP3 —— **10,685,170 字节（10.2 MB）**。这一首歌就占了首页总传输量的 84%。文章页同样一首 9.3 MB。

> 这是"加回播放器"之后的新账。老板上一轮让加回播放器，功能恢复了，但性能账要如实记：99 分是在没有播放器的旧站跑出来的。取舍权在老板——要么接受 75/63 分换歌单，要么换成本地/轻量音源。

**待办**：《换主题之后：99 分还剩多少》这篇由题意老板点过，但本轮按"别再加文章数量"的指示**没有写**。数据已备好，随时可写。

---

## 6. PWA 更新提示 — 每次部署都刷新

**问题**：日更站每次部署都弹"是否更新"会让读者疲劳。

**现状**：弹窗逻辑在 `fa1a0c3` 已删（线上 `service_worker.js` 里 `classList.add("show")` = 0），改成静默接管。但 `VERSION = time.Now.Unix` 每次部署都变 → 每次部署仍会**静默 reload 一次**，读者正在看文章时被打断。

**本轮已修**：在 `service_worker.ts` 的 `controllerchange` 处理里加两层节流：

1. 后台标签页（`document.hidden`）不刷新；
2. 同一浏览器 30 分钟内只自动刷新一次，其余部署静默接管。

跳过的刷新不影响正确性——HTML 走 network-first，下次导航自然拿到新版本。用 `localStorage` 的 `reimu-sw-auto-reload-at` 记时间戳，隐私模式写不进去时放行刷新，避免永久卡住。

**连带修的缓存坑**：注册脚本原本输出在 `/js/service_worker.js`，而 `/js/*` 被 Cloudflare 改写成 `max-age=14400`（4h），节流上线后访客仍跑旧脚本 4 小时。改为输出到站根 `sw-register.js`，并在 `_headers` 给它和 `/sw.js` 同款 `no-store`（浏览器 + 边缘都不缓存）。实测旧路径无参数请求返回 970B 旧脚本、带 `?v=2` 才是 1212B 新脚本——确认了旧缓存确实在生效。

---

## 附：本轮修复汇总

| 文件 | 改动 |
|---|---|
| `themes/hugo-theme-reimu/i18n/zh-CN.yml` / `en.yml` | 语言切换兜底文案改为"仅界面双语" |
| `content/post/*/index.en.md` ×51 | 未翻译提示改为"界面双语、正文中文" |
| `themes/hugo-theme-reimu/layouts/partials/footer.html` | 字数/阅读加 `footer-metric-label` |
| `i18n/zh.toml` / `en.toml` | 加 `[footer.metrics]` 中英标签 |
| `assets/css/site.css` | `.footer-metric-label` 弱化样式 |
| `themes/hugo-theme-reimu/assets/js/service_worker.ts` | SW 自动刷新 30 分钟节流 |
| `themes/hugo-theme-reimu/layouts/partials/afterFooter.html` | 注册脚本输出改到站根 `sw-register.js` |
| `static/_headers` | `/sw-register.js` 加 no-store |

**构建**：Hugo RC=0，页面 201/200；产物旧文案残留 0，label 与节流均生效。未写新文章，未手动发版。
