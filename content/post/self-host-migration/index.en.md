---
title: "把 1.26MB 依赖塞进自己仓库：KaTeX + Waline 自托管复盘"
description: "从纯 CDN 引用改成全部本地化，产物文件数从 175 涨到 355，其中 180 个是第三方库。记下真实的体积账、五个踩坑，以及为什么给这些资源设 30 天缓存却不给 immutable。"
date: 2026-12-08T14:20:00+08:00
cover: "/images/00241.0a3fa808.webp"
categories:
    - 记录
tags:
    - Hugo
    - 自托管
    - Cloudflare
    - 性能
image: ""
keywords:
    - 自托管
    - CDN 迁移
    - KaTeX
    - Waline
    - Cache-Control
    - 缓存策略
pitfalls:
    - "Waline v2 客户端的字段名是 `nick` / `mail` / `link`，不是 v1 的 `name` / `email` / `url`。`requiredMeta = [\"nick\", \"mail\"]` 写成 `name` 不会报错，只会静默失效——评论框仍要求填昵称，校验逻辑对不上。"
    - "自托管资源文件名不带内容哈希（`katex.min.js` 永远是这个名字），所以不能给 `immutable`。给了就是「升级版本后老访客一年拿旧文件」。要么接受 30 天缓存，要么改文件名带版本号。"
    - "`pageview = false` 必须显式关。Waline 自带的浏览量统计会和自建 analytics Worker 各记一遍，两边数字对不上，还多一次请求。"
    - "KaTeX 的 `renderMathInElement` 要等 `DOMContentLoaded`。直接放在 head 里同步执行会找不到 `.main-article`，公式原样留在页面上变成 `$...$` 文本。"
    - "本地 emoji 包要覆盖主题默认值。Stack 主题默认从 unpkg 拉 weibo emoji，只把文件放本地不会生效，必须在 `emoji = [\"/waline/emojis/weibo\"]` 里显式指向本地路径，否则照样有一次外部请求。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

站刚上线时，KaTeX、Waline、字体全走 CDN。后来全搬进仓库了。这篇不夸自托管多好，只把账算清楚：搬了多少、代价是什么、哪里搬了反而麻烦。

## 迁移前的样子

上线初期的依赖分布：

| 依赖 | 来源 | 引入方式 |
|---|---|---|
| KaTeX JS + CSS | jsDelivr | 主题 `helper/external` 拼 URL |
| KaTeX 字体 | jsDelivr | CSS 里相对路径指回 CDN |
| Waline 客户端 | unpkg | 主题评论模板 `<script src>` |
| Waline emoji | unpkg | 主题默认值 |
| Inter / JetBrains Mono | Google Fonts | `<link>` 预连接 |

一篇带公式、带评论的文章，打开要跨 3 个域拿 6 类资源。任何一个域被墙、被限速、改了路径，页面就残一半。

## 为什么搬

四个理由，按实际权重排：

**1. 版本锁定。** `@latest` 这种东西不该出现在生产页面里。上游发新版，我这边毫无感知地跟着变，出问题不知道该怪谁。搬进仓库等于把版本钉死在 git 里，配合 commit 能追溯。

**2. 请求可控。** CDN 的响应时间不归我管。自托管后全部走同一个源，Cloudflare 边缘缓存命中就是几十毫秒，不受第三方抖动影响。

**3. 离线可用。** 本地 `hugo server` 断网也能正常渲染公式和评论框。写文章时不用连外网。

**4. 隐私与 CSP。** 少三个域，`Referrer-Policy` 和将来的 CSP 都好写。第三方脚本能读到什么、能往哪发，这事想清楚比事后补强。

有一条我**没有**拿来当理由：速度。自托管不一定更快——CDN 有边缘节点就近命中，自建源如果没配好缓存反而更慢。这次迁完首屏确实是快了，但快的原因是把 6 个跨域请求变成 3 个同域请求，不是「本地文件比 CDN 快」。

## 搬了什么：真实体积

![迁移前后请求路径对比：六个跨域资源变成三个同域资源](/img/self-host.svg)

```
static/katex/    24 文件  549 KB
  katex.min.js 272K + fonts 304K + css 24K
static/waline/  151 文件  630 KB
  waline.js 160K + emojis 712K + css 24K
static/fonts/     5 文件  113 KB
  Inter 3 档 + JetBrains Mono 2 档
```

合计 **180 个文件、1.26MB**，全部进 git。

> 这组数字是后来复核时重新数的（迁移当天只核对了「文件在不在、页面能不能渲染」）。所以下面产物 355 文件、21 篇的基线，比迁移当天要大——那之后又写了不少文章。

这组数字放到整个产物里看更刺眼：

| 指标 | 数值 | 自托管占比 |
|---|---|---|
| 产物文件数 | 355 | 180 / 355 = **50.7%** |
| 产物体积 | 5.05 MB | 1.26 MB / 5.05 MB = **25%** |
| 页面数（HTML） | 116 | — |

**一半的产物文件是第三方库。** 这个比例一开始让我有点不适应——自己的博客，一半文件不是我写的。但换个角度：这些文件都是不可变的静态资源，文件数占 Cloudflare Pages 20000 上限的 0.9%，不值得为省这点空间回 CDN。

真正要担心的是**增长**：emoji 包是最容易膨胀的东西。现在只放了 weibo + tieba 两个（149 个文件），如果哪天手滑加了十个 emoji 包，文件数直接上千。这条写进额度体检脚本的监控项了。

## 五个坑

### 1. Waline 的字段名在 v2 换了

`params.toml` 里这行：

```toml
requiredMeta = ["nick", "mail"]   # v2 客户端用 nick/mail/link
```

v1 是 `name` / `email` / `url`，v2 改成了 `nick` / `mail` / `link`。写错**不报错**，只是校验不生效——评论框照样弹「请填写昵称」，但后端拿到的字段是空的。

这类坑的共同特征：配置项拼错、字段名过时，都不会让构建失败，只会让功能静默半残。迁完必须手动走一遍「发一条评论」的完整流程。

### 2. emoji 包必须显式覆盖

文件放进 `static/waline/emojis/weibo/` 只是「存在」，不代表「被引用」。Stack 主题的默认值指向 unpkg：

```toml
emoji = ["/waline/emojis/weibo"]   # 本地包，覆盖主题默认的 unpkg weibo
```

不写这行，网络面板里仍然有一次 `unpkg.com` 请求。自托管自了个寂寞。

判断方法很简单：**打开 DevTools 的 Network，按域名过滤，看还有没有非本站的域。**有就是没迁干净。

### 3. 浏览量会被记两遍

Waline 自带 pageview 统计。我另有一套自建 analytics Worker 记 PV。两个都开着的结果：

- 同一篇文章，Waline 面板显示 12 次浏览，自建统计显示 15 次
- 多一次请求
- 数字对不上，开始怀疑是不是有人刷

```toml
pageview = false   # PV 走自建 analytics Worker，不重复计数
```

一个指标只能有一个数据源。这条适用于所有「平台自带 + 自己埋点」并存的场景。

### 4. KaTeX 的渲染时机

主题的 `math.html` 里：

```js
window.addEventListener("DOMContentLoaded", () => {
    document.querySelectorAll(".main-article, .widget--toc")
        .forEach((el) => {
            renderMathInElement(el, {
                delimiters: [/* $$ $ \( \[ */]
            });
        });
});
```

必须是 `DOMContentLoaded` 之后。同步执行时 `.main-article` 还没解析出来，`querySelector` 返回 null，公式不会被渲染，页面上留着 `$E = mc^2$` 这样的原文。

这个失败模式很隐蔽：不报错，公式「看起来像 Markdown 语法没生效」，容易去查 Hugo 的 `markup` 配置，实际是 JS 跑早了。

### 5. 缓存头漏了一年

这条是**写这篇文章时才发现的**。

`static/_headers` 里原本只有三条规则：

```
/*
    X-Content-Type-Options: nosniff
    ...

/assets/*      Cache-Control: public, max-age=31536000, immutable
/img/*         Cache-Control: public, max-age=604800
/fonts/*       Cache-Control: public, max-age=31536000, immutable
```

`/katex/*` 和 `/waline/*` 没在里面。也就是说 1.26MB 里的大头（1.18MB）走的是 Cloudflare 默认缓存策略，而不是我明确设的长缓存。

补上时又碰到一个真问题：**这些文件能不能给 `immutable`？**

不能。`immutable` 的语义是「这个 URL 的内容永远不会变」，通常配合文件名里的内容哈希（`main.1ae4082d...js`）。但 `katex.min.js` 这个名字是上游给的，升级版本后路径不变、内容变了。给了 `immutable`，浏览器一年内不会回源验证，用户就卡在旧版本上——而且我这边完全看不到异常。

最终选择 30 天、不加 `immutable`：

```
/katex/*
    Cache-Control: public, max-age=2592000

/waline/*
    Cache-Control: public, max-age=2592000
```

30 天是折中：升级延迟最多一个月，日常访问仍然全命中缓存。要彻底解决得在 URL 上加版本号（`/katex/0.16.11/katex.min.js`），那要改模板和目录结构，暂时不值得。

## 代价核算

自托管不是免费午餐，代价清单：

| 代价 | 具体表现 | 严重度 |
|---|---|---|
| 仓库体积 | +1.26MB 进 git，每个 clone 都要拉 | 低 |
| 升级手动 | 上游发版要自己下载、替换、提交 | 中 |
| 缓存策略自己管 | 就是上面第 5 条，漏了一年 | 中 |
| 缓存失效设计 | 文件名不带哈希，升级有延迟 | 中 |
| 构建产物变大 | 355 文件 vs 原来的 175 | 低（额度充足） |

最麻烦的是**升级手动**。CDN 引用 `@latest` 虽然危险，但至少「自动跟着上游走」。自托管后，安全更新要等我想起来。缓解办法是记在 README 的维护清单里，定期看一眼上游 release。

## 什么不该自托管

有一条边界要说清：**Waline 只是客户端搬了，服务端还在 Cloudflare Workers。**

```
serverURL = "https://exia-waline.meitu.workers.dev"
```

评论的存储、鉴权、反垃圾全在 Worker 侧，跑在 D1 上。这部分没法「搬进仓库」——它是运行时，不是静态资源。真要自托管服务端，得自己有台常开的机器，那就从「静态博客」变成「要运维的服务」，性质完全变了。

所以准确的说法是：**静态依赖全自托管，动态服务托管在别人的 serverless 上。**这条分界线不模糊，但容易被「我全自托管了」这句话盖过去。

## 结论

什么情况下值得这么干：

- 站点是纯静态的，依赖就那几个（公式、评论客户端、字体）
- 你在意版本可追溯，不想被上游发版牵着走
- 你有本地开发需求，断网也要能跑

什么情况下不值得：

- 依赖有十几个、经常更新、每个都有复杂的构建流程
- 你没精力管升级（自托管最大的隐性成本是「你得记得住」）
- 团队里没人会看 `_headers` 这种文件（缓存配错比 CDN 慢更常见）

我这边的情况是：依赖少、纯静态、就我一个人维护、断网写文章是刚需。所以搬得值。

但要说清楚，这次迁移真正的收益不在体积、不在速度，在**可控**——六个跨域请求变成三个同域请求，出问题能自己查。剩下的是代价，得认。

- 上一篇：[不用 WebGL，用 CSS 复现一个粒子效果](/p/repro-css-particles/)
- 下一篇：[复现布隆过滤器：把假阳性率调到理论线附近](/p/repro-bloom-filter/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
