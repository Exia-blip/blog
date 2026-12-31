---
title: "缓存键不是 URL：同一个地址为什么给出四种答案"
description: "同一份 CSS，裸 URL 和 ?x=1/?x=2 是三个缓存键，identity/gzip/br 又是三种变体，ETag 还分强弱——用一次实测把缓存键、内容协商、浏览器缓存三层拆开。附一个当场翻车：几小时前还返回的 cf-cache-status 和 Age 今晚全消失了。"
date: 2026-12-10T23:15:00+08:00
cover: "/images/00247.82ea3f60.webp"
lastmod: 2026-12-10T23:15:00+08:00
categories:
    - 拆解
tags:
    - 缓存
    - HTTP
    - Cloudflare
    - 性能
image: ""
keywords:
    - 缓存键
    - ETag
    - Accept-Encoding
    - Vary
    - cf-cache-status
pitfalls:
    - "缓存键 ≠ URL。`?x=1` 和裸 URL 是两个键，即使后端返回同一份字节；`Accept-Encoding` 又在每个键下切出 identity/gzip/br 三个变体。"
    - "`ETag` 的 `W/` 前缀不是噪声：无前缀是强校验器（字节完全一致），带 `W/` 是弱校验器（语义等价）。同一个文件的 identity 版本是强 ETag，gzip/br 版本是弱 ETag。"
    - "`cf-cache-status` / `Age` 不是稳定的观测点。本站几小时内从 `HIT Age 5134` 变成所有响应都不返回这两个头——缓存键还在起作用，但可观测性关掉了。"
    - "「加 `?v=1` 拿到 404」不代表源站坏了：查询串换了缓存键，强制回源，源站说这个文件不存在，404 才是真实状态。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

一个 URL，四种答案。这不是服务器抽风，是我把三个不同的东西都叫成了「缓存」。

![一个 URL 拆成缓存键、编码变体、浏览器缓存三层](/img/cache-key.svg)

## 先把实测摆出来

线上一个带内容哈希的 CSS 文件（60856 字节），同一时刻连打七次：

| 请求 | 字节 | ETag | Content-Encoding |
|---|---:|---|---|
| 裸 URL | 60,856 | `"3c7f..."` | — |
| `?x=1` | 60,856 | `"3c7f..."` | — |
| `?x=2` | 60,856 | `"3c7f..."` | — |
| `Accept-Encoding: identity` | 60,856 | `"3c7f..."` | — |
| `Accept-Encoding: gzip` | 10,991 | `W/"3c7f..."` | gzip |
| `Accept-Encoding: br` | 11,659 | `W/"3c7f..."` | br |
| 浏览器默认头 | 11,659 | `W/"3c7f..."` | br |

命令就一条，改参数重跑：

```bash
H=https://blog-err.pages.dev
C=$H/scss/style.min.982ea4cc....css
curl -sS --noproxy '*' -D - -o /tmp/b \
  -H 'Accept-Encoding: gzip' "$C" \
  | grep -iE 'etag|content-encoding|cf-ray'
stat -c%s /tmp/b
```

七个请求，字节和头全不一样或全一样，取决于你改了哪个维度。这三个维度是独立的。

## 第一层：缓存键长什么样

Cloudflare 对静态资源的缓存键，至少包含完整 URL——**包括查询串**。裸 URL、`?x=1`、`?x=2` 是三个键，边缘分别存一份，哪怕内容一字不差。

验证方法不是看状态码，而是看回源：

```bash
# 一个已部署的文件，加随机参数
curl -sS -o /dev/null -w '%{http_code}\n' "$C?v=1"
# 200

# 一个早已删除的旧文件名
curl -sS -o /dev/null -w '%{http_code}\n' \
  "$H/scss/style.min.f38ec581.css"
# 404

curl -sS -o /dev/null -w '%{http_code}\n' \
  "$H/scss/style.min.f38ec581.css?v=1"
# 404（换了键，强制回源，源站确实没有）
```

裸 URL 那个旧文件名今晚测到的是 **404**，而[《curl 的三个假阴性》](/p/curl-false-negatives/)几小时前测的是 **200 + HIT + Age 5134**。同一条命令，两次结果相反——这个变化下一节专门拆。

请求头进不进缓存键，看响应变不变。实测这几个头对字节没有影响：

- `User-Agent`（换成 Mozilla 再打一次，字节和 ETag 不变）
- `Accept-Language`（`ja-JP` 也不变，本站没做内容协商）
- `Cookie`（未登录态，站点不读）

**但 UA 会影响会不会被拦**——[curl 那篇](/p/curl-false-negatives/)里 `Python-urllib/3.13` 命中 WAF 规则拿到 403，小写版本拿到 200。那是 WAF 层，在缓存之前就短路了，和缓存键无关。两个机制叠在一起，才出现「换 UA 结果不同」这种看起来像缓存的现象。

## 第二层：同一个键下的内容协商

缓存键相同，不代表字节相同。`Accept-Encoding` 把每个键下面又切成几个变体：

| 编码 | 字节 | 相对 identity | ETag |
|---|---:|---:|---|
| identity | 60,856 | 基准 | `"3c7f..."` |
| gzip | 10,991 | −81.9% | `W/"3c7f..."` |
| br | 11,659 | −80.8% | `W/"3c7f..."` |

**br 比 gzip 大 6.1%**。这条反直觉——Cloudflare 对静态资源给的 brotli 级别比 gzip 低，小文件上 gzip -9 能赢。浏览器发 `Accept-Encoding: gzip, br`，服务端优先选 br，访客拿到的是稍大的那个。

这个差异在报告字节数时会骗人。拿 identity 的 60,856 去和 DevTools 的 transfer size 比，会得出「页面比 DevTools 大五倍」的结论，然后去找一个不存在的 bug。**报字节必须带编码。**

真正的协变信号是 `Vary`。本站的 CSS 响应里没有 `Vary: Accept-Encoding`，但 Cloudflare 在边缘替我们做了内容协商——`ETag` 从强变弱（`W/` 前缀）就是证据：

- `"3c7f..."` 强校验器：字节级完全一致，可以用于 Range 请求
- `W/"3c7f..."` 弱校验器：语义等价，只适合比较「内容变没变」

同一份源文件，压缩之后的字节当然和原文不同，所以 ETag 必须降级成弱的。这是 HTTP 规范的要求，不是 Cloudflare 的实现细节。

## 第三层：浏览器缓存与边缘缓存是两套

`Cache-Control` 写给浏览器，边缘有自己的策略。本站的 `static/_headers` 分了两组：

```
/scss/*        max-age=31536000, immutable   # 文件名带内容哈希
/ts/main.*     max-age=31536000, immutable
/mermaid/*     max-age=31536000, immutable
/photoswipe/*  max-age=31536000, immutable
/*             max-age=0, must-revalidate    # HTML，兜底
```

`immutable` 的含义是「这个文件的内容永远不会变，别来问我」。它成立的**前提**是文件名带内容哈希——内容一变，文件名就变，浏览器会当成一个全新 URL 去请求。如果给不带哈希的文件（比如 `/ts/search.js`）设 `immutable`，升级后老访客会卡在旧文件一年。

边缘这一层，HTML 走 `must-revalidate`，每次都要回源确认；带哈希的资源走长缓存。两层策略不同，所以「浏览器 cache 里有、边缘没有」和「边缘有、浏览器没有」都可能出现。

[《CDN 回源拆开看》](/p/cdn-origin/)里那张三层缓存表讲的就是这个分工，这里补的是**每层的键不一样**：浏览器按 URL + `Vary` 里的头存，边缘按 URL（含查询串）存，Hugo 产物按文件名里的哈希做版本。

## 当场翻车：观测窗口消失了

写这篇之前两个小时，[curl 那篇](/p/curl-false-negatives/)刚记下这条实测：

```
HTTP/1.1 200 OK
Content-Length: 60424
CF-Cache-Status: HIT
Age: 5134
```

今晚复测，把能想到的路径全打了一遍：

| 路径 | `cf-cache-status` | `Age` | `CF-RAY` |
|---|---|---|---|
| `/` | 无 | 无 | 有 |
| `/index.xml` | 无 | 无 | 有 |
| `/img/og-cover.png` | 无 | 无 | 有 |
| `/scss/style.min.982e...css` | 无 | 无 | 有 |
| 上述路径 + 浏览器完整头 | 无 | 无 | 有 |

**全部消失。** 不是某个路径特殊，也不是请求方式的问题——换 UA、换 `Accept`、换编码、GET 换 HEAD、带不带 `--noproxy '*'`，都测过。

能确定的：

- 缓存键还在起作用（`?x=1` 是独立的键，换键就回源）
- `Cache-Control` / `ETag` / `CF-RAY` 都还在
- 「这次命中没命中」这个观测点没了

不能确定的：是 Cloudflare 改了响应策略，还是这次部署换了项目配置，还是节点灰度。**没有证据就不写原因**。能写的是处置：判据不能只依赖一个头，得有备用方案。

备用方案是拿「策略不同的文件类型」交叉验证：

```bash
# HTML 是 must-revalidate，永远回源
curl -sS --noproxy '*' -D - -o /dev/null "$H/" \
  | grep -iE 'cache-control|cf-ray'

# 带哈希的 CSS 是 immutable，可以长缓存
curl -sS --noproxy '*' -D - -o /dev/null "$C" \
  | grep -iE 'cache-control|etag|cf-ray'
```

两次请求时间接近、CF-RAY 前缀相同（同一区域节点），但 `Cache-Control` 不同——这能间接说明边缘在按路径应用不同策略。至于「这次到底命中没命中」，现在没有直接判据，就得承认测不到。

## 三层的分工，一张表收口

| 层 | 键 | 失效方式 | 本站策略 |
|---|---|---|---|
| 浏览器 | URL + `Vary` 头 | `max-age` 到期 / 用户刷新 | HTML `must-revalidate`；带哈希资源一年 |
| 边缘 | URL（含查询串）+ 编码变体 | 部署自动清除 / TTL | HTML 回源确认；静态资源长缓存 |
| 源站 | 文件名（内容哈希） | 新部署覆盖 | 内容变 → 文件名变 → 所有层的旧键自动失效 |

最后一行是最省事的设计：**用文件名做版本号，就不用手动清任何一层的缓存。** 改了 CSS 内容，Hugo 生成新哈希文件名，HTML 引用新名字，浏览器和边缘都把它当新资源。旧文件留在边缘直到 TTL 到期，但没人再引用它。

[《拆 Hugo 渲染 pipeline》](/p/hugo-render-pipeline/)里讲过 `resources.Get | fingerprint` 怎么产出这个哈希文件名；[《从 URL 到像素》](/p/url-to-pixel/)里算的是这些请求在整条链路上的字节账。

## 复现清单

```bash
H=https://blog-err.pages.dev
A=982ea4cc3157ddfa4510fa89835a3b2c469cf86f
B=f4cc617a6b2deefa58e570ea
C=$H/scss/style.min.$A$B.css

# 1. 三个查询串键
for q in '' '?x=1' '?x=2'; do
  curl -sS --noproxy '*' -o /dev/null \
    -w "$q -> %{size_download} B\n" "$C$q"
done

# 2. 三种编码变体
for e in identity gzip br; do
  printf '%-9s ' "$e"
  curl -sS --noproxy '*' -H "Accept-Encoding: $e" \
    -D - -o /tmp/b "$C" \
    | grep -iE 'etag|content-encoding' | tr -d '\r'
  stat -c 'bytes=%s' /tmp/b
done

# 3. 观测头还在不在（可能会变）
curl -sS --noproxy '*' -D - -o /dev/null "$H/" \
  | grep -iE 'cache-control|cf-cache|age:|cf-ray'
```

## 这条线的其他文章

- 观测判据：[curl 的三个假阴性](/p/curl-false-negatives/) · [一次代码块审计跑了四轮](/p/audit-log/)
- 缓存分层：[Cloudflare Pages 缓存踩坑](/p/cf-pages-cache-pitfall/) · [CDN 回源](/p/cdn-origin/)
- 部署时序：[拆 Cloudflare Pages 的构建](/p/pages-build-deploy/)
- 字节账：[这个博客的性能账本](/p/perf-ledger/)
- 整条链路：[从 URL 到像素](/p/url-to-pixel/)

- 上一篇：[拆 Cloudflare Pages 的构建：一次 push 到线上可见，中间隔了什么](/p/pages-build-deploy/)
- 下一篇：[拆 Hugo 的模板查找顺序：为什么站点根的同名文件会赢](/p/hugo-template-lookup/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)

---

> **补记（2027-01-01）**：本文提到的 Mermaid 已在后续清理中整体下线——本站自托管的 `mermaid.min.js`（3.5 MB）、`/mermaid/LICENSE`、两层 `data/vendor.yml` 条目、模板加载分支与配置全部移除，起因是全站 0 篇文章使用 `mermaid: true`。上文的体积、许可证、帧数与门控数字均为当时的实测记录，保留原样便于复盘；当前状态以仓库 README 为准。
