---
title: "给博客做性能优化：移动端 Lighthouse 99 分是怎么来的"
description: "实测 FCP 1.0s / LCP 2.0s / TBT 30ms / CLS 0，拆开看每一分是怎么省出来的。"
date: 2026-11-28T22:00:00+08:00
cover: "/images/00241.0a3fa808.webp"
lastmod: 2026-12-10T20:40:00+08:00
categories:
    - 拆解
tags:
    - 性能
    - Lighthouse
    - Cloudflare
image: ""
keywords:
    - 性能
    - Lighthouse
    - Cloudflare
pitfalls:
    - "Lighthouse 的 `--output-path=/tmp/xxx.json` 在 Windows 的 Node 进程里未必指向 Git Bash 的 `/tmp`。输出到工作区相对路径最稳。"
    - "分数受网络与机器状态影响，单次结果别当基准。同一版本隔几分钟重跑，取中位数。"
    - "给首屏大图加 `loading=\"lazy\"` 会拖慢 LCP。懒加载只给折叠线以下的图。"
    - "字体设了 `font-display: swap` 还要 `preload`，否则首屏文字会先闪一次系统字体，CLS 看似为 0 但视觉跳动肉眼可见。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

性能文章最容易写空话。这篇先给实测数字，再逐项拆来源。

## 实测结果

命令（Hugo 文章的线上地址，移动端预设）：

```bash
CHROME="/c/Program Files/Google/Chrome/Application/chrome.exe"
CHROME_PATH="$CHROME" npx --yes lighthouse@12 \
  "https://blog-err.pages.dev/p/hugo-stack-cf-pages/" \
  --chrome-flags="--headless=new --no-sandbox --disable-gpu" \
  --output=json --output-path=./lh-mobile.json \
  --quiet --only-categories=performance
```

| 指标 | 实测值 |
| --- | --- |
| Performance | **99** |
| First Contentful Paint | 1.0 s |
| Largest Contentful Paint | 2.0 s |
| Total Blocking Time | 30 ms |
| Cumulative Layout Shift | 0 |
| Speed Index | 3.1 s |

## 分数从哪来

**没有运行时框架。** 整页是 Hugo 在构建时生成的静态 HTML，浏览器拿到就能画，没有 hydration、没有虚拟 DOM、没有状态管理。这是最大的结构性优势——后面所有优化都是锦上添花。

**LCP 元素是文章标题文本。** 文章没有封面图，最大内容绘制就是 `<h1>`。文字不需要下载额外资源，只需要字体到位，所以 LCP 天然低。一旦换成 1200 px 的封面大图，LCP 立刻涨到 2.5 s 以上。

**对外零请求。** 字体、KaTeX、Waline 客户端、emoji 全在 `static/`。页面里搜不到任何 `fonts.googleapis.com`、`cdn.jsdelivr.net`、`unpkg.com`。第三方请求是性能与隐私的双重负担，砍掉就双赢。

**字体预加载 + 自托管子集。** `layouts/_partials/head/custom-font.html` 对首屏用到的 woff2 做 `preload`，`@font-face` 里 `font-display: swap`，中文直接走系统字体栈，不下载 CJK webfont（一个文件 5 MB 起）。

**JS 全部 defer，且按内容哈希缓存。** Hugo Pipes 生成的文件名带指纹（`/ts/cookies.<hash>.js`），可以设一年 `immutable`；HTML 自身 `must-revalidate`。缓存命中后重复访问几乎不传字节。

**统计脚本不阻塞首屏。** 埋点是 `head` 里的一小段 inline JS，而且 GDPR 开启后默认不发请求，等 `analytics` 同意才 `sendBeacon`。Lighthouse 的无头浏览器没有同意 Cookie，所以统计请求根本不进入关键路径。

**CLS = 0。** 所有图片都有宽高，字体切换用 `swap` 且预加载，Cookie 横幅固定在底部用 `position: fixed`（不挤压布局）。

## 哪些改动会立刻掉分

| 改动 | 影响 |
| --- | --- |
| 接入 Google Analytics | 多一条阻塞第三方请求，TBT 上升 |
| 用 CDN 版 KaTeX / 字体 | DNS + TLS + 下载，FCP 往后推 |
| 文章封面放 2 MB 原图 | LCP 直接爆掉，必须 `Resize` + `srcset` |
| 加客服 / 聊天挂件 | 几十 KB 的第三方 JS，TBT 和 CLS 双杀 |
| 首屏图加懒加载 | LCP 元素延迟出现，反而更慢 |

## 复测方法

每次改完模板或加新资源，跑一次：

```bash
npx --yes lighthouse@12 <URL> \
  --chrome-flags="--headless=new --no-sandbox --disable-gpu" \
  --output=json --output-path=./lh-mobile.json --quiet
```

同一版本连跑三次取中位数。分数波动主要来自网络抖动和机器负载，单次数值别当结论。

## 什么时候值得优化

静态博客的瓶颈几乎不在前端——Hugo 本地构建 0.7 秒，Pages 部署全自动。与其抠 Lighthouse 从 99 到 100，不如把时间花在内容上。这套配置的基线已经足够高，只要别往里塞第三方脚本，分数自己会保持住。

---

> 分数和字节是两套坐标。同一篇文章页实测 99 分、243.7 KB，其中 80% 不是内容——逐项账在[《这个博客的性能账本》](/p/perf-ledger/)里。

- 上一篇：[Hugo 图片处理实战：WebP + srcset + 懒加载](/p/hugo-image-pipeline/)
- 下一篇：[Cloudflare Pages 缓存策略踩坑：更新了文章却看不到](/p/cf-pages-cache-pitfall/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
