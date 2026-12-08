---
title: "Hugo + Stack + Cloudflare Pages 部署笔记"
description: "从零搭一套免维护的静态博客，顺带记下踩过的坑"
date: 2026-12-08
categories:
    - 折腾
tags:
    - Hugo
    - Stack
    - Cloudflare
    - GitHub
image: ""
comments: false
---

## 为什么是这个组合

- **Hugo** 构建快，单二进制，无运行时依赖。一万篇文章本地构建也是秒级。
- **Stack** 卡片式布局，自带暗色模式、搜索、TOC、KaTeX、Mermaid，开箱可用。
- **Cloudflare Pages** 免费额度够用：每月 500 次构建、无限带宽、全球 CDN、自动 HTTPS、PR 预览。

## Cloudflare Pages 构建配置

在 Cloudflare Dashboard → Workers & Pages → Create → Pages → 连接 Git 仓库。

| 项目 | 值 |
| --- | --- |
| Framework preset | Hugo |
| Build command | `hugo --gc --minify --baseURL $CF_PAGES_URL` |
| Build output directory | `public` |
| 环境变量 | `HUGO_VERSION` = `0.171.2` |

关键一条：`--baseURL $CF_PAGES_URL`。否则 pages.dev 域名下的资源路径会指向生产域名。

## 主题用 submodule 还是模块

主题官方推荐 Hugo Modules，但 Cloudflare 构建环境不一定装 Go。**用 git submodule 最稳**：

```bash
git submodule add -b v4.0.4 https://github.com/CaiJimmy/hugo-theme-stack.git themes/hugo-theme-stack
```

Cloudflare Pages 构建时会自动 `git submodule update --init --recursive`。

## 踩过的坑

1. **中文摘要变成乱码长度** —— 忘开 `hasCJKLanguage = true`，`.Summary` 按英文单词切。
2. **子模块没拉下来，构建报 theme not found** —— 检查仓库里 `.gitmodules` 是否提交，主题目录不能是空的。
3. **`HUGO_VERSION` 没设**，Cloudflare 用了旧版 Hugo，v4 主题要求 `>= 0.157`，直接构建失败。
4. **本地能跑线上白屏** —— `baseURL` 写死成了 localhost。

## 更新主题

```bash
git submodule update --remote --merge themes/hugo-theme-stack
```

然后本地 `hugo server` 看一眼，没问题再 push。
