---
title: "放进 assets 的文件为什么没上线：Hugo 的资源边界与残留坑"
description: "把四份 LICENSE 放进 assets/，线上全部 404；移到 static/ 才进产物。当场做对照实验：同名的探针文件放 assets 不出现在 public，放 static 就出现。再踩一个坑：删掉源文件后 hugo --gc 不会清掉 public 里的残留，必须加 --cleanDestinationDir。"
date: 2026-12-13T00:15:00+08:00
cover: "/images/00247.82ea3f60.webp"
categories:
    - 拆解
tags:
    - Hugo
    - 构建
    - 拆解
image: ""
keywords:
    - assets vs static
    - Hugo Pipes
    - cleanDestinationDir
    - 残留文件
pitfalls:
    - "`hugo --gc` 的 gc 指的是资源处理缓存，不是目标目录清理；删掉源文件后旧产物会留在 public 里，验证时可能把残留当成新构建的结果。"
    - "判断某类文件要不要放 static，看它在模板里有没有被 `resources.Get` 引用：引用了走 Hugo Pipes 处理并输出，没引用就原样躺着，不进产物。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

> 拆解线新篇：一个 404 引出的资源边界问题。不查文档，直接做对照实验——同一个文件分别放两个目录，看产物里有没有。

上一轮给四个依赖补 LICENSE，放进 `assets/photoswipe/` 和 `assets/mermaid/`。本地 `find assets -iname 'LICENSE*'` 能看到文件，线上 curl 两个路径全 404。

![assets 与 static 的对照实验：产物边界与残留](/img/hugo-assets-static.svg)

## 对照实验

同一份内容，换个目录再构建：

```
assets/_probe.txt  -> public/_probe.txt: ABSENT
static/_probe.txt  -> public/_probe.txt: PRESENT
```

构建命令都是：

```
hugo --gc --minify
```

差别只在源文件位置。当前仓库里 `assets/` 有 9 个文件，`static/` 有 227 个——体积几乎全在 static 侧，不是巧合。

## 为什么

两个目录在 Hugo 里是两套机制：

**`assets/`** 走 Hugo Pipes。文件要通过 `resources.Get "path"` 取出来，经过 `minify`、`fingerprint`、`toCSS` 之类处理，再由模板显式输出，才会出现在产物里。没被引用的文件就只是躺在资源目录里，构建器根本不扫它。

这解释了为什么 CSS、JS、SVG 放 assets 没问题——它们在模板里被引用了。LICENSE 没有任何模板引用它，于是被忽略。

**`static/`** 原样拷贝到目标根。`static/fonts/LICENSE-Inter.txt` 直接变成 `public/fonts/LICENSE-Inter.txt`，不需要引用，不经过处理。

修法就是移动位置：

```
git mv assets/photoswipe/LICENSE static/photoswipe/LICENSE
git mv assets/mermaid/LICENSE    static/mermaid/LICENSE
```

同时把文章里写的路径从 `assets/` 改成 `static/`，否则正文和实物对不上。

## 修完之后的产物

线上和本地双重核对，7 份 LICENSE 全部到位：

```
public/fonts/LICENSE-Inter.txt
public/fonts/LICENSE-JetBrainsMono.txt
public/katex/LICENSE
public/mermaid/LICENSE
public/photoswipe/LICENSE
public/waline/emojis/tieba/LICENSE
public/waline/emojis/weibo/LICENSE
```

线上逐条 curl 全 200。之前 404 的两条（`photoswipe/LICENSE`、`mermaid/LICENSE`）也在其中。

## 第二个坑：--gc 不清目标目录

实验做到第三步时出了意外。删掉 `static/_probe.txt` 再构建，expect 产物里没有探针文件，结果：

```
rm static/_probe.txt + hugo --gc -> public/_probe.txt: PRESENT
```

`--gc` 清理的是 Hugo 的资源缓存，不是 `public/` 里的旧文件。源文件没了，产物还在。

加上另一个参数才清掉：

```
hugo --gc --minify --cleanDestinationDir
```

结果：

```
after cleanDestinationDir: ABSENT
```

这个坑的实际影响：本地验证时如果一直用 `--gc`，残留文件会伪装成"构建成功"。比如把 LICENSE 从 assets 移到 static 之后，如果不清目录，`public/` 里可能同时留着某个旧路径的文件，导致 `find public -iname 'LICENSE*'` 的数量对不上真实来源。

本站的构建流程现在加了 `--cleanDestinationDir`。CI 里用这个参数更稳——每次构建从干净目标开始，产物和源文件严格对应。

## 判断规则

要不要放 static，一个问题就够：

> 这个文件在模板里有没有被 `resources.Get` 引用？

- **有**：放 assets，走处理链，可以 fingerprint、minify、生成 srcset。
- **没有**：放 static，原样输出。

LICENSE、robots.txt、favicon、demo 页面、预生成的 SVG——这些没被模板引用的静态文件都归 static。

## 验证判据

文件"在仓库里"和"在线上"是两件事。上线验证至少查两层：

```
# 本地产物
find public -iname 'LICENSE*' | wc -l

# 线上
curl -s -o /dev/null -w '%{http_code}' \
  https://blog-err.pages.dev/photoswipe/LICENSE
```

两个都要过。只查本地会漏掉部署配置问题，只查线上会漏掉本地产物就已经错的场景。

## 这条线的其他文章

- 上一篇：[HEAD 带 skip，整次 push 被吞](/p/pages-skip-rule/)
- 相关：[Hugo 图片处理实战](/p/hugo-image-pipeline/) · [拆 Hugo 渲染 pipeline](/p/hugo-render-pipeline/)
- 出处：[友链与出处：这站用了谁的东西](/p/credits-and-links/) · [三个工具实测](/p/tool-bench/)

---

> **补记（2027-01-01）**：本文提到的 Mermaid 已在后续清理中整体下线——本站自托管的 `mermaid.min.js`（3.5 MB）、`/mermaid/LICENSE`、两层 `data/vendor.yml` 条目、模板加载分支与配置全部移除，起因是全站 0 篇文章使用 `mermaid: true`。上文的体积、许可证、帧数与门控数字均为当时的实测记录，保留原样便于复盘；当前状态以仓库 README 为准。
