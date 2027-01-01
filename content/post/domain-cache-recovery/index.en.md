---
title: "从 NXDOMAIN 到 280 页全绿：主域掉线、旧缓存错位与一次全站体检"
description: "首页看不到新文章、点文章没反应、刷新也没用，甚至「全站只有 /p/friend-link-and-navigation/ 能打开」。连查三层才定位到真根因：主域 exia.pvf.cc 在 freedns 上已 NXDOMAIN，中间件还把旧域 301 到这个死域，边缘只剩那一篇的旧缓存副本；叠加 /js/main.js 被 CF 边缘缓存成 max-age=14400、SW 的 fetch(request) 又撞浏览器 HTTP 缓存，旧 Pjax 配新 HTML 把点击吞掉。切域到 exia.loc.cc、SW 加 ?swv=VERSION 探针后，280 页全站体检 0 异常。"
date: 2026-12-27T00:30:00+08:00
cover: "/images/00057.63eaa41f.webp"
categories:
    - 拆解
tags:
    - Cloudflare
    - 缓存
    - 排查
    - 维护
    - 收尾
    - HTTP
image: ""
keywords:
    - NXDOMAIN
    - Service Worker 版本探针
    - CF Browser Cache TTL
    - 全站体检
    - 旧缓存副本
pitfalls:
    - "权威 DNS 判定必须看 Status 码而不是单次 curl。本机出网代理对 exia.pvf.cc 的 CONNECT 直接回 502，容易误判成「代理问题」；用 Cloudflare DoH 与 Google DoH 同时查 A/AAAA/CNAME/NS/SOA，两者都是 Status=3（NXDOMAIN），而父域 pvf.cc 有 A 13.250.16.35、NS 为 ns1.freedns.my，才确定是 freedns 上的子域记录没了。"
    - "SW 从 staleWhileRevalidate 改成 network-first 只解决了一半。实测线上 /js/main.js 仍是 cf-cache-status: HIT / Age 299 / Cache-Control: public, max-age=14400，而 /js/pjax_main.js 与 `/js/main.js?v=<ts>` 都是 no-store BYPASS；networkFirst 里的 fetch(request) 仍会命中浏览器 HTTP 缓存里的旧 JS。最终在 /js/* 分支传 ?swv=${VERSION} 加 cache:\"no-store\"，一次绕开浏览器与 CF 边缘两层旧缓存，响应仍以原始 URL 存进 SW cache 供断网回落。"
    - "真浏览器点击回归里，后四篇一开始全部「点不动」。不是站点故障：测试脚本用 getBoundingClientRect() 拿视口坐标却没先 scrollIntoView，后四篇的 y 超过 1000 px 视口，document.elementFromPoint 返回 null，鼠标自然点不到。加 a.scrollIntoView({block:'center'}) 后 6/6 全部跳转成功。判定点击失效先看命中链，别先改业务代码。"
    - "批量 curl 校验文章页若不带 -L，55 篇会全部报 308：CF Pages 对无尾斜杠的 /p/slug 会 308 到 /p/slug/。这是规范 URL 跳转，不是断链；curl -sSL 后 55/55 返回 200。"
    - "站点体检脚本有两个静默盲区：sitemap.xml 是 sitemapindex，不展开子文件就只扫到 1 页；Hugo --minify 会把 `<meta name=\"description\">` 压成 `<meta name=description>`，只匹配带引号属性的正则会误报 280 条 missingMeta。两处都修掉后，280 页全 200、missingMeta 0。"
    - "imgBroken 计数不能直接当坏图：lazysizes 的懒加载占位是 src=\"\" + data-src=\"/images/...\"，页面未滚动时 naturalWidth=0、complete=true，会被算成坏图。要按 data-src 与网络 4xx 二次核对，实际 0 资源 404。"
    - "本地修文档前远端多了老板手改的 1d491ea（README 主域行），直接 push 会被拒。stash → git rebase origin/main → stash pop → 解 README 冲突 → commit，既保住手改内容又把新基线合进去。"
    - "本篇初稿的 date 写成 00:40，比构建时刻晚了 3 分钟，Hugo 默认跳过未来日期内容：产物里没有文章页，但上一篇补的「下一篇」链接已经生成，断链检查立刻报出 1 条 /p/domain-cache-recovery/。把 date 调到当前时刻之前再构建，索引 55→56、sitemap 140→141、断链归零。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

![从 NXDOMAIN 到 280 页全绿](/img/domain-cache-recovery.svg)

前两篇把 README 的过期账和上线前后对账钉死，这篇记的是紧接其后的一次真实故障：首页看不到新文章、文章点了没反应、刷新也没用，最后连「全站只有一篇能打开」都冒出来了。结论先给：**不是 Hugo、不是 Pjax 代码、不是部署失败，是主域从 DNS 上消失了，再叠加两层旧 JS 缓存。**

## 1. 现象：越刷新越不对

老板反馈三连：

1. 首页没有看到新文章；
2. 首页文章点了没反应，刷新后还是点不动；
3. 给出一条具体地址 `https://exia.pvf.cc/p/friend-link-and-navigation/`，说「全站只有这个文章可以打开」。

当时本地构建和远端 `main` 都是最新的，GitHub Actions 三连绿，本地首页第 1 条就是新文章。产物没问题，问题在「从浏览器到线上」这条链路上。

## 2. 三层定位：前两层是缓存，最后一层是 DNS

| 层 | 实测 | 判定 |
| --- | --- | --- |
| 首页 HTML | `static/_headers` 只给 `/sw.js`、`/sw-register.js` 设 `no-store`，首页 `/` 无 Cache-Control，CF Browser Cache TTL 默认 4h | 首页会命中旧 HTML，先补 `/`、`/index.html`、`/en/`、`/en/index.html` 四条精确路径 `no-store` |
| 固定名脚本 | 线上 `/js/main.js` 为 `Cache-Control: public, max-age=14400`、`cf-cache-status: HIT`、`Age: 299`；`/js/pjax_main.js` 与 `/js/main.js?v=<ts>` 都是 `no-store BYPASS` | CF 边缘残留旧 JS；SW 的 `networkFirst` 用 `fetch(request)` 还会撞浏览器 HTTP 缓存，旧 Pjax 配新 HTML 把点击吞掉，`Ctrl+F5` 也绕不过 SW 拦截 |
| 主域 DNS | Cloudflare DoH + Google DoH 查 `exia.pvf.cc` 的 A/AAAA/CNAME/NS/SOA 全为 `Status=3 (NXDOMAIN)`；父域 `pvf.cc` 有 A `13.250.16.35`、NS `ns1.freedns.my` | freedns 上的 `exia` 子域记录已不存在；`functions/_middleware.js` 还把 `blog-err.pages.dev` 301 到这个死域 |

「只有 `/p/friend-link-and-navigation/` 能开」也就有了精确解释：老板本地 DNS / 浏览器缓存还留着旧 IP，请求能打到 CF 边缘，而边缘只对曾经缓存过的这一篇留有旧 HTML 副本；其余路径回源时因域名无绑定而失败。

用持久化 Chrome profile 两轮访问同项目的可用绑定域 `exia.loc.cc` 做对照：SW 已更新到 `1798219117`，首页第 1 条是新文章，真实鼠标点击命中 `A.post-link` 并跳到 `/p/readme-before-after/`，console 0 报错。**代码与部署本身一直是好的。**

## 3. 修复落地：切域 + 版本探针，只改 4 个文件

`828dc15` 落地四件事：

| 文件 | 改动 |
| --- | --- |
| `config/_default/hugo.toml` | `baseURL` 从死域切到 `https://exia.loc.cc/`，页面里所有绝对链接、canonical、og:url 同步归位 |
| `functions/_middleware.js` | `blog-err.pages.dev` 与 `exia.pvf.cc` 统一 301 到 `https://exia.loc.cc/`，预留主域恢复后也不落死内容 |
| `functions/feedback-notify/index.js` | 通知文案从写死主域改为动态取 `context.request.url` 的 hostname |
| `themes/hugo-theme-reimu/assets/js/sw.ts` | `networkFirst` 加 `cache:"no-store"`；`/js/*` 分支传 `?swv=${VERSION}` 版本探针 |

版本探针是关键一刀：`VERSION` 每次部署都是 `time.Now.Unix`，于是 `/js/main.js?swv=1798219...` 每次发版 URL 都变，CF 边缘缓存 key 必然 miss，直接回源拿新脚本；`cache:"no-store"` 同时绕开浏览器 HTTP 缓存；响应仍以原始无参数 `request` 为 key 存入 SW cache，断网可回落。`service_worker.ts` 的自动刷新节流此前也已从 30 分钟压到 1 分钟。

## 4. 全站体检：280 页、8 个视口、11 个关键接口

切域之后跑了一轮完整复扫，顺手修掉三处残留：`.github/workflows/build.yml` 默认 `--baseURL` 还写死 `exia.pvf.cc`（会把 CI artifact 打回死域）、`README.md` 仍是旧主域与旧基线、`site-health-audit.mjs` 不展开 sitemap index 且对 minify 后的无引号 meta 误报 280 条。`1043104` 与老板手改的 `1d491ea` rebase 合并后推送。

| 体检项 | 结果 |
| --- | --- |
| 展开 sitemap index 后逐页扫描 | **280 页全部 200**；资源 404 = 0、重复 id = 0、混合内容 = 0、外域脚本/样式 = 0、无 SRI = 0 |
| 8 个真浏览器场景（桌面/移动、中英首页/文章、搜索、友链） | console error 0、HTTP 4xx/5xx 0、横向溢出 0 |
| 文章页与点击回归 | `curl -sSL` 55/55 文章页 200；首页 6 篇真实鼠标点击 6/6 跳转成功 |
| 关键接口 | `algolia.json`、`en/algolia.json`、`music/playlist.json`、`live2d/api/get/`、`wl-v2/comment`、`robots.txt`、双 sitemap、`sw.js`、`sw-register.js`、`favicon.ico` 全 200；真实歌曲 `/music/url?id=873787` 302 → https 音频 200 |
| 传输与外域 | 首页 62 请求 / 683.7 KiB，文章页 70 请求 / 621.4 KiB；外域恒为 2 条 / 10.5 KiB（Cloudflare Insights + busuanzi） |
| 本地校验 | Hugo RC=0；542 页 / 54,954 条站内引用 / 断链 0；SRI 25/25；CI 绿 |

体检脚本本身也补了两个洞：`site-health-audit.mjs` 展开 `<sitemapindex>` 的子文件、meta 正则兼容无引号属性；`probe-external.mjs` 的外域过滤改成按传入 TARGET 动态取 origin，不再写死旧主域。

## 5. 没闭环的部分与恢复主域的条件

- `exia.pvf.cc` 的权威解析仍需老板在 freedns 后台把 `exia` 记录加回并在 Cloudflare Pages 重新绑定；恢复后只需改 `hugo.toml` 的 `baseURL` 与 `functions/_middleware.js` 的 `CANONICAL_HOST` 两处再重建推送。
- 中文子集字体 286.9 KiB 是当前物理下限；外域仅剩 Cloudflare Insights 与 busuanzi 两条。
- 历史文章正文里 14 个文件含 `exia.pvf.cc` 文本，都是当时排障实录，没有一条可点击链接，不影响站内导航。

本篇的站内跳转：

- 下一篇：[把 8 个坑写成手册：排障知识怎么从一次性复盘变成可复用资产](/p/pitfalls-playbook/)
- 上一篇：[上线前后逐项对账：README 975→127 行，站点 522→532 页](/p/readme-before-after/)
- 上一篇回顾：[把 975 行 README 压到 127 行：一份仓库文档是怎么和站点脱节的](/p/readme-drift/) · [把最后一首外部请求拆掉：152 首歌单搬进站内，外加混合内容与 CF 回 404 两个坑](/p/meting-playlist-localize/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 后续：[从 0/45 到 45/45：旧缓存、焦点环、暗色插图与文末节奏的收尾](/p/hidden-debt-sweep/)（旧缓存自愈、焦点环与暗色视觉收尾）
- 友链：[友情链接](/links/)

## 6. 一句话

缓存问题最容易被「再刷新一次」掩盖，DNS 问题最容易被「只有一篇能开」误导。把权威 DNS、边缘缓存头、SW 命中链和真实鼠标点击逐个量出来，才分得清哪一层已经坏了、哪一层只是旧副本。**站点能打开，不等于它指向的是还活着的那个域名。**
