---
title: "Hugo + Stack + Cloudflare Pages 部署笔记"
description: "从零搭一套免维护的静态博客，顺带记下踩过的坑"
date: 2026-11-25T20:30:00+08:00
cover: "/images/00247.82ea3f60.webp"
categories:
    - 折腾
tags:
    - Hugo
    - Stack
    - Cloudflare
    - GitHub
image: ""
keywords:
    - Hugo
    - Stack
    - Cloudflare
    - GitHub
pitfalls:
    - "中文摘要变成乱码长度 —— 忘开 `hasCJKLanguage = true`，`.Summary` 按英文单词切。"
    - "子模块没拉下来，构建报 `theme not found` —— 检查 `.gitmodules` 是否提交，主题目录不能是空的。"
    - "`HUGO_VERSION` 没设，Cloudflare 用了旧版 Hugo，v4 主题要求 `>= 0.157`，直接构建失败。"
    - "本地能跑线上白屏 —— `baseURL` 写死成了 localhost。也别用 `$CF_PAGES_URL` 覆盖，那会让 canonical 指向当次预览子域。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

## 为什么是这个组合

- **Hugo** 构建快，单二进制，无运行时依赖。一万篇文章本地构建也是秒级。
- **Stack** 卡片式布局，自带暗色模式、搜索、TOC、KaTeX、Mermaid，开箱可用。
- **Cloudflare Pages** 免费额度够用：每月 500 次构建、无限带宽、全球 CDN、自动 HTTPS、PR 预览。

## Cloudflare Pages 构建配置

在 Cloudflare Dashboard → Workers & Pages → Create → Pages → 连接 Git 仓库。

| 项目 | 值 |
| --- | --- |
| Framework preset | Hugo |
| Build command | `hugo --gc --minify` |
| Build output directory | `public` |
| 环境变量 | `HUGO_VERSION` = `0.171.2` |

关键一条：**别在构建命令里加 `--baseURL $CF_PAGES_URL`**。那个变量是当次部署的预览地址，写进去会让每次构建的 canonical / og:url 都指向预览子域。`baseURL` 只在 `config/_default/hugo.toml` 里维护一份。

## 主题用 submodule 还是模块

主题官方推荐 Hugo Modules，但 Cloudflare 构建环境不一定装 Go。**用 git submodule 最稳**：

```bash
git submodule add -b v4.0.4 \
  https://github.com/CaiJimmy/hugo-theme-stack.git \
  themes/hugo-theme-stack
```

Cloudflare Pages 构建时会自动 `git submodule update --init --recursive`。

## 更新主题

```bash
git submodule update --remote --merge themes/hugo-theme-stack
```

然后本地 `hugo server` 看一眼，没问题再 push。

- 上一篇：[开始写吧](/p/hello-world/)
- 下一篇：[Stack 主题改造：把默认卡片流改成我想要的样](/p/stack-theme-custom/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)

---

> **补记（2027-01-01）**：本文提到的 Mermaid 已在后续清理中整体下线——本站自托管的 `mermaid.min.js`（3.5 MB）、`/mermaid/LICENSE`、两层 `data/vendor.yml` 条目、模板加载分支与配置全部移除，起因是全站 0 篇文章使用 `mermaid: true`。上文的体积、许可证、帧数与门控数字均为当时的实测记录，保留原样便于复盘；当前状态以仓库 README 为准。
