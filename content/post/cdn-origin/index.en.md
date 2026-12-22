---
title: "CDN 回源拆开看：一个请求穿过几层缓存"
description: "按真实响应头拆开 CDN 链路：DNS、TLS 终止、边缘缓存查询与回源，以及每一层怎么验证。"
date: 2026-12-05T21:30:00+08:00
cover: "/images/00057.63eaa41f.webp"
lastmod: 2026-12-11T00:45:00+08:00
categories:
    - 拆解
tags:
    - Cloudflare
    - CDN
    - 缓存
image: ""
keywords:
    - Cloudflare
    - CDN
    - 缓存
pitfalls:
    - "本机挂了 HTTP 代理时，curl -I 的第一行是「HTTP/1.1 200 Connection Established」，那是代理的隧道响应，不是目标站的响应。看 CDN 头必须 --noproxy '*'。"
    - "HTML 和静态资源的缓存策略不同：本站 HTML 是 max-age=0, must-revalidate，图片是 max-age=604800。给所有路径套同一套缓存规则迟早出事。"
    - "Cloudflare Pages 的部署成功只代表产物上传完。边缘节点刷新有传播延迟，push 完 5 秒内就下「缓存没清」的结论是错的。"
    - "判断部署生效要选对指标：taxonomy 页即使没有 _index.md 也会自动生成，用它判断会假阳性；RSS pubDate 这种随内容变化的字段才可靠。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

从点开链接到看到页面，一个请求穿过哪些层？这篇按真实响应头拆。

![CDN 回源链路](/img/cdn-origin.svg)

## 实测头

```bash
curl -sI --noproxy '*' https://blog-err.pages.dev/
# HTTP/1.1 200 OK
# Cache-Control: public, max-age=0, must-revalidate
# Server: cloudflare

curl -sI --noproxy '*' https://blog-err.pages.dev/img/og-cover.png
# HTTP/1.1 200 OK
# Content-Type: image/png
# Cache-Control: public, max-age=604800
# ETag: "87a0fcef84761de6a98b6fcbcf6fc91b"
# Server: cloudflare
```

同一个域，两类缓存策略。HTML 必须每次向边缘确认（但 `ETag` 允许 304），带哈希的静态资源可以放心缓存 7 天。

## 链路逐层

**① 浏览器缓存**：先看 memory/disk cache。硬刷新跳过它。`from disk cache` 是这一层，`cf-cache-status` 是下一层，两者别混。

**② DNS / Anycast**：`blog-err.pages.dev` 解析到 Cloudflare 的边缘 IP。Anycast 让你连到拓扑上最近的节点，这一跳通常只有几毫秒。

**③ 边缘 TLS 终止**：证书在边缘返回，浏览器和 CF 节点完成 TLS 1.3 握手（见上一篇）。CF 到源站这一段是否加密是另一回事，Pages 默认走内部 TLS。

**④ 边缘缓存查询**：按 URL + 请求头构成缓存键。命中直接返回；未命中或过期才回源。响应头里的 `cf-cache-status` 会告诉你 HIT / MISS / STALE / REVALIDATED。

**⑤ 回源**：请求到达 Pages 的构建产物存储。Hugo 生成的静态文件在这里，没有应用服务器。源站返回后，边缘按 `Cache-Control` 决定是否写入缓存。

## 缓存层级对照

| 层 | 存什么 | 失效方式 | 本站策略 |
|---|---|---|---|
| 浏览器 memory/disk | HTML + 静态资源 | 用户刷新 / max-age 到期 | HTML 不缓存，图片 7 天 |
| 边缘 CDN | 静态资源为主 | 部署自动清除 | HTML 每次 revalidate |
| Pages 源站 | Hugo 产物 | 新部署覆盖 | 每次 push 重建 |

## 怎么验证

```bash
# 绕 CDN 缓存看新产物
curl -sL "https://blog-err.pages.dev/index.xml?v=$(date +%s%N)" \
  | grep '<pubDate>' | head

# 看边缘缓存状态（注意绕过本机代理）
curl -sI --noproxy '*' https://blog-err.pages.dev/img/og-cover.png \
  | grep -iE 'cf-cache-status|age:|etag'

# 对比两次请求是否命中同一个缓存条目
curl -sI --noproxy '*' \
  "https://blog-err.pages.dev/img/og-cover.png?x=1"
```

最后一条要留意：加查询参数会改变缓存键，等于强制 MISS。想测真实命中率就别加参数，想绕缓存就加——目的不同，工具用法相反。

## 结论

静态站点的「缓存问题」通常不是缓存坏了，而是你看错了层。从浏览器、边缘、部署状态、本地产物到源文件，按这个顺序查，基本不会卡住。

第 ④ 层那句「按 URL + 请求头构成缓存键」展开得太快了——查询串怎么换键、`Accept-Encoding` 怎么切变体、`ETag` 为什么分强弱，见[《缓存键不是 URL》](/p/cache-key/)。部署成功到边缘可见之间那几十秒，见[《拆 Cloudflare Pages 的构建》](/p/pages-build-deploy/)。同一批请求在协议层怎么排成一条连接而不是四条，见[《HTTP/2 在这条链路上省了什么》](/p/http2-single-connection/)。

---

> 这一跳在整条链路里的位置，见[《从 URL 到像素：一次请求在我这条链路上发生了什么》](/p/url-to-pixel/)。

- 上一篇：[拆 Hugo 渲染 pipeline：一个 Markdown 怎么变成 index.html](/p/hugo-render-pipeline/)
- 下一篇：[复现排序可视化：把 O(n²) 画成动画](/p/repro-sorting/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
