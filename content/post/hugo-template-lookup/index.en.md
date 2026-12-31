---
title: "拆 Hugo 的模板查找顺序：为什么站点根的同名文件会赢"
description: "搭一个最小站点做三组受控实验：删掉站点根模板看它怎么回退到主题、同名的 partial 谁覆盖谁、partialCached 不带 variant 怎么让第一页污染全站。再用本站 22 个覆盖文件和 templateMetrics 的调用次数对上号。"
date: 2026-12-10T23:25:00+08:00
cover: "/images/00057.63eaa41f.webp"
lastmod: 2026-12-10T23:25:00+08:00
categories:
    - 拆解
tags:
    - Hugo
    - 模板
    - 构建
image: ""
keywords:
    - Hugo lookup order
    - partialCached
    - 模板覆盖
    - templateMetrics
    - 缓存污染
pitfalls:
    - "站点根 `layouts/` 的同名模板优先于主题，但**路径必须逐字一致**。放错目录不会报错，只是你的覆盖永远不生效。"
    - "`partialCached` 不带 variant 时，缓存键只有模板名——第一个渲染的页面算出什么，全站都用那个结果。本站踩过一次，门控写了等于没写。"
    - "`--templateMetrics` 里 count=0 的模板是真的没被调用（门控生效），不是构建漏了。本站 mermaid 模板 count=0、math 模板 count=1，正好对应零篇 mermaid 和一篇带公式。"
    - "TOML 顶层键（如 `enableGitInfo`）必须写在第一个 `[table]` 之前。放到 `[outputs]` 后面会静默失效，不报错也不生效。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

改了主题的模板，线上没变化。改了站点根的模板，也没变化。这两种「没变化」是同一个原因吗？不是。前者可能是被覆盖了，后者可能是路径放错了。

![Hugo 模板查找：站点根、主题、block 三层](/img/hugo-template-lookup.svg)

[《拆 Hugo 渲染 pipeline》](/p/hugo-render-pipeline/)把构建拆成五段，第四段只说了一句「Hugo 按 lookup order 找模板」。这篇把那一句拆开——用三组可复跑的受控实验，不用文档里的规则猜测。

## 搭一个最小站点

只放必要文件，五个模板，两篇内容：

```
probe/
├── config.toml            theme = "probe-theme"
├── content/probe.md       title: probe
├── content/probe2.md      title: SECOND-PAGE
├── layouts/
│   ├── _default/baseof.html   partial "which.html"
│   ├── _default/single.html   [SINGLE-SITE]
│   └── _partials/which.html   SITE-PARTIAL
└── themes/probe-theme/layouts/
    ├── _default/single.html   [SINGLE-THEME]
    └── _partials/which.html   THEME-PARTIAL
```

两边同名：`single.html` 和 `which.html` 各有一份，内容用 `[SITE]` / `[THEME]` 标出来源。跑一次构建看输出：

```
[BASEOF:SITE-PARTIAL][BLOCK:[SINGLE-SITE]]
```

两个 SITE 都赢了。这是实验一：**同名模板，站点根优先于主题**。

## 实验一：删掉站点根，看它怎么回退

把站点根的 `single.html` 移走，重新构建：

```
[BASEOF:SITE-PARTIAL][BLOCK:[SINGLE-THEME]]
```

`SINGLE` 变成 THEME，`which` 还是 SITE——因为只删了一个文件，没动另一个。

再把站点根的 `which.html` 也移走：

```
[BASEOF:THEME-PARTIAL][BLOCK:[SINGLE-THEME]]
```

两个都回到主题版本。恢复文件后，又都变回 SITE。

所以查找顺序是逐文件决定的：每个模板名独立走一遍「站点根 → 主题」，找不到就往下走一级，不报错。这解释了那两类「没变化」：

- 改主题模板没变化 → 站点根有同名文件盖住了它
- 改站点根模板没变化 → 路径没和主题内的对上，等于新增了一个没被引用的文件

本站当前有 22 个站点根模板文件，其中 17 个是覆盖（主题内有同名），5 个是新增：

| 类型 | 文件 |
|---|---|
| 覆盖 | `baseof.html`、`rss.xml`、`_markup/render-image.html`、`_partials/article/article.html` 等 17 个 |
| 新增 | `sitemap.xml`、`robots.txt`、`_partials/footer/extra.html`、`_partials/header/custom.html`、`_shortcodes/demo.html` |

覆盖的判断方法很简单，一条命令就能列出来：

```bash
for f in $(find layouts -type f); do
  rel=${f#layouts/}
  [ -f "themes/hugo-theme-stack/layouts/$rel" ] \
    && echo "OVERRIDE  $rel" || echo "NEW  $rel"
done
```

## 实验二：partialCached 的缓存键只有模板名

这是本站真踩过的坑。把最小站点的 `single.html` 换成这个：

```
[P1:{{ partialCached "cached-probe.html" . }}]
[P2:{{ partialCached "cached-probe.html" . }}]
[P3:{{ partialCached "cached-probe.html" . .RelPermalink }}]
```

`cached-probe.html` 里只有 `{{ .Title }}`。两篇内容，`probe` 标题是 `probe`、`probe2` 标题是 `SECOND-PAGE`。构建后看两页输出：

| 页 | P1 | P2 | P3 |
|---|---|---|---|
| `probe` | SECOND-PAGE | SECOND-PAGE | probe |
| `probe2` | SECOND-PAGE | SECOND-PAGE | SECOND-PAGE |

**第一页的 P1/P2 拿到了第二页的标题。** 不带 variant 的 `partialCached` 只按模板名做键，第一个渲染的页面把结果存进去，后面所有页面都用那份——顺序由 Hugo 的页面遍历决定，不是你以为的 URL 顺序。

带 `.RelPermalink` 的 P3 两页各自正确，因为缓存键变成了「模板名 + 页面路径」。

本站的 KaTeX 门控就栽在这一点上。原写法：

```
{{ partialCached "article/components/math.html" . }}
```

第一个渲染的页面判成「不需要公式」，全站都不要——门控等于没写。修法是补 variant：

```
{{ $needMath := or .Params.math
     (findRE `(?m)^\$\$` .RawContent) }}
{{ if and (or .Params.math .Site.Params.article.math)
          $needMath }}
  {{ partialCached "article/components/math.html"
                   . .RelPermalink }}
{{ end }}
```

判据也升级了：不能只看「公式没渲染」，要看**是否需要渲染的页面各自判对了**——该加载的还在、不该加载的没了。修完后跑 `--templateMetrics`，`math.html` 的 count 是 1，全站 125 页里只有一页带公式，对得上。

顺带一条：判据用 `findRE (?m)^\$\$` 而不是 `contains "$$"`。后者会把「行内代码里提到了 `$$` 分隔符」的文章误判成需要公式，本站 28 篇里误判过 2 篇。

## 实验三：block 的 fallback 是另一条链

`baseof.html` 里写的是 `{{ block "main" . }}{{ end }}`。`block` 的行为是：**子模板里 `define "main"` 就覆盖，没 define 就用 block 里的默认内容。**

本站的站点根 `baseof.html` 和主题版本只差一行：`partial "header/custom.html"`。因为站点根版本优先，这一行进了所有页面的 `<body>` 开头——产物里能查到它注入的 `apple-touch-icon`。

而 `single.html` 本站没有站点根版本，直接用主题的。主题的 `single.html` 只定义了三段：

| define 块 | 内容 |
|---|---|
| `main` | 文章正文 + 相关推荐 + 灯箱 + mermaid |
| `body-class` | 按侧栏开关算 class |
| `right-sidebar` | 按 TOC / widget 开关算 |

三段都通过 `block` 塞进 `baseof.html` 的骨架。**所以本站「改了 baseof 就全站生效、改了 single 只影响文章页」不是玄学，是 block 定义的位置决定的。**

## 用 templateMetrics 反查谁真的被调用了

```bash
hugo --gc --minify --templateMetrics --ignoreCache
```

本机输出的表头是 `cumulative / average / maximum / count / template`。几个关键行：

| 模板 | cumulative | count | 说明 |
|---|---:|---:|---|
| `head/head.html` | 3.33 s | 97 | 每页都调 |
| `_default/single.html` | 2.15 s | 31 | 31 篇文章页 |
| `_default/list.html` | 2.61 s | 58 | 分类/标签/归档页 |
| `helper/icon.html` | 1.63 s | 1632 | 每页几十次 |
| `article/components/math.html` | 3.87 ms | 1 | 只有一页需要 |
| `article/components/mermaid.html` | — | **0** | 全站零篇 mermaid |

`count` 是最有用的一列。它能验证门控是不是真的生效——`math.html` 从「每页都调」降到 1 次，`mermaid.html` 降到 0 次，都是可复核的数字，不用看 HTML 猜。

`cumulative` 最高的两个模板都是 head 相关（3.33 s / 3.21 s），因为它们每个页面都要走一遍完整的 meta / OG / 字体 preload。`helper/icon.html` 调用 1632 次但累计只有 1.63 s——单次极快，调用次数多。

**别拿 templateMetrics 的数字当性能结论。** 这是本机构建耗时，不是访客的页面加载时间；`count` 反映结构，`cumulative` 反映构建开销，两者和 Lighthouse 的 TBT 不是一回事。本站的性能账在[《性能账本》](/p/perf-ledger/)里另算。

## 一个会影响查找结果的 TOML 坑

模板找对了，配置没生效，也会表现为「改了没变化」。`enableGitInfo` 这类顶层键必须写在第一个 `[table]` 之前：

```toml
baseURL = "https://blog-err.pages.dev/"
title = "Exia 的博客"
enableGitInfo = true          # 顶层：正确

[params]
  # 从这里开始都是表内键
```

写在 `[outputs]` 后面会变成 `enableGitInfo = ['true']` 这种表内键，Hugo 不报错、不生效。本站的 lastmod 污染问题最初就绕在这里——详见 [lastmod 排查手册](https://github.com/Exia-blip/blog/blob/main/LASTMOD-DIAGNOSIS.md)。

验证只有一条命令：

```bash
hugo config | grep -i '^enablegitinfo'
# 正确：enablegitinfo = true（顶层）
# 错误：出现在 [outputs] 段里，或根本没有
```

## 一张表收口

| 现象 | 先查什么 | 判据 |
|---|---|---|
| 改主题模板没变化 | 站点根有没有同名 | `find layouts` 对路径 |
| 改站点模板没变化 | 路径是否逐字一致 | 上面那条 for 循环列 OVERRIDE/NEW |
| 门控写了没生效 | `partialCached` 有没有 variant | 逐页验，别只看总数 |
| 不知道某模板是否被调用 | `templateMetrics` 的 count | count=0 就是没调 |
| 配置改了没反应 | 顶层键是否在 `[table]` 前 | `hugo config` 看输出位置 |

## 复现清单

```bash
# 1. 列出本站所有覆盖点
for f in $(find layouts -type f); do
  rel=${f#layouts/}
  [ -f "themes/hugo-theme-stack/layouts/$rel" ] \
    && echo "OVERRIDE  $rel" || echo "NEW  $rel"
done

# 2. 看模板调用次数
hugo --gc --minify --templateMetrics --ignoreCache

# 3. 验证顶层配置键的位置
hugo config | grep -iE '^enablegitinfo|^baseurl'
```

最小站点的四组输出（SITE/THEME 的回退、partialCached 污染）在本文实验一、二里逐条列了，照着建五个文件就能复跑。

## 这条线的其他文章

- 构建五段管线：[拆 Hugo 渲染 pipeline](/p/hugo-render-pipeline/)
- 部署时序：[拆 Cloudflare Pages 的构建](/p/pages-build-deploy/)
- 缓存键：[同一个 URL，为什么给出四种答案](/p/cache-key/)
- 门控的字节收益：[这个博客的性能账本](/p/perf-ledger/)
- 整条链路：[从 URL 到像素](/p/url-to-pixel/)

- 上一篇：[缓存键不是 URL：同一个地址为什么给出四种答案](/p/cache-key/)
- 下一篇：[改一个字母，重写 211 个文件：Hugo 的增量构建到底增量在哪](/p/hugo-incremental-build/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)

---

> **补记（2027-01-01）**：本文提到的 Mermaid 已在后续清理中整体下线——本站自托管的 `mermaid.min.js`（3.5 MB）、`/mermaid/LICENSE`、两层 `data/vendor.yml` 条目、模板加载分支与配置全部移除，起因是全站 0 篇文章使用 `mermaid: true`。上文的体积、许可证、帧数与门控数字均为当时的实测记录，保留原样便于复盘；当前状态以仓库 README 为准。
