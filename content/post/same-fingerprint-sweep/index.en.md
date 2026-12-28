---
title: "修完一个 404 不算完：按三条指纹全站复扫，又揪出 4 处同源遗漏"
description: "评论登录 404 修好后，同一个根因还蹲在别处。按「野生后台路径 / 回调域名被埋 / 旧域名硬编码」三条指纹把全站扫了一遍：/wl-api 漏配 uiPassthrough、demo 页 18 处 canonical 仍是旧域名、统计 Worker 的 CORS 白名单缺主域名、本地预览的默认上游没跟上。顺带分清内容里的历史域名与配置里的硬编码——前者是证据，不能动。"
date: 2026-12-18T00:03:00+08:00
cover: "/images/00057.63eaa41f.webp"
categories:
    - 拆解
tags:
    - 排查
    - Cloudflare Pages
    - Waline
    - 工程习惯
image: ""
keywords:
    - 同指纹复扫
    - 硬编码域名
    - uiPassthrough
    - canonical
    - CORS 白名单
pitfalls:
    - "修 bug 别只修现象。一个 404 修完，要问『同一类根因还有没有别处也在犯』——把根因抽象成可检索的指纹，再去全站搜，命中率远高于凭印象拍脑袋。"
    - "路由配置最容易漏一条：四条反代路由（/ui、/wl-v2、/wl-api、/api）里只要有一条没开同一个开关，同一份 Location 输入就会拼出野生路径。/wl-api 是唯一漏配 uiPassthrough 的，同一 /ui/login 会被拼成 /wl-api/ui/login。"
    - "改生成的静态页前先找生成器。demo 页的 canonical 有 18 处硬编码旧域名，源头是脚本里的 BASE 常量；只改产物，下次幂等重跑就被覆盖回去。修根不修果。"
    - "扫旧域名要分清内容和配置。文章正文、SVG 配图里出现的 blog-err.pages.dev 是当时的故障复盘证据，改了反而失真；只有 `<link>`、`<meta>`、CORS 白名单、默认上游这类功能性硬编码才该动。"
    - "域名的 CORS 白名单不会自动跟着迁移。统计 Worker 的 ALLOWED_HOSTS 还是旧域名，主域名切过去后采集请求的 Origin 对不上，浏览器会直接拦掉——这类『规则表写死』的地方最容易在换域名时被忘。"
    - "推送时撞上 CI 自动提交别慌：git pull --rebase 后重复的 cherry-pick 会被正确跳过，修复 commit 完整保留。硬 push 会抹掉别人刚推的东西。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

> 上轮把「评论后台点 GitHub 登录 404」修了。按惯例要收工，但这次多想了一步：**同一个根因，会不会还蹲在别的页面/路由里？** 于是把修法抽象成三条可检索的指纹，把全站扫了一遍——又揪出 4 处。

![按三条指纹全站复扫：命中 4 处同源遗漏](/img/same-fingerprint-sweep-v2.svg)

## 先回顾：上轮 404 的三条指纹

上轮 404 的根因不是一个点，而是三个叠加：

| 指纹 | 表现 |
|---|---|
| 野生后台路径前缀拼接 | 面板落在 `/wl-v2/ui/profile`，把 `/ui/login` 拼成 `/wl-v2/ui/login` 之类的野生路径 |
| 回调域名被埋在参数里 | OAuth 302 把 `redirect=...workers.dev...` 编码后塞进查询串，常规解析只看最外层 host |
| `/api` 双前缀 | `/api` 路由若不自削前缀，`/api/oauth` 会被拼成 `/api/api/oauth` 撞 404 |

修好之后，我把这三条当成**检索指纹**，而不是当成已结案的个例。

## 复扫一：/wl-api 是唯一漏配 uiPassthrough 的路由

站点有四条反代路由：`/ui`、`/wl-v2`、`/wl-api`、`/api`。上轮给 `/wl-v2` 和 `/api` 都开了 `uiPassthrough: true`（让 `/ui/*` 后台路径同源放行，不套 API 前缀）——唯独 `/wl-api` 没开。

用同一份 Location 输入跑三套配置，差异立刻现形：

```text
IN : https://<上游>/ui/login?redirect=x
  wl-v2   => https://<本站>/ui/login?redirect=x        ✓
  wl-api  => https://<本站>/wl-api/ui/login?redirect=x  ✗ 野生路径
  api     => https://<本站>/ui/login?redirect=x        ✓
```

修法一行配置：

```js
return proxyWaline(context, {
  path: `/api/${sub}`,
  prefix: "/wl-api",
  uiPassthrough: true,   // ← 补这行
  cacheControl: isCount ? "public, max-age=30" : "no-store",
});
```

补完跑函数级回归：**4 组 Location × 4 条路由 = 12/12 pass**，原有 `probe-oauth-location` **11/11** 无回归。

## 复扫二：9 个 demo 页 18 处 canonical，源头是生成器常量

demo 是独立静态页，不走 Hugo 模板，head 里的 meta 由脚本补。全站扫 `blog-err.pages.dev` 命中一堆页面，但先得把**内容**和**配置**分开：

- 文章正文、SVG 配图里的旧域名 → 故障复盘的证据，保留；
- 9 个 demo 页的 `<link rel="canonical">` 与 `<meta property="og:url">` → 功能性硬编码，要改。

一共 18 处。但只改产物不够——翻出源头 `scripts/gen-demo-meta.py`，`BASE` 常量写的还是旧域名：

```py
BASE = "https://blog-err.pages.dev"   # ← 源头，改成 https://exia.pvf.cc
```

这个脚本是幂等的（已有 description 就跳过），但下次跑任何新 demo 时旧域名又会回来。**修根不修果**：常量 + 18 处产物一起清零。

## 复扫三：统计 Worker 的 CORS 白名单漏了主域名

这是「跨源」指纹在另一个组件里的翻版。主域名切到 `exia.pvf.cc` 后，`analytics/worker.mjs` 的 `ALLOWED_HOSTS` 还是旧域名：

```js
const ALLOWED_HOSTS = [
  'https://exia.pvf.cc',      // ← 补
  'https://blog-err.pages.dev',
  'localhost',
  '127.0.0.1',
];
```

从主域名采集时 Origin 对不上，`corsHeaders()` 会回退成旧域名，浏览器直接拦掉响应。白名单逻辑重验：主域名 ALLOW、pages.dev ALLOW、`evil.com` BLOCK。

（这个 Worker 目前没接进站点，属于**预防性修复**——将来接统计时不会再踩同一个坑。）

## 复扫四：本地预览的默认上游还停在旧域名

`dev-server.mjs` 里的默认上游：

```js
const UPSTREAM = (process.env.WALINE_UPSTREAM || "https://exia-waline.meitu.workers.dev")
```

原值是 `blog-err.pages.dev`，本地预览反代会打错目标。对齐成和线上 `waline-proxy.js` 一致的 `exia-waline.meitu.workers.dev`。

## 一张表：这轮扫出来的 4 处

| 位置 | 根因指纹 | 处置 |
|---|---|---|
| `functions/wl-api/[[path]].js` | 漏配 `uiPassthrough` | 补 1 行，12/12 |
| `static/demo/*.html` × 9 + 生成器 | 旧域名硬编码 | 源头常量 + 18 处清零 |
| `analytics/worker.mjs` | CORS 白名单缺主域名 | 补本站域，白名单重验 |
| `dev-server.mjs` | 默认上游旧域名 | 对齐线上上游 |

## 方法论：什么叫「按指纹复扫」

1. **把根因抽象成指纹**——不是「登录按钮坏了」，而是「野生路径被套前缀」「回调 URL 埋在参数里」「域名硬编码」。
2. **用指纹全站检索**——搜代码、搜配置、搜生成器，不是只搜报错那个页面。
3. **命中后分内容/配置**——内容里的历史引用保留，配置里的硬编码才改。
4. **修根不修果**——产物是生成的，就改生成源；路由是共用的，就检查所有同构文件。

## 验证

- 函数级回归：**12/12**（四组 Location × 三路由），`probe-oauth-location` **11/11**。
- CORS 白名单逻辑：4/4（本站/pages.dev 放行，evil.com 拒绝）。
- 线上：三个 demo 页 canonical 带 `?cb=` 绕过 CDN 缓存后全部指向 `exia.pvf.cc`。
- 提交 `a6ebbf2`（13 文件）推送成功——中途撞上 CI 自动提交 `360cc64`，`git pull --rebase` 后修复完整保留。

## 一句话

修一个 bug 的正确收尾方式，不是「它不报了」，而是**拿它的根因当指纹，把全站再扫一遍**——这一轮又扫出 4 处。

- 上一篇：[反馈进后台没人看：给站内表单接一条即时通知链路](/p/feedback-notify/)
- 下一篇：[开关全打开不等于功能上线：10 条 403 依赖、一个空 src、一个必失败的 SW 预缓存](/p/theme-features-unlock/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
