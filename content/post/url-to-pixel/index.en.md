---
title: "从 URL 到像素：一次请求在我这条链路上发生了什么"
description: "215ms 到首字节，之后还有浏览器的一整段。用 curl -w 把请求切成五段实测，逐段拆开，并标出哪几个数字不能信。"
date: 2026-12-10T01:00:00+08:00
cover: "/images/00241.0a3fa808.webp"
lastmod: 2026-12-12T00:05:00+08:00
categories:
    - 拆解
tags:
    - 网络
    - 性能
    - 浏览器
image: ""
keywords:
    - 网络
    - 性能
    - TLS
    - CDN
pitfalls:
    - "curl -w 里的 time_namelookup / time_connect / time_appconnect / time_starttransfer 都是**从开始到该事件的累计秒数**，不是分段耗时。直接当分段读会把 DNS 时间算进连接、把连接算进 TLS，数字全错。必须相邻相减。"
    - "`--compressed` 下 -w 的 size_download 是**传输字节（压缩后）**，而 -o 写进文件的是**解压后内容**。同一个页面两个数能差 3 倍，别混着用。"
    - "本机挂着 HTTP 代理时 TCP 握手会被本地终结，time_connect 显示 0.9ms —— 跨公网不可能这么快。真实往返被推迟记进 TLS 段，此时只能看比例，不能当绝对值。"
    - "Lighthouse 的 FCP 是移动端 4× CPU 节流下的数字，和 curl 的真实网络耗时不是同一个坐标系，不能相加也不能相减。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

点一下链接到看见字，中间发生了什么？这篇把这条链路按真实耗时切段，每一段给命令，也标出哪几段我的测量方法有问题。

整条链路的实测总账：

![从 URL 到像素的七个阶段](/img/url-to-pixel.svg)

## 一个命令看完前五段

```bash
curl -sS --noproxy '*' -o /dev/null \
  -w 'dns=%{time_namelookup} tcp=%{time_connect} ' \
  -w 'tls=%{time_appconnect} ttfb=%{time_starttransfer} ' \
  -w 'total=%{time_total} size=%{size_download}\n' \
  https://blog-err.pages.dev/p/hugo-render-pipeline/
```

跑八次，取每组的中位值：

```
dns=0.006408  tcp=0.007146  tls=0.141333
ttfb=0.209889  total=0.210138
dns=0.006282  tcp=0.007100  tls=0.149156
ttfb=0.201246  total=0.201477
...
dns=0.007076  tcp=0.007816  tls=0.157463
ttfb=0.219384  total=0.219616
```

`curl -w` 给的是累计时刻，做差才是分段：

| 段 | 计算 | 实测 | 谁在花这个时间 |
|---|---|---|---|
| ① DNS | `time_namelookup` | **6.4ms** | 本机 resolver 缓存命中 |
| ② TCP | `connect - namelookup` | **0.9ms** ⚠ | 就近 Anycast 边缘 |
| ③ TLS 1.3 | `appconnect - connect` | **150ms** | 到边缘的一次真实往返 + 证书验证 |
| ④ 首字节 | `starttransfer - appconnect` | **59ms** | 边缘缓存查询 / 回源 |
| ⑤ 传输 | `total - starttransfer` | **0.2ms** | 8.9KB，一次塞完 |

网络段合计 **≈ 215ms**。剩下的浏览器渲染不在这个命令里，下一节单独说。

注意 ② 那 0.9ms 带个警告符号 —— 它不可能对。这个坑留到第五节单独拆。

## ① DNS：6.4ms 是缓存命中的数字，不是真相

6.4ms 说明 `.pages.dev` 的解析结果已经在本机 resolver 里了。首次访问、清缓存、或者用户的 DNS 服务器没缓存时，这一跳是几十到上百毫秒。

判断 DNS 到底快不快，不能看本机 `dig`：

```bash
dig +short NS blog-err.pages.dev          # 谁负责这个域
dig @1.1.1.1 blog-err.pages.dev A +stats  # 换一个递归，看 Query time
```

`+stats` 里的 `Query time` 才是递归解析的真实耗时。本机 `dig` 命中缓存时，这个值是 0ms，什么都说明不了。

DNS 这条链的完整排查（递归 vs 权威、CNAME 展平、`curl --resolve` 跳过 DNS）在[《一次 DNS 解析失败的完整排查》](/p/dns-debug/)里，这里不重复。

## ② TCP + Anycast：你连的是哪台机器

```bash
curl -sSI --noproxy '*' https://blog-err.pages.dev/ | grep -i cf-ray
# CF-RAY: a675a2036e032428-TPE
```

`-TPE` 是 Cloudflare 台北节点。Anycast 让同一个域名在不同地区解析到不同边缘，我这边落到 TPE。

理论上这一段应该等于我到你之间的往返。实测 0.9ms —— 这个数有问题，原因见第五节。

## ③ TLS：150ms，占了七成

这一跳是整个请求里最贵的一段，也是最多人跳过的一段。

```bash
openssl s_client -connect blog-err.pages.dev:443 \
  -servername blog-err.pages.dev -tls1_3 \
  </dev/null 2>/dev/null | grep -m1 -E 'Protocol|Cipher'
# New, TLSv1.3, Cipher is TLS_AES_256_GCM_SHA384
```

TLS 1.3 的完整握手是 **1-RTT**：客户端的 `ClientHello` 里就带上了 `key_share`，服务端把版本协商、密钥交换、证书、Finished 打包成一个 flight 回过来，客户端收到就能发 HTTP 请求。

所以 150ms ≈ 一到两个真实往返 + 证书链验证的计算时间。**这一段没有优化空间** —— 1-RTT 已经是协议下限，除非走 0-RTT 会话恢复（只适合幂等 GET，而且牺牲前向保密）。

[《一次 HTTPS 握手拆开看》](/p/https-handshake/)里那次实测是 `appconnect=0.143448s`，和今天的 150ms 基本一致。间隔一周多、两次独立测量落在同一个量级，说明这不是噪声，是这条链路的结构性成本。

## ④ 首字节前那 59ms：边缘在干什么

TLS 握手完成之后、第一个字节回来之前，还有 59ms。这一段是边缘节点内部：

1. 用 URL + 请求头拼缓存键，查边缘缓存
2. MISS 或过期 → 回源到 Pages 的构建产物存储
3. 拿到文件，按 `Cache-Control` 决定是否写入边缘缓存
4. 压缩、加响应头、发出去

本站是纯静态：源站没有应用服务器、没有数据库、没有 SSR。所谓「回源」就是从一个对象存储里取一个已经生成好的 `index.html`。这 59ms 里没有一行业务代码在跑。

**这一跳最容易被误解**。`push` 之后短暂看到旧页面，不是边缘缓存坏了，是部署还没传播到你这个节点 —— 详细的分层判断（浏览器缓存 / 边缘缓存 / 部署状态 / 本地产物）在[《CDN 回源拆开看》](/p/cdn-origin/)里，那次踩坑的复盘在[《更新了文章却看不到》](/p/cf-pages-cache-pitfall/)。

## ⑤ 传输：25.6KB 的 HTML 压到 8.9KB

```bash
# 传输字节（gzip 后）
curl -sS --noproxy '*' --compressed -o /dev/null \
  -w '%{size_download}\n' \
  https://blog-err.pages.dev/p/hugo-render-pipeline/
# 8872

# 解压后的实际内容
curl -sS --noproxy '*' -o page.html \
  https://blog-err.pages.dev/p/hugo-render-pipeline/ \
  && stat -c%s page.html
# 25593
```

2.9:1 的压缩比。这个页面 25.6KB 里，正文文字只占一部分，其余是侧栏、相关文章、版权块、评论区骨架——每篇都一样的那套 HTML。

传输本身只花 0.2ms，因为文件小到一个 RTT 能塞完。**当文件小到这个程度，传输时间就不再是瓶颈，请求数才是。** 一个页面拉 20 个小文件，比拉 1 个大文件慢得多，因为每个新文件都可能要新的连接和 TLS。

「请求数才是」这句话我没在这个页面里验证。后来用 CDP 的 `connectionId` 量了一次：同样的 13 个请求，HTTP/2 下占 1 条连接，HTTP/1.1 下占 4 条，每次多出的连接要付 144–169 ms 的 TLS，见[《HTTP/2 在这条链路上省了什么》](/p/http2-single-connection/)。

## 构建：这一跳不在请求路径上，但决定了一切

上面五段都发生在「用户请求时」。但页面能存在，是因为之前有一次构建。

Cloudflare Pages 的 git 集成在每次 `push` 后跑一次 Hugo：

```
push → git clone --depth=1 → hugo --gc --minify
  → 上传 383 个文件 → 边缘可用
```

本地同样的命令：

```
real 0m1.290s     383 个文件 / 6.8MB / 134 个 HTML
```

Hugo 把这 1.3 秒花在哪、模板怎么被查找到、`static/` 和 `assets/` 为什么要分开，在[《拆 Hugo 渲染 pipeline》](/p/hugo-render-pipeline/)里；从零搭这套部署的步骤在[《Hugo + Stack + Cloudflare Pages 部署笔记》](/p/hugo-stack-cf-pages/)里。

顺带一个刚踩完的坑：`git clone --depth=1` 不只是「少拉点历史」，它让 `enableGitInfo` 拿到的所有文件修改时间都等于构建时刻，直接把全站 `lastmod` 污染成一个值。修复过程写在 [LASTMOD-DIAGNOSIS.md](https://github.com/Exia-blip/blog/blob/main/LASTMOD-DIAGNOSIS.md)。

## ⑥ ⑦ 浏览器：HTML 到了才刚开始

到这里 215ms 过去了，但屏幕上还是白的。浏览器拿到 25.6KB HTML 之后要做：

```
字节 → 词法分析 → DOM 树 → 遇到 <link rel=stylesheet> 阻塞
                          → CSSOM
                                    ↓
        DOM + CSSOM → Render Tree → Layout → Paint → Composite
```

本站文章页的 `<head>` 只有 **2,863 字节**，里面只有四样东西会触发请求：

```
<link rel=preload  /fonts/inter-latin-400-normal.woff2  23,664B
<link rel=preload  /fonts/inter-latin-700-normal.woff2  ~24KB
<link rel=preload  /fonts/jetbrains-mono-latin-400-normal.woff2
                                                      21,168B
<link rel=stylesheet  /scss/style.min.<hash>.css
                                  60,424B → 10,915B (gzip)
```

三个字体 `preload` 是为了让文字尽早用正确字体绘制，避免 FOUT 造成的视觉跳动；CSS 是**渲染阻塞**资源 —— 它没下载解析完，浏览器不会画第一个像素。

`katex.css`、`katex.min.js` 在 `<body>` 里，带 `defer`，不阻塞首屏绘制。它们每页都会加载，代价写在[《性能账本》](/p/perf-ledger/)里。

`waline.js` 看起来也在 `<body>` 里，但**它包在 `<template id="comments-template">` 里面** —— template 的内容不执行、不发起请求，要等用户同意 functional cookie 后由 `commentsConsent.ts` 用 `cloneNode` 注入。所以它对首屏的字节成本是 0。（这一段原先写的是「没有 `defer`，同步阻塞解析」，是错的；`grep '<script src=...>'` 只看到了标签，没看它包在哪层。修正记录在《性能账本》。）

浏览器什么时候有机会执行这些脚本、`requestAnimationFrame` 又排在什么位置，在[《拆解浏览器事件循环》](/p/browser-event-loop/)里用三组实验量过。

最后一步「合成」发生在 GPU 上：图层被上传为纹理，由合成器拼成一帧。一个 `drawArrays` 怎么走到这一步、fragment shader 在哪个阶段跑，在[《拆 WebGL 渲染管线》](/p/webgl-pipeline/)里；[Raymarching 那篇](/p/repro-shader-raymarching/)是同一个管线的极端用法 —— 一个全屏三角形，每个像素现算。

## 哪些是我能改的

| 环节 | 可控性 | 本站现状 |
|---|---|---|
| DNS 递归速度 | 不可控 | 用平台默认域名 |
| 用户到边缘的 RTT | 不可控 | Anycast 自动就近 |
| TLS 往返次数 | 不可控（1-RTT 是下限） | TLS 1.3 |
| 边缘缓存命中率 | 部分可控 | HTML revalidate、指纹资源长缓存 |
| 请求数 | **完全可控** | 对外零第三方请求，全部自托管 |
| 字节数 | **完全可控** | gzip + 字体子集 + SVG 配图 |
| 阻塞顺序 | **完全可控** | 字体 preload、CSS 单文件、脚本 defer |
| 首屏 LCP 元素 | **完全可控** | 标题文本，不是大图 |

把 1.26MB 的 KaTeX + Waline + 字体从 CDN 搬进自己仓库的代价与收益，在[《把 1.26MB 依赖塞进自己仓库》](/p/self-host-migration/)里算过：多占 180 个产物文件，换来对外零请求。

移动端 Lighthouse 99 分（FCP 1.0s / LCP 2.0s / TBT 30ms / CLS 0）是怎么来的、加一个什么组件会立刻掉分，在[《移动端 Lighthouse 99 分是怎么来的》](/p/lighthouse-mobile/)里。

## 数字怎么读：两处不能当结论

**第一处：那个 0.9ms 的 TCP 握手。**

跨公网到台北不可能 0.9ms。原因是本机挂着 HTTP 代理（`http_proxy` 指向本地端口），即使加了 `--noproxy '*'` 让 curl 直接连，本机网络栈到出网口之间仍有一层本地转发：TCP 握手在本地就被确认了，真实往返被推迟到 TLS 阶段。

证据是 TLS 段的 150ms 明显偏大 —— 一个 1-RTT 握手如果 RTT 真是 0.9ms，这段应该是几毫秒。真实情况是：**本地代理把往返时间从 TCP 段挪进了 TLS 段。**

结论：这两段的绝对值都不可信，但 **TLS + 边缘 = 209ms 这个总账是可信的**，因为它测的是「从本地发出到收到首字节」，中间不管怎么转发都要走完。写文章时用总账和比例，别用单段绝对值。

**第二处：Lighthouse 的 FCP 1.0s 不能和上面的 215ms 相加。**

Lighthouse 跑的是移动端模拟：4× CPU 降速 + Slow 4G 网络节流。它测的根本不是我这条链路的真实速度，而是一个「中低端手机 + 一般网络」的标准化场景。两个数字在不同的坐标系里，相加没有意义。

正确读法：`curl` 的 215ms 说明**网络这一段很正常**；Lighthouse 的 1.0s FCP 说明**在弱设备弱网下也能 1 秒出字**。这两个结论各自成立，合起来才完整。

## 复现清单

```bash
# 五段耗时（做差才是分段）
curl -sS --noproxy '*' -o /dev/null \
  -w 'dns=%{time_namelookup} tcp=%{time_connect} ' \
  -w 'tls=%{time_appconnect} ttfb=%{time_starttransfer} ' \
  -w 'total=%{time_total}\n' \
  https://blog-err.pages.dev/

# 落到哪个边缘节点
curl -sSI --noproxy '*' https://blog-err.pages.dev/ | grep -i cf-ray

# TLS 版本与套件
openssl s_client -connect blog-err.pages.dev:443 \
  -servername blog-err.pages.dev -tls1_3 \
  </dev/null 2>/dev/null | grep -m1 -E 'Protocol|Cipher'

# 传输量 vs 实际内容
curl -sS --noproxy '*' --compressed -o /dev/null \
  -w 'wire=%{size_download}\n' \
  https://blog-err.pages.dev/p/hugo-render-pipeline/
curl -sS --noproxy '*' -o page.html \
  https://blog-err.pages.dev/p/hugo-render-pipeline/ \
  && echo "raw=$(stat -c%s page.html)"

# 关键路径上到底有几个阻塞资源
python -c "
s=open('page.html',encoding='utf-8').read(); h=s.find('</head>')
import re
[print(t[:110]) for t in re.findall(
    r'<(?:link|script)[^>]*>', s[:h])]"
```

## 这条链路的其他文章

- 解析：[DNS 排查](/p/dns-debug/)
- 握手：[TLS 1.3 拆包](/p/https-handshake/) · [HTTP/2 的单连接](/p/http2-single-connection/)
- 缓存分层：[CDN 回源](/p/cdn-origin/) · [缓存踩坑](/p/cf-pages-cache-pitfall/)
- 构建：[Hugo 渲染 pipeline](/p/hugo-render-pipeline/) · [拆 Pages 构建与部署](/p/pages-build-deploy/) · [模板查找顺序](/p/hugo-template-lookup/) · [增量构建账本](/p/hugo-incremental-build/) · [部署笔记](/p/hugo-stack-cf-pages/) · [Pages 额度实测](/p/cf-pages-quota/)
- 资源：[图片管道](/p/hugo-image-pipeline/) · [依赖自托管](/p/self-host-migration/)
- 缓存：[缓存键不是 URL](/p/cache-key/) · [CDN 回源](/p/cdn-origin/) · [缓存踩坑](/p/cf-pages-cache-pitfall/)
- 浏览器：[事件循环](/p/browser-event-loop/) · [WebGL 管线](/p/webgl-pipeline/)
- 复现线：[实验室](/labs/) · [傅里叶级数逼近方波](/p/repro-fourier-series/)
- 性能：[Lighthouse 99 分](/p/lighthouse-mobile/) · [性能账本](/p/perf-ledger/)

## 结论

一次请求在网络上只花 215ms，其中 150ms 是 TLS，59ms 是边缘取文件。真正能被我改动的——请求数、字节数、阻塞顺序——在整条链路上占的比重，比大多数性能文章暗示的要小。

反过来说：**因为改不动网络，所以能改的部分必须改干净**。一个第三方脚本挂上去，省下的 59ms 边缘时间立刻被它吃掉，而且是每次访问都吃。

- 上一篇：[Cloudflare Pages 免费额度实测：一天 37 次部署，离上限还有多远](/p/cf-pages-quota/)
- 下一篇：[这个博客的性能账本：一篇文章页 244 KB，一半花在用不到的东西上](/p/perf-ledger/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
