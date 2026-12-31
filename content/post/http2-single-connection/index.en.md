---
title: "HTTP/2 在这条链路上省了什么：13 个请求，1 条连接"
description: "用 CDP 的 connectionId / connectionReused 量出同 13 个请求在 HTTP/2 下只用 1 条连接、HTTP/1.1 下用 4 条、HTTP/1.0 下用 13 条；再从 SETTINGS 帧读出 256 路并发与 65,536 B 初始窗口，发现本站 CSS 60,856 B 离触发窗口调整只差 4,680 B。顺带记两个工具坑：curl -sI 永远回 h1.1，系统 libcurl 不支持 --http2。"
date: 2026-12-11T00:45:00+08:00
cover: "/images/00241.0a3fa808.webp"
lastmod: 2026-12-11T00:45:00+08:00
categories:
    - 拆解
tags:
    - HTTP
    - CDN
    - 网络
    - 性能
image: ""
keywords:
    - HTTP/2 多路复用
    - connectionId
    - SETTINGS 帧
    - 初始窗口
---

> This site offers a bilingual interface; article text is in Chinese (original).

[《从 URL 到像素》](/p/url-to-pixel/)把一次请求切到首字节就停了，[《HTTPS 握手》](/p/https-handshake/)拆到密钥交换。中间还漏了一层：**同一个页面上的十几个请求，是怎么被组织成一束的**。这一层决定的是连接数，不是字节数，但它直接换算成握手次数，而每次握手在这个链路上要 150 ms。

![同一页面 13 个请求：HTTP/2 用 1 条连接，HTTP/1.1 用 4 条，HTTP/1.0 用 13 条](/img/http2-single-connection.svg)

## 怎么量连接：CDP 里有个字段没人用

Chrome DevTools 的 Network 面板只显示「Protocol: h2」，看不到复用。但 CDP 的 `Network.responseReceived` 事件里，`response` 对象带着四个和连接直接相关的字段：

```js
const rows = events
  .filter(e => e.method === 'Network.responseReceived')
  .map(e => e.params.response);

// 每个请求属于哪条连接、是不是复用的
rows.map(r => ({
  url: r.url.replace(/^https?:\/\/[^/]+/, ''),
  id: r.connectionId,
  reused: r.connectionReused,
  proto: r.protocol,
  remote: `${r.remoteIPAddress}:${r.remotePort}`,
}));
```

`connectionId` 是浏览器内部的连接句柄，同一个站点、同一条 TCP 连接上的所有请求共享一个 id。去重这个数字，就得到「这 13 个请求用了几条连接」。

## 三条链路，同一个页面

同一个页面 `/p/url-to-pixel/`，13 个请求（HTML、CSS、3 个字体、3 个 JS、图片等），三种服务器：

| 环境 | 请求数 | 连接数 | 协议 | 连接分布 |
|---|---|---|---|---|
| 线上 CF（HTTPS） | 13 | **1** | h2 | `404:13` |
| 本地 node（keep-alive） | 13 | **4** | http/1.1 | `2806:2 2840:2 2813:5 2835:4` |
| 本地 python（无 keep-alive） | 13 | **13** | http/1.0 | 一请求一连接 |

三行是三种不同的组织方式，差别不在传输速度：

- **h2**：13 个请求全在一条连接上，12 次标记 `connectionReused: true`。整页只付一次 TCP + 一次 TLS。
- **h1.1**：浏览器开了 4 条连接，把 13 个请求摊上去（2、2、5、4）。为什么不是常见的「6 条上限」？因为 Chrome 的连接池是按需增长，13 个请求在 4 条连接上就排完了，没必要开满 6 条。上限是 6，不是目标。
- **h1.0**：`python -m http.server` 默认 `HTTP/1.0`、`Connection: close`，每个响应结束就关连接。13 个请求 → 13 次建连，这是最坏情况，但正好用来标定建连成本的量级。

## 建连成本：每次 150 ms

用 curl 单独量握手各段的耗时（三次取范围）：

```
dns    6.1  – 11.1 ms
tcp    6.8  – 12.0 ms
tls  144.4  – 169.3 ms
ttfb 206.1  – 255.9 ms
```

TLS 一段就吃掉 144–169 ms，DNS + TCP 加起来不到 20 ms。也就是说，**这条链路上每多一条连接，就多付 150 ms 级别的一次往返**。

对照一下：h2 的 1 条连接 vs h1.0 的 13 条，理论建连成本差 12 × 150 ms ≈ 1.8 s。真实浏览器里不是这么算的——h1.1 的 4 条连接是并行建立的，所以实际多付的是「一轮 RTT」，不是 12 轮。但如果请求数继续涨（本站现在是 13 个，加上 waline、mermaid、photoswipe 的按需加载还能到二十几个），h1.1 就会从 1 轮排队变成 2 轮、3 轮。h2 不会：**只要 stream 数没到上限，它永远是 1 条连接上的一轮**。

## 256 路并发从哪来

h2 的并发上限不是猜的，服务器在连接建立时通过 SETTINGS 帧告诉客户端。用 Node 的 `http2` 直接连上去读：

```js
const http2 = require('node:http2');
const client = http2.connect('https://blog-err.pages.dev');
client.on('remoteSettings', (s) => console.log(s));
```

Cloudflare 返回的 SETTINGS（Node 的 `remoteSettings` 解析值）：

```
headerTableSize       4096
enablePush            true
initialWindowSize     65536
maxFrameSize          16777215
maxConcurrentStreams  256
maxHeaderListSize     4294967295
```

**注意**：这 6 项里有 3 项是 Node 按规范初始值补出来的，原始 SETTINGS 帧里并没有——`headerTableSize`、`enablePush`、`maxHeaderListSize`。尤其 `enablePush:true` 不是 CF 显式发的 1；抓帧确认服务端帧里没有 0x02，走的是 RFC 允许的"省略"分支，不违规。详见[抓帧对照](/p/reading-rfc9113-settings/)。

两个数字值得记：

- **`maxConcurrentStreams: 256`** —— h1.1 的「6 条连接 × 1 个在途请求 = 6 并发」，h2 是 256。本站 13 个请求离这个上限差得远，所以永远是一轮开始。
- **`initialWindowSize: 65,536`** —— 每条 stream 初始只允许对端发 64 KB 未确认数据。超过这个数，接收方要回 WINDOW_UPDATE，多一次往返。

## 60,856 与 65,536：差 4,680 B 的巧合

本站的主 CSS 压缩后是 **60,856 B**，初始流控窗口是 **65,536 B**。四舍五入都在 64 KB 附近：

| 项 | 字节 |
|---|---|
| `initialWindowSize` | 65,536 |
| 主 CSS（gzip） | 60,856 |
| 余量 | **4,680** |

也就是说这份 CSS 能在单条 stream 的初始窗口里一次发完，不需要等 WINDOW_UPDATE。再长 4,680 B（约 7%）就要多一轮往返。

这不是什么优化机会，是个提醒：**「我们的资源都很小」这种判断，要么当场量字节，要么就是猜**。之前给这个站做性能优化时，CSS 从 89 KB 一路砍到 60 KB，当时的动机是「减少 CSS 体积」，回头看，它还顺带把这份文件压进了 h2 的单窗口范围。纯属巧合，但巧合也得先知道窗口是多大才看得见。

## `alt-svc` 说 h3，实测是 h2

响应头里有：

```
alt-svc: h3=":443"; ma=86400
```

意思是「本站在 443 端口也提供 HTTP/3，缓存 86400 秒」。但 CDP 里 13 个请求的 `protocol` 全是 `h2`，一个 `h3` 都没有。

两个原因叠在一起：这个 headless Chrome 实例每次冷启动、没有 alt-svc 缓存，首次访问只能走 h2；而且 headless 模式下 UDP/QUIC 通路不一定启用。想看 h3 真实生效，得用带持久 profile 的实例、同域访问第二次以上。我没做这个实验，所以这里只写「声明了，但这次没走」，不写 h3 快多少——**没量到的数字不写进结论**，这是这个站的规矩。

## 两个工具坑

**一、`curl -sI` 永远回 h1.1。** 直接看响应的状态行：

```
HTTP/1.1 200 OK
server: cloudflare
alt-svc: h3=":443"; ma=86400
```

`-I` 发的是 HEAD 请求，不代表服务器只支持 h1.1。要确认协议版本得看 curl 的 `%{http_version}`，而它又受 libcurl 编译选项限制。

**二、系统自带的 libcurl 可能不支持 `--http2`。**

> `curl: option --http2: the installed libcurl version does not support this`
>
> `curl: try 'curl --help' for more information`

这台机器上就是。所以「用 curl 验证 h2」这条常规做法在这里直接失效：命令报错，人很容易把报错误读成「服务器不支持」。实际上是不支持的是客户端。我最后是靠 CDP 的 `protocol` 字段和 Node 的 `http2` 模块拿到结论的——**工具不支持 ≠ 对方不支持**，这两件事必须分开验证。

## 结论

1. **h2 省的是连接数，不是带宽。** 同一个页面 13 个请求，h2 用 1 条连接、h1.1 用 4 条、h1.0 用 13 条。字节总数三种情况完全一样。
2. **连接数直接换算成握手次数。** 每次 TLS 在这条链路上 144–169 ms，所以「多几条连接」的代价是百毫秒级，不是毫秒级。
3. **并发上限从 SETTINGS 帧读，不靠猜。** 256 路 vs h1.1 的 6 路，这是协议层面的硬差异，比任何「多路复用更快」的说法都具体。
4. **别用 `-I` 判断协议。** 它只回一行状态行，协议的真相在 `%{http_version}` 和客户端支持里。
5. 本站 13 个请求离 256 上限太远，h2 的收益已经拿满了。真正还会受益的是把按需加载的 mermaid、photoswipe 也算进去之后——**请求数越接近 6，h1.1 越吃亏**。

## 复现清单

```bash
# 1. 看协议声明（注意这不是协议版本）
curl -sI --noproxy '*' https://blog-err.pages.dev/ \
  | grep -i alt-svc

# 2. 量建连各段成本
FMT='dns=%{time_namelookup} tcp=%{time_connect}'
FMT="$FMT tls=%{time_appconnect}\\n"
curl -s --noproxy '*' -o /dev/null \
  -w "$FMT" https://blog-err.pages.dev/p/url-to-pixel/

# 3. 同进程两个 URL，看 num_connects
curl -s --noproxy '*' -o /dev/null \
  -w 'conns=%{num_connects}\n' \
  https://blog-err.pages.dev/p/url-to-pixel/ \
  https://blog-err.pages.dev/p/glsl-compile-chain/

# 4. 读服务端 SETTINGS 帧
node -e 'const h=require("node:http2");
const c=h.connect("https://blog-err.pages.dev");
c.on("remoteSettings",s=>{console.log(s);c.close()});'
```

第 4 步是关键：`maxConcurrentStreams` 和 `initialWindowSize` 都在这一个事件里，不需要抓包。

## 这条线的其他文章

- 上一跳：[从 URL 到像素](/p/url-to-pixel/) · [HTTPS 握手拆包](/p/https-handshake/)
- 缓存线：[CDN 回源](/p/cdn-origin/) · [缓存键不是 URL](/p/cache-key/)
- 部署线：[拆 Cloudflare Pages 的构建](/p/pages-build-deploy/) · [Hugo 增量构建账本](/p/hugo-incremental-build/)
- 性能侧：[移动端 Lighthouse 99 分](/p/lighthouse-mobile/) · [性能账本](/p/perf-ledger/)

- 上一篇：[改一个字母，重写 211 个文件：Hugo 的增量构建到底增量在哪](/p/hugo-incremental-build/)
- 下一篇：[月度折腾小结：78 次提交里，真正改变站点的只有 6 次](/p/month-review-2026-12/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)

---

> **补记（2027-01-01）**：本文提到的 Mermaid 已在后续清理中整体下线——本站自托管的 `mermaid.min.js`（3.5 MB）、`/mermaid/LICENSE`、两层 `data/vendor.yml` 条目、模板加载分支与配置全部移除，起因是全站 0 篇文章使用 `mermaid: true`。上文的体积、许可证、帧数与门控数字均为当时的实测记录，保留原样便于复盘；当前状态以仓库 README 为准。
