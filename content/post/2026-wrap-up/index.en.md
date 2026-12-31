---
title: "2026 年度折腾总结"
description: "开站两个月，把一套博客从空壳折腾到自托管统计、评论和 GDPR 的全过程。"
date: 2026-12-02T09:50:00+08:00
cover: "/images/00057.63eaa41f.webp"
categories:
    - 记录
tags:
    - 博客
    - 自托管
image: ""
keywords:
    - 博客
    - 年度总结
pitfalls:
    - "一开始把主题 clone 进仓库而不是用 submodule，升级时只能手动合并。换成 gitlink 之后升级变成一条命令。"
    - "统计和评论分别踩过一次「配了但实际没生效」：统计被 GDPR 绕过，评论被文章 front matter 的 `comments: false` 关掉。"
    - "静态站点最容易被忽略的不是构建，是验证。现在每次改完都跑一遍：curl 取 HTML、浏览器点一遍、API 查一遍。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

2026 年 12 月 8 日开站。到今天为止，这个博客从「能跑起来」变成了「每一块都能自己掌控」。

## 做了什么

**忙活了两天。** 从 Hugo + Stack v4 起步，配置拆成 `config/_default/` 下六个 TOML，按官方文档逐节对齐：全站设置、i18n、菜单、侧栏、页脚、文章、小工具、日期格式、配色、图像处理、OG、GDPR。

**自托管了所有外部依赖。**

| 组件 | 原来 | 现在 |
| --- | --- | --- |
| 字体 | Google Fonts | `static/fonts/` woff2 |
| 数学公式 | jsdelivr CDN | `static/katex/` 0.16.9 |
| 评论客户端 | unpkg | `static/waline/` + 本地 emoji |
| 统计 | 第三方 SaaS | Cloudflare Worker + KV |
| 评论后端 | Giscus | Cloudflare Worker + D1 |

页面加载时对外零请求，这条底线守住了。

**加了三层内容结构。** 简介写的是「记录、拆解、复现」，站内也要成立：分类加了「拆解」，标签组加了「复现」，每篇技术文末尾用模板自动注入统一的「踩坑记录」块。

## 数字

- 文章：9 篇（含这篇）
- 覆盖主题模板：11 个文件
- GitHub 仓库：`Exia-blip/blog`
- 线上：`blog-err.pages.dev`，Cloudflare Pages 全球 CDN
- 构建：Hugo 0.171.2 + dart-sass 1.108.2，`hugo --gc --minify`，本地 0.7 秒

## 最值得记的三件事

**第一，同名覆盖比 fork 主题省心得多。** 站点 `layouts/` 里的文件优先级高于主题，升级主题时只要 diff 这 11 个文件。真要 fork 一份出来，每次上游更新都得手工合并。

**第二，配置写对了不等于功能生效。** 统计 Worker 部署好了，但 GDPR 开启后自建埋点绕过了同意横幅；评论后端通了，但两篇文章的 front matter 里残留 `comments: false`。这两类问题构建时一声不响，只能靠浏览器实际点一遍。

**第三，有一个能自动部署的地方就够了。** push 到 `main` → Cloudflare Pages 构建 → 全球分发，中间没有手动步骤。省下来的时间才够折腾别的东西。

## 2027 年

- 把「拆解」写成系列：Hugo 模板渲染链路、Cloudflare CDN 请求链路
- 复现至少三个东西：一致性哈希已经写了，下一个是寻路算法可视化
- 加一套真实的图片资源，把 `srcset` 从配置变成实际效果
- 性能实测常态化，每次大改前后各跑一次 Lighthouse

先写到这里。明年见。

- 上一篇：[复现一致性哈希：从原理到可运行 demo](/p/repro-consistent-hashing/)
- 下一篇：[一次 HTTPS 握手拆开看：TLS 1.3 到底发了几个包](/p/https-handshake/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 2027 首篇：[从阅读进度条到 58 张 OG 图：好看、省流量和收尾连成一条链](/p/og-per-post/)
- 友链：[友情链接](/links/)
