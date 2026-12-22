---
title: "拆 Hugo 渲染 pipeline：一个 Markdown 怎么变成 index.html"
description: "从 config、content 到模板查找和资源管道，用 debug 日志拆开 Hugo 把 Markdown 变成 HTML 的全过程。"
date: 2026-12-04T22:00:00+08:00
cover: "/images/00243.b3a10692.webp"
lastmod: 2026-12-11T00:45:00+08:00
categories:
    - 拆解
tags:
    - Hugo
    - 模板
image: ""
keywords:
    - Hugo
    - 模板
    - 构建
pitfalls:
    - "enableGitInfo 必须写在第一个 [table] 之前，放到 [outputs] 后面会静默失效，lastmod 一直是文件 mtime。"
    - "static/ 里的文件是原样拷贝，resources.Get 只认 assets/。图片要进 Pipes 就必须放 assets/。"
    - "站点根 layouts/ 的同名模板会覆盖主题，路径必须和主题内完全一致；放错目录主题升级时不会报错，只是你的覆盖永远不生效。"
    - "hugo --logLevel debug 里能看到弃用告警。主题用 .Params.description 的写法在 Hugo 0.169+ 已弃用，应该改用 .Description。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

一个 `content/post/xxx/index.md` 是怎么变成 `public/p/xxx/index.html` 的？把管线拆开，以后调模板就不会靠猜。

![Hugo 渲染流水线](/img/hugo-pipeline.svg)

## 跑一遍看阶段

```bash
hugo --logLevel debug --gc --minify
# INFO  build: step process substep collect files 16
#       files_total 16 pagesources_total 0 resourcesources_total
# INFO  static: syncing static files to \ duration 45.8ms
# DEBUG Set expanded permalink path for page
#       post\dns-debug\index.md to "/p/dns-debug"
# INFO  build: step assemble duration 258.8ms
```

这台机器上 16 个页面源、258ms 完成 assemble。日志里的 `process → static sync → assemble → render` 就是管线的骨架。

## 五段管线

**1. 加载配置**：`config/_default/{hugo,params,menu,languages,markup,related}.toml` 按目录合并。注意 TOML 顶层键（比如 `enableGitInfo`）必须出现在第一个 `[table]` 之前，否则会被当成表内键，Hugo 也不报错——这是本站踩过的最隐蔽的坑。

**2. 收集页面**：扫描 `content/`，解析 front matter，生成 Page 对象。`date`、`categories`、`tags`、`draft`、`comments` 这些字段在这里变成 `.Params`。`resourcesources_total 0` 是因为本站图片都放 `static/`，没走资源管道。

**3. 建立索引**：taxonomy（分类/标签）、归档按年月分组、permalink 展开。日志里的 `Set expanded permalink path` 就是这一步。permalink 由 `hugo.toml` 的 `[permalinks]` 决定，本站用 `:contentbasename` 而不是 `:slug`——后者会把中文标题转成百分号编码的 URL。

**4. 查模板并渲染**：Hugo 按 lookup order 找模板。文章页从 `layouts/_default/single.html` 开始，它 `block` 了 `baseof.html`，里面再 `partial` 出侧栏、页眉、文章组件。站点根 `layouts/` 优先级高于 `themes/hugo-theme-stack/layouts/`，本站的覆盖点：

| 覆盖文件 | 作用 |
|---|---|
| `layouts/baseof.html` | 顶部公告条钩子 |
| `layouts/_partials/article/article.html` | 文末注入「踩坑记录」块 |
| `layouts/_partials/head/custom.html` | 统计脚本 + Cookie consent 门控 |
| `layouts/_partials/footer/extra.html` | 页脚统计与导航 |
| `layouts/rss.xml` / `sitemap.xml` | 中文日期格式 |

**5. Hugo Pipes 与输出**：SCSS 经 dart-sass 编译成 CSS，JS 经 esbuild 打包，图片经 `resources.Get` 处理（需要 `assets/`）。最后写 `public/`，同时生成 `index.xml`、`sitemap.xml`、`archives/` 等派生页面。

## 从日志里读健康度

`--logLevel debug` 不只用来看阶段，还能看到告警。本站当前有两类：

- 主题模板用 `.Params.description` 取简介，Hugo 0.169 起弃用，应改用 `.Description`。不影响构建，但升级到未来版本会失效。
- `data/external.toml` 里的 `Cactus`、`PhotoSwipe` 被更高优先级的数据覆盖——这是有意为之，本站用本地 KaTeX 替换了 CDN 段。

这类信息在默认日志级别下是看不到的。调试模板问题时，先加 `--logLevel debug` 跑一遍，比翻文档快。

## 为什么这个顺序重要

改了 `params.toml` 没生效？先看是不是写在表里了。改了模板没生效？先看覆盖路径是不是和主题内一致。改了样式没生效？先看图片和 SCSS 是不是放在了 Pipes 能拿到的目录。管线拆清楚之后，这些问题都能定位到具体一段。

这里只拆到「Hugo 按 lookup order 找模板」为止。同名模板谁覆盖谁、`partialCached` 怎么按页面缓存，另开一篇：[《拆 Hugo 的模板查找顺序》](/p/hugo-template-lookup/)。

再往上一层是「这次构建到底重做了什么」：425 个产物里 211 个每次都被重写，改一句正文只有 10 个字节真变——见[《改一个字母，重写 211 个文件》](/p/hugo-incremental-build/)。

---

> 这一跳在整条链路里的位置，见[《从 URL 到像素：一次请求在我这条链路上发生了什么》](/p/url-to-pixel/)。

- 上一篇：[一次 HTTPS 握手拆开看：TLS 1.3 到底发了几个包](/p/https-handshake/)
- 下一篇：[CDN 回源拆开看：一个请求穿过几层缓存](/p/cdn-origin/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
