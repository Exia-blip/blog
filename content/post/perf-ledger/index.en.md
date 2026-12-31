---
title: "这个博客的性能账本：一篇文章页 244 KB，一半花在用不到的东西上"
description: "把散在 lighthouse、自托管、额度、缓存几篇文章里的数字收成一张总表：首页 130 KB / 文章页 243.7 KB / 产物 390 文件 6.40 MB / RSS 486 KB / 构建 850 ms。逐项审完，发现两处真浪费和一处我自己写错的结论。"
date: 2026-12-10T20:40:00+08:00
cover: "/images/00241.0a3fa808.webp"
lastmod: 2026-12-13T00:50:00+08:00
categories:
    - 记录
tags:
    - 性能
    - Lighthouse
    - 缓存
    - Hugo
image: ""
keywords:
    - 性能账本
    - 首屏字节
    - KaTeX 按需加载
    - 字体预加载
    - Cache-Control
    - immutable
pitfalls:
    - "`<template>` 里的 `<script>` 不会执行、也不会发起请求。评论组件的 `waline.js` 就放在 template 里，靠 consent 事件后 `cloneNode` 注入——所以它从来没进过关键路径。我上一篇把它写成「同步阻塞」是错的，`document.querySelectorAll('script')` 也查不到 template 内容。"
    - "`_headers` 里写了 `/assets/*` 就给 `immutable`，但这个站的 Hugo Pipes 产物目录是 `/scss/` 和 `/ts/`，`public/assets/` 根本不存在。这条规则从来没匹配过任何文件，线上带内容哈希的 CSS/JS 全部落到 `/*` 的 `must-revalidate`。规则写对路径比写对策略更重要。"
    - "`must-revalidate` 省的是字节不是往返。实测带 `If-None-Match` 的 304 响应 ttfb 0.185–0.214s，无条件的 200 是 0.205–0.241s——一次 RTT 照付。带内容哈希的文件给 `immutable` 才是 0 往返。"
    - "Lighthouse 的网络请求列表和 HTML 里的 `<script>` 标签数对不上，不一定是漏抓。先看这个 `<script>` 是否在 `<template>` 内、是否由 JS 动态插入，再看是不是被 consent gate 挡了。"
    - "`font-weight: 600` 写了 6 处，但 `@font-face` 只有 400/500/700 三个权重。缺的权重不会报错，浏览器自己挑一个凑——排版对得上，字形可能不是你想要的。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

性能数字最容易变成「我这很好」的自夸。这篇反过来做：把一站的所有开销摊开，逐项问一句「这笔钱该不该花」。

数据全部 2026-12-10 本机实测，命令随文给出，可以复跑。

![一篇文章页 243.7 KB 的字节去向，与去掉按需项后的对比](/img/perf-ledger.svg)

## 记账口径

三个约定先说清楚，否则数字没法比：

| 口径 | 取值 |
|---|---|
| 字节单位 | **gzip 后传输字节**，不是磁盘体积。woff2 本身已压缩，gzip 前后相同 |
| 页面状态 | 冷缓存首次访问，不含 repeat view |
| 测量工具 | `curl -w '%{size_download}'` 取实际传输量；Lighthouse 12 移动端预设取指标 |
| 时间 | 2026-12-10 20:50 前后，同一台机器、同一条网络 |

Lighthouse 的数字受机器负载和网络抖动影响，单次不当结论。下面每个指标跑了两到三次，报的是稳定值。

## 全站总账

```
构建      冷 1597 ms / 热 817–869 ms      Hugo 0.171.2 extended
产物      390 文件   6.40 MB
页面      139 个 HTML（25 篇文章 + 分类/标签/分页/独立页）
自托管    1,323,067 B = 1.26 MB           占产物 19.7%
RSS       497,745 B = 486 KB              篇均 19.4 KB
图片      png 147 个 476.4 KB / svg 20 个
push      12-08: 37 次   12-09: 9 次   12-10: 10 次（含本文）
```

> **后续追踪（2026-12-13）**：上面这张表是 12-10 的历史快照，正文所有推论都基于那组数字，不改。当天文章数 25 篇，现在 42 篇；把同一条命令重跑，现值如下——
>
> ```
> 产物文件   486（12-10: 390）
> 产物体积   11,757,692 B = 11.21 MB（12-10: 6.40 MB）
> RSS        1,019,679 B = 996 KB（12-10: 497,745 B = 486 KB）
> 文章数     42（12-10: 25）   篇均 RSS 24.3 KB（12-10: 19.4 KB）
> HTML 页    198（12-10: 139）
> sitemap    101 条
> 构建       4.17 s（`--cleanDestinationDir`，冷产物；12-10 热构建 850 ms）
> ```
>
> RSS 翻倍是单调增长，不是配置退化：这三天新增 17 篇文章，全文进 RSS，篇均从 19.4 KB 涨到 24.3 KB。按这个斜率，逼近 Cloudflare Pages 单文件 25 MiB 上限要到约 1,070 篇——离现实还远。真要压体积，改 `rss.xml` 模板输出摘要而不是全文，一笔就能砍掉大头。
>
> 复跑命令（本机 Hugo 0.171.2 extended）：
>
> ```
> find public -type f | wc -l
> du -sb public
> stat -c%s public/index.xml
> ls -d content/post/*/ | wc -l
> grep -o '<loc>' public/sitemap.xml | wc -l
> ```
>
> 口径不变：gzip 后传输字节、冷缓存首访、同一台机器。跨日期比较只比趋势，不比绝对值——构建耗时尤其受目录状态和机器负载影响。

构建时间要分冷热：删掉 `public/` 再构建是 1597 ms，不删直接重建是 817–869 ms。写文章时的迭代属于后者，取 **850 ms**。

自托管那 1.26 MB 是 KaTeX 550 KB + Waline 630 KB + 字体 113 KB。三样加起来占产物近两成，而这三样在页面上的实际使用率差异极大——下面会算。

## 首页 130 KB，文章页 244 KB

同一个站，两个页面的开销差 87%：

| 页面 | Lighthouse | FCP | LCP | TBT | CLS | 传输量 | 请求数 |
|---|---|---|---|---|---|---|---|
| 首页 `/` | **100** | 1.0 s | 1.4 s | 20 ms | 0 | **130.0 KB** | 10 |
| 文章页 `/p/url-to-pixel/` | **99** | 1.3 s | 1.4 s | 110 ms | 0 | **243.7 KB** | 17 |

分数只差 1 分，字节差 113.7 KB，TBT 差 5.5 倍。**分数会掩盖账本**，这就是为什么要看字节而不是看分。

文章页 243.7 KB 拆开：

| 分项 | 传输字节 | 占比 | 内容 |
|---|---|---|---|
| 字体 | 114.2 KB | 46.9% | 5 个 woff2 |
| KaTeX | 79.6 KB | 32.7% | `katex.min.js` 74.4 + css 3.4 + auto-render 1.8 |
| CSS + HTML | 27.3 KB | 11.2% | `style.min.<hash>.css` 11.7 + 文档 15.6 |
| 其他 | 22.6 KB | 9.3% | 头像 10.5 + favicon 3.2 + 自研 JS 6.6 + 配图 2.3 |

**约 80% 的字节不是这篇内容。** 内容本身（HTML 15.6 KB）只占 6.4%。

复跑命令：

```bash
CHROME="/c/Program Files/Google/Chrome/Application/chrome.exe"
CHROME_PATH="$CHROME" npx --yes lighthouse@12 \
  "https://blog-err.pages.dev/p/url-to-pixel/" \
  --chrome-flags="--headless=new --no-sandbox --disable-gpu" \
  --output=json --output-path=./lh-perf.json \
  --quiet --only-categories=performance

python -c "
import json
d=json.load(open('lh-perf.json',encoding='utf-8'))
items=d['audits']['network-requests']['details']['items']
for i in sorted(items,key=lambda x:-(x.get('transferSize') or 0)):
    print(f\"{(i.get('transferSize') or 0)/1024:7.1f} KB  \"
          f\"{i['resourceType']:10} {i['url'][-60:]}\")
"
```

## 分项一：字体 114.2 KB，preload 只覆盖了 3 个

5 个 woff2 实际全部下载：

```
inter-latin-400-normal.woff2        23.4 KB   ← 预加载
inter-latin-500-normal.woff2        24.0 KB   ← 未预加载
inter-latin-700-normal.woff2        24.1 KB   ← 预加载
jetbrains-mono-latin-400-normal.woff2 21.0 KB ← 预加载
jetbrains-mono-latin-700-normal.woff2 21.7 KB ← 未预加载
```

`layouts/_partials/head/custom-font.html` 只写了 3 条 `preload`，但 `custom.scss` 里定义了 5 个 `@font-face`。没预加载的那两个由 CSS 触发，浏览器解析完样式才知道要下——正好排在关键路径后半段，是 FCP 的拖尾。

顺带一个没报错的问题：CSS 里 `font-weight: 600` 用了 6 处，可 `@font-face` 只有 400 / 500 / 700。600 没有对应文件，浏览器自己挑一个凑。排版看着没问题，字形不是你指定的那个。

**判断**：字体这项是真成本，但砍法要想清楚。Inter 三档（400/500/700）都在用，硬删会掉字形；能优化的是把 preload 补全 5 条——但那样首屏要并发 5 个字体请求，FCP 未必更好。真要做的是**按内容裁权重**：正文只用 400/700 就给 500 换成 `font-weight: 400`，mono 的 700 只在代码块强调里出现，让代码高亮统一用 400 + 颜色区分。

## 分项二：KaTeX 79.6 KB，25 篇里 2 篇用得上

这是账本里最大的一笔无效支出。

模板 `article/components/math.html` 用 `partialCached` 无条件引入，只要 `params.page.article.math = true`，**每一篇文章页**都会下 KaTeX。实测全站 25 篇文章，正文里出现 `$$` 的只有 2 篇（`hello-world`、`self-host-migration`）。

也就是说 **23 篇每篇白付 79.6 KB**，占该页字节的 32.7%。

而且 KaTeX 的执行成本不只是下载量：

```
bootup-time:  katex.min.js  223.2 ms
mainthread:   Script Evaluation 75.8 ms / Parse & Compile 27.7 ms
```

223 ms 的脚本启动时间，换来对一段不含公式的正文做两次 `renderMathInElement`——`querySelector` 找到元素，扫一遍 `$$` 分隔符，一个都没匹配上。

**判断**：这项该改，改法明确。Hugo 侧可以在文章 front matter 加标记（`math: true`），模板里 `{{ if .Params.math }}` 才引入。或者更省事：只在 `content` 里 regex 命中 `$$` / `\\(` 时引入。代价是模板多一个条件分支，收益是 23/25 的页面少 79.6 KB 和 223 ms 脚本启动。

## 分项三：Waline 0 KB —— 这里我上一篇写错了

上一篇[《从 URL 到像素》](/p/url-to-pixel/)里我写：

> `waline.js`（163KB → 58KB gzip）没有 `defer`，是同步脚本，会阻塞它后面的解析。

**这句是错的。** 刚才翻 HTML 原文才看清：

```html
<template id="comments-template">
  <script src="/waline/waline.js"></script>
  <link href="/waline/waline.css" rel="stylesheet">
  ...
</template>
```

它在 `<template>` 里。template 的内容是惰性的——**不执行、不发起请求**，直到 JS 用 `cloneNode` 把它搬进活动 DOM。

`commentsConsent.ts` 的逻辑：

```ts
const clone = template.content.cloneNode(true) as DocumentFragment;
// 先把 script 换成注释占位
const scripts = prepareDeferredScripts(clone);
container.appendChild(clone);
// 按序创建新 script 并等待 onload
await activateDeferredScripts(scripts);
```

而且整段挂在 consent 事件上：没同意 functional cookie 就不注入。

证据在 Lighthouse 的请求列表里——文章页 17 个请求，**一个 waline 的字都没有**。无头浏览器没有 consent cookie，评论组件压根没被激活。

结论修正：**Waline 对首屏的字节成本是 0**（在没同意 cookie 的前提下），对交互后的成本是 58 KB。之前那个「同步阻塞」的结论，是从 HTML 里 `grep '<script src=/waline/waline.js>'` 得出的，没看它包在哪层。教训是：**标签在不在 ≠ 会不会执行**，`<template>`、`type="text/html"`、consent gate 三层都能让它失效。

## 分项四：CSS 27.3 KB，带哈希的反而没享受到长缓存

`layout/_headers` 里原本有条规则：

```
/assets/*
    Cache-Control: public, max-age=31536000, immutable
```

看上去很对。但实测线上：

```
/assets/style.min.css  ->  404
```

**这个站没有 `/assets/` 目录。** Hugo Pipes 的产物落在 `/scss/style.min.<64位hash>.css` 和 `/ts/main.<hash>.js`，`public/` 下的一级目录是 `scss`、`ts`、`img`、`fonts`、`katex`、`waline`…… `assets` 从来没出现过。这条规则是一句正确的废话，匹配了 0 个文件。

实际生效的是兜底的 `/*` 规则：

| 资源 | 线上 Cache-Control | 该不该 |
|---|---|---|
| `/`、`/p/*/` | `public, max-age=0, must-revalidate` | 对 |
| `/scss/style.min.<hash>.css` | `public, max-age=0, must-revalidate` | **错，带内容哈希** |
| `/ts/main.<hash>.js` | `public, max-age=0, must-revalidate` | **错，带内容哈希** |
| `/ts/cookies.<hash>.js` | `public, max-age=0, must-revalidate` | **错** |
| `/ts/commentsConsent.<hash>.js` | `public, max-age=0, must-revalidate` | **错** |
| `/fonts/*` | `public, max-age=31536000, immutable` | 对 |
| `/katex/*` | `public, max-age=2592000` | 对（文件名不带哈希） |
| `/waline/*` | `public, max-age=2592000` | 对（文件名不带哈希） |
| `/img/*` | `public, max-age=604800` | 对 |

`must-revalidate` 到底贵不贵，实测一下：

```
无条件请求   code=200  size=60424  ttfb=0.205 0.207 0.241
条件请求     code=304  size=0      ttfb=0.185 0.208 0.214
```

304 确实不传内容，**但 ttfb 一点没降**——省的是 60 KB，不是那一次往返。而带哈希的文件给它 `immutable`，浏览器一年内直接读本地副本，**0 次往返**。

这就是 [《Cloudflare Pages 缓存策略踩坑》](/p/cf-pages-cache-pitfall/) 那篇讲的「只有带内容哈希的文件才能 immutable」的另一半：规则写对了语义，路径写错了，等于没写。

**判断**：这项改起来最快，两行的事——把 `/assets/*` 换成 `/scss/*` 和 `/ts/*`，给 `immutable`。唯一要确认的是 `/ts/` 下的 `search.js` 和 `gallery.js` 文件名不带哈希，那两个得单独放行（或者干脆一起给 30 天）。

## 分项五：图片 476 KB，其中 83.6 KB 是一张通用封面

```
png 147 个  476.4 KB
  最大：og-cover.png  83.6 KB   （通用 OG 封面，所有页面共用）
        avatar.png    10.5 KB
        其余 145 个都是 Waline emoji（2.6–5.4 KB 一个）
svg 20 个
```

自有的博客配图 20 个（svg + png），合计 147 KB，全部是矢量或小尺寸，没有一个是拍照大图。这是静态博客的结构性优势——**没有图片优化问题，因为基本没有图片**。

`og-cover.png` 83.6 KB 是所有页面的默认 OG 图，一次抓取、不进首屏，可以放过。真要优化就是转 WebP，省一半，但社交平台的抓取器兼容性还得测，收益不值这个麻烦。

## 额度账：唯一有压力的是构建次数

| 线 | 额度 | 当前 | 用掉 |
|---|---|---|---|
| 构建次数 | 500 / 月 | 12-08: 37 / 12-09: 9 / 12-10: 10 | 峰值单日 7.4% |
| 产物文件 | 20,000 | 390 | 1.95% |
| 单文件 | 25 MiB | 486 KB（RSS） | 1.9% |
| 构建耗时 | 20 分钟 | 0.85 s | 0.07% |

RSS 是唯一单调增长的量：25 篇 486 KB，篇均 19.4 KB，按这个速率到 **1317 篇**才撞 25 MiB 单文件上限。这个数字比[《Cloudflare Pages 免费额度实测》](/p/cf-pages-quota/)里那笔（21 篇 350 KB）又涨了 39%——不是预测，是已经发生的斜率。

**这篇发出来那一刻，它自己也进了 RSS**：构建后实测 `index.xml` 约 **532 KB**、26 篇、篇均 20.5 KB，比写这段之前的 486 KB 多了 46 KB。（精确字节数每改一次措辞就变几十个 B，这里只报 KB 级——自指的数字要留余量。）一篇正文十来 KB 的文章，在 RSS 里占 20 多 KB（全文 + 元信息 + 转义）。记账记到自己头上，这笔也得写。

## 净账：改哪些、省多少、代价是什么

| 改动 | 省 | 代价 | 状态 |
|---|---|---|---|
| KaTeX 按需引入 | **79.6 KB / 32.7%**，脚本启动 223 ms → 0 | 模板加一个条件 + `partialCached` 补 variant | **已改** |
| `/scss/*` `/ts/*` 给 immutable | 每次访问省 1 次 RTT（约 200 ms），字节不减 | 几行 `_headers` | **已改** |
| 字体 preload 补全 5 条 | 不省字节，改善 FCP 拖尾 | 首屏并发 5 个字体请求 | 不做 |
| 字体按内容裁权重 | 45.7 KB / 18.7% | 要改 scss 里的 `font-weight`，字形会变 | 待定 |
| OG 封面转 WebP | 40 KB，不进首屏 | 兼容性要测 | 不做 |
| 删 Waline | 0（本来就没进首屏） | 丢掉评论 | 不做 |

前两项按估算应该到 164.1 KB。实际改完复测：**163.9 KB**，差 0.2 KB。

## 改完之后：复测

前两项 2026-12-10 21:05 落地，push 后线上重新跑一遍同一篇文章页：

| 指标 | 改前 | 改后 | 变化 |
|---|---|---|---|
| Performance | 99 | **100** | +1 |
| 传输量 | 243.7 KB | **163.9 KB** | **-79.8 KB（-32.7%）** |
| 请求数 | 17 | **13** | -4 |
| TBT | 110 ms | **50 ms** | -60 ms |
| FCP / LCP | 1.3 / 1.4 s | 1.4 / 1.4 s | 持平 |
| CLS | 0 | 0 | — |

省下的 79.8 KB 与预算的 79.6 KB 差 0.2 KB，是这三份资源实际 gzip 后的取整差。请求数从 17 降到 13，其中 3 个是 `katex.min.js`、`katex.min.css`、`auto-render.min.js`，第 4 个是 `gallery.js`（0.9 KB）。

`gallery.js` 这一笔是改完 KaTeX 之后顺手发现的：它在 `photoswipe.html` 的 module 顶部被**静态 import**，静态 import 在 module 求值前就要下载解析，不看页面有没有图。而 `shouldLoad` 的判据（`.article-content` 内 `figure` 或 `img.gallery-image`）实测全站 26 篇恒为 false——配图都是无宽高的 SVG，走不到 `render-image.html` 的 figure 包裹分支。那 0.9 KB 每页都下载、一次都没执行。改成 `if` 分支内 `await import` 后不再请求，传输量 163.9 → 163.0 KB。

**后来发现这一步治不了根。** 灯箱不能用的卡点不在 import 写法，在图片根本没进过 `figure`：本站配图全是 `static/img/*.svg`，`helper/image` 对 SVG 拿不到宽高（`reflect.IsImageResourceWithMeta` 为 false），`render-image.html` 里的 `$galleryImage` 恒为 false，于是 `<img>` 既没有 `class="gallery-image"` 也没有 `width/height`；`gallery.ts` 只遍历 `img.gallery-image`，一个都匹配不到，最终 `childSelector: 'figure a.image-link'` 匹配 0 个元素——**PhotoSwipe 初始化成功、监听了一个空集合，点了自然没反应**。

现在改在构建期出结构：`layouts/_markup/render-image.html` 直接产出 `<figure class="gallery-figure"><a class="image-link" data-pswp-width data-pswp-height>`，宽高从 SVG 的 `viewBox` 读（`os.ReadFile` + `findRESubmatch`）。`gallery.ts` 不再被任何模板引用，Hugo Pipes 不产出，那 0.9 KB 连请求都没有；`_headers` 里给 `/ts/gallery.js` 的规则也一并删掉。

代价测了两笔，都是 gzip 后：

| 项 | 字节 | 落在什么时候 |
|---|---|---|
| 每张图多出的 figure/a/宽高标记 | **+61 B**（17 篇取平均） | 加载路径 |
| PhotoSwipe css + lightbox + core | **23,183 B** | **首次点击**，不在加载路径 |

灯箱因此改成首次点击才 `import`：一页只有一张图，为「可能被点一次」在启动时付 23 KB 不划算。实测（CDP 抓 `Network.responseReceived`）：页面加载完成时 photoswipe 相关请求 **0 个**；点第一下后 3 个请求到齐、弹层打开；关掉再点，走 PhotoSwipe 自己的监听，不再有请求。

TBT 从 110 ms 掉到 50 ms，比省的字节更值得记：那 60 ms 不是网络时间，是 `katex.min.js` 解析执行的启动开销——页面里没有公式时，这 223 ms 的脚本纯粹在空转。

### 剩下的 50 ms 不是脚本

有人会接着问：那残余的 50 ms 能不能也按需掉？实测主线程工作量（4× CPU 节流）：

| 分类 | 耗时 | 占比 |
|---|---|---|
| **Style & Layout** | **1172 ms** | **78.3%** |
| Other | 260 ms | 17.4% |
| Rendering | 46 ms | 3.1% |
| **Script Evaluation** | **38 ms** | **2.5%** |
| Parse HTML & CSS | 18 ms | 1.2% |
| Script Parsing & Compilation | 7 ms | 0.5% |

**脚本相关合计 45 ms，占 3.0%。** 4 个 long task 全部归属 document 自身，最长那个 434 ms 起于 1019 ms——是排版，不是某个 JS 文件。

也就是说 TBT 这一项**已经没有脚本可砍了**。想继续降得动排版：966 个 DOM 节点、Stack 主题的 CSS 规则数、以及 5 个字体用 `font-display: swap` 到位后触发的那次全页重排。那属于另一个量级的工程，而 50 ms 本来就远低于 200 ms 的满分线（这一项 Lighthouse 早就给满分了）。

账本的意义也在这：知道这笔钱花在哪，比把它抠到 0 重要。

缓存头线上核对（`curl -sSI`）：

```
/scss/style.min.f38ec....css      public, max-age=31536000, immutable
/ts/main.1ae408....js             public, max-age=31536000, immutable
/ts/cookies.6d3577....js          public, max-age=31536000, immutable
/ts/commentsConsent.7f386....js   public, max-age=31536000, immutable
/ts/search.js                     public, max-age=0, must-revalidate
```

`/ts/gallery.js` 这一行已经删了——模板不再引用它，Hugo Pipes 不再产出这个文件，线上那条规则匹配 0 个文件。

`search.js` 故意没给 immutable——它文件名不带哈希，升级后 URL 不变，给了就是让老访客卡在旧版本。**规则按文件是否有指纹分组，不是按目录分组。**

门控的实现有两个坑，都踩了：

```go
{{ $needMath := or .Params.math (findRE `(?m)^\$\$` .RawContent) }}
{{ if and (or .Params.math .Site.Params.article.math) $needMath }}
    {{ partialCached "article/components/math.html" . .RelPermalink }}
{{ end }}
```

**坑一：`partialCached` 没 variant 会污染全站。** 原来是 `{{ partialCached "article/components/math.html" . }}`，缓存键只有模板名——第一个渲染的页面判断成什么，全站都用那个结果。门控写了等于没写。补上 `.RelPermalink` 才变成按页面缓存。

**坑二：`contains "$$"` 判据太宽。** 第一次写的是 `in .RawContent "$$"`，结果账本这篇、自托管复盘这篇都被判成「有公式」——因为它们正文的行内代码里提到了 `$$` 这个分隔符。26 篇里误判 2 篇。改用 `findRE` 匹配行首的 `$$`（display math 的写法）后，`        renderMathInElement(...)` 那种缩进在代码块里、行内代码夹在句子中间，都不再命中。

最后 26 篇文章页里只有 `hello-world` 一篇真的注入了 KaTeX——它是唯一带 `$$` 公式的。

改完的教训：**按需加载的判据比加载本身更容易出错。** 判宽了白改，判窄了公式不渲染。上线前必须逐页验证「该加载的还在、不该加载的没了」，不能只看总数下降。

但账本的价值不在「能省多少」，在于**知道每一笔花在哪**。这次翻完的结论有两条：

1. **最大的浪费不是自己写的代码，是模板无条件引入的第三方库。** 自己的 JS 一共 6.6 KB，占 2.7%；KaTeX 一项占 32.7%，而 92% 的页面用不到。
2. **缓存规则写对了语义、写错了路径，等于没写。** `/assets/*` 这条规则从建站起就存在，一直没生效，谁也没发现——因为页面照样能开，只是慢了一点点，而那一点点在 Lighthouse 分数上体现不出来。

## 复跑清单

四组命令，改完随时对账：

```bash
# 1. 产物与体积
hugo --gc --minify && find public -type f | wc -l && du -sb public

# 2. 页面真实传输量
curl -sS --noproxy '*' -H "Accept-Encoding: identity" -o /dev/null \
  -w "raw=%{size_download}\n" \
  "https://blog-err.pages.dev/p/url-to-pixel/"
curl -sS --noproxy '*' --compressed -o /dev/null \
  -w "gzip=%{size_download}\n" \
  "https://blog-err.pages.dev/p/url-to-pixel/"

# 3. 缓存头逐条核对（记得看路径对不对，不是策略对不对）
for u in / /scss/ /ts/ /fonts/ /katex/ /waline/; do
  printf "%-12s " "$u"
  curl -sSI --noproxy '*' "https://blog-err.pages.dev$u" \
    | grep -i "^cache-control" | tr -d '\r'
done

# 4. 额度（仓库内脚本）
node scripts/check-quota.mjs .
```

第 3 条要特别注意：`/scss/`、`/ts/` 这类目录级请求在 Pages 上会 404，得换成实际文件路径。**404 不代表规则不存在，只代表路径不存在**——`/assets/*` 就是这么骗过我一年的。

---

这个站现在的状态是：**分数很好看（首页 100 / 文章页 99），账本不好看（一半字节是模板固定成本）**。两者不矛盾——Lighthouse 移动端模拟的是 4× CPU 降速 + Slow 4G，244 KB 在那种带宽下不算事，分数自然高。

但账本才是长期的东西。分数骗得过，字节骗不过。

- 上一篇：[从 URL 到像素：一次请求在我这条链路上发生了什么](/p/url-to-pixel/)
- 下一篇：[curl 的三个假阴性：403、gzip、CDN 传播延迟](/p/curl-false-negatives/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
- 后续：[从阅读进度条到 58 张 OG 图：好看、省流量和收尾连成一条链](/p/og-per-post/)（上文的默认 `og-cover.png` 已换成每篇独立 OG 图，可选 CSS 与文末卡片也一并收尾）
