---
title: "友链与出处：这站用了谁的东西，哪些没附许可证"
description: "把仓库里的第三方依赖逐个点名：版本、体积、许可证文件在不在。盘点时发现字体、PhotoSwipe、Mermaid 三类只放了压缩产物没附 LICENSE，当场从上游补齐。顺带记一个坑——从 waline.js 里 grep 到的 0.7.0 是 marked 的弃用提示，不是 Waline 版本。"
date: 2026-12-12T00:20:00+08:00
cover: "/images/00057.63eaa41f.webp"
categories:
    - 记录
tags:
    - 折腾
    - 自托管
    - 开源
image: ""
keywords:
    - 友链
    - 出处
    - LICENSE
    - 开源许可证
pitfalls:
    - "从 `waline.js` 里 grep `version` 命中的 `0.7.0` 其实是 marked 库的弃用警告文本（'marked(): ... since version 0.7.0'），不是 Waline 的版本号。判断版本必须看导出的 `e.version=` 赋值或构建元数据，不能抓第一个像版本号的字符串。"
    - "自托管时只把压缩后的 JS/CSS 搬进仓库，没搬上游的 LICENSE——文件能用，但许可证文本缺失。这次盘点才发现 photoswipe、mermaid、字体三类都有这个问题。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

> 第五线「轻量款」第四篇。《友链与出处》——站上声明了 CC BY-NC-SA，那我用了谁的东西、有没有按人家的 licence 把文本带上？这篇把账摊开。发现三类依赖缺许可证，写的过程中当场补齐了。

## 依赖清单

全部从仓库当场 `du` / `grep` 出来：

| 依赖 | 版本 | 目录/文件体积 | 仓库内 LICENSE |
|---|---|---:|---|
| Hugo Theme Stack | v4.0.4 | 整个 themes 目录 | ✅ GPL-3.0 |
| KaTeX | 0.16.9 | 612 KB | ✅ MIT |
| Waline 客户端 | v2（导出版本待核） | 184 KB（js+css） | ✅ GPL-2.0（`comments/LICENSE`） |
| Waline emoji（weibo/tieba） | — | 896 KB 目录内 | ✅ GPL-3.0（各带一份） |
| PhotoSwipe | 5.4.4 | 84 KB | ✅ MIT（盘点时补） |
| Mermaid | 11.17.2 | 3.5 MB | ✅ MIT（盘点时补） |
| Inter 字体 | — | 74 KB | ✅ SIL OFL（盘点时补） |
| JetBrains Mono 字体 | — | 50 KB | ✅ SIL OFL（盘点时补） |

![七类依赖：四类原本就附许可证，三类在盘点中补齐](/img/credits-and-links.svg)

## 四类附了许可证

`find . -maxdepth 5 -iname 'LICENSE*' | grep -v node_modules` 列出 9 个文件，归属四类：

```
themes/hugo-theme-stack/LICENSE     GPL-3.0
static/katex/LICENSE                MIT (Khan Academy)
static/waline/emojis/tieba/LICENSE  GPL-3.0
static/waline/emojis/weibo/LICENSE  GPL-3.0
comments/LICENSE                    GPL-2.0
```

KaTeX 的 MIT 文本头部写明 `Copyright (c) 2013-2020 Khan Academy and other contributors`——这类短许可证直接随包带，没问题。

Stack 主题是 GPL-3.0，本站文字用 CC BY-NC-SA 4.0，两者不冲突：主题代码的许可证约束的是主题代码本身，本站文章内容走另一套。主题自带的 `demo/` 目录里也有一份 LICENSE，说明作者把许可证铺到了每个分发单元。这点值得学。

## 三类没附：发现了，当场补

PhotoSwipe、Mermaid、字体，仓库里原本只有文件，没有许可证文本：

```
assets/photoswipe/  photoswipe.esm.min.js 5.4.4
                    photoswipe-lightbox.esm.min.js
                    photoswipe.css
assets/mermaid/     mermaid.min.js 11.17.2
static/fonts/       inter-*.woff2 ×3
                    jetbrains-mono-*.woff2 ×2
```

自托管那几轮只顾着把 CDN 链接换成本地路径、加内容哈希、配 immutable 缓存头，没想过去上游把 LICENSE 一起拉下来。文件本身能用，但**许可证文本没跟着走**。

这是本次盘点发现的唯一真问题。修法很直接，从各上游仓库拉 LICENSE 放进对应目录：

```
PhotoSwipe  -> static/photoswipe/LICENSE     1,109 B  MIT
Mermaid     -> static/mermaid/LICENSE        1,089 B  MIT
Inter       -> static/fonts/LICENSE-Inter.txt    4,380 B
JetBrains   -> static/fonts/LICENSE-JetBrainsMono.txt
            4,399 B · 两份字体都是 SIL OFL
```

三个坑记一下：

- Inter 的许可证在仓库根目录 `LICENSE.txt`，不在 `docs/` 下——先试 `docs/LICENSE.txt` 拿到 404，换路径才 200。拉文件要看 HTTP 状态码，不能只看写没写成功。
- JetBrains Mono 的上游文件名是 `OFL.txt`，落到本地改成 `LICENSE-JetBrainsMono.txt` 才能和 Inter 那份并存。
- **放 `assets/` 下的 LICENSE 不会进产物。** 第一版把 PhotoSwipe 和 Mermaid 的许可证放进 `assets/photoswipe/`、`assets/mermaid/`，本地 `find public -iname 'LICENSE*'` 只有 5 份——Hugo Pipes 只处理被模板引用的资源，没被引用的 LICENSE 被忽略。移到 `static/` 对应目录后，线上才真能访问到。判断文件是否上线，要看产物目录里有没有，不是看仓库里有没有。

补完后 `find static -iname 'LICENSE*'` 从 5 个变 7 个，加上 `comments/` 与主题目录的，七类依赖全有据可查。这些是静态文件，Hugo 原样拷进产物，不影响页面渲染。

## 版本号的坑：0.7.0 不是 Waline

想给每类依赖标版本，Waline 这行卡住了。文件里 grep 版本串：

```
grep -oE '[0-9]+\.[0-9]+\.[0-9]+' static/waline/waline.js
# -> 0.7.0, 1.2.3, 1.8.7
```

第一反应是"Waline 0.7.0"，但看上下文：

```
marked(): sanitize and sanitizer parameters are
deprecated since version 0.7.0, should not be used ...
```

`0.7.0` 是 **marked**（Markdown 解析器）的弃用提示，Waline 把 marked 打包进去了。再看 Waline 自己导出的赋值：

```
Object.defineProperty(e,"__esModule",{value:!0}),
e.version=e.pageviewCount=e.init=...=void 0;
```

`e.version` 只是被声明，没有紧跟着的字面量赋值。所以从这份压缩产物里没能直接读出 Waline 版本——正文里写"v2"是因为字段名 `nick/mail/link` 符合 v2 协议（[自托管复盘](/p/self-host-migration/)里有对照），这是**从行为推断的**，不是读出来的版本号。

教训：**grep 到的第一个"像版本号"的字符串，大概率是某个被打包进去的依赖的版本**。要定版本，看导出赋值、package.json 或构建元数据。

## 本站自己的声明

`config/_default/params.toml` 第 33 行与 117–119 行：

```
customText = '本站文字按 CC BY-NC-SA 4.0 授权，转载请注明出处。'
default = 'Licensed under [CC BY-NC-SA 4.0](...)'
```

每篇文章页脚都会渲染这段。也就是说，本站内容要求署名 + 非商业 + 相同方式共享；而对上游依赖，我这次才发现三类没把许可证文本带上。**要求别人署名之前，先把别人的署名要求存全**——这是这次盘点最直接的收获。

## 友链

- [Hugo](https://gohugo.io/) —— 站点生成器，0.171.2
- [Hugo Theme Stack](https://github.com/CaiJimmy/hugo-theme-stack) —— 主题，v4.0.4
- [Cloudflare Pages](https://pages.cloudflare.com/) —— 托管与 CDN
- [KaTeX](https://katex.org/) —— 数学渲染，0.16.9
- [PhotoSwipe](https://photoswipe.com/) —— 图片灯箱，5.4.4
- [Mermaid](https://mermaid.js.org/) —— 图表，11.17.2
- [Waline](https://waline.js.org/) —— 评论系统

## 这条线的其他文章

- 上一篇：[读 RFC 9113：CF 回的 SETTINGS 有一条违反规范](/p/reading-rfc9113-settings/)
- 下一篇：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/)
- 上一篇回顾：[自托管迁移复盘](/p/self-host-migration/) · [三个工具实测](/p/tool-bench/)
- 起点：[月度折腾小结](/p/month-review-2026-12/)

---

> **补记（2027-01-01）**：本文提到的 Mermaid 已在后续清理中整体下线——本站自托管的 `mermaid.min.js`（3.5 MB）、`/mermaid/LICENSE`、两层 `data/vendor.yml` 条目、模板加载分支与配置全部移除，起因是全站 0 篇文章使用 `mermaid: true`。上文的体积、许可证、帧数与门控数字均为当时的实测记录，保留原样便于复盘；当前状态以仓库 README 为准。
