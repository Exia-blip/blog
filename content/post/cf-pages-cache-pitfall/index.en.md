---
title: "Cloudflare Pages 缓存策略踩坑：更新了文章却看不到"
description: "push 完 Pages 显示部署成功，浏览器里还是旧文章。按三层缓存定位，别一上来就清缓存。"
date: 2026-11-29T19:30:00+08:00
cover: "/images/00241.0a3fa808.webp"
categories:
    - 拆解
tags:
    - Cloudflare
    - 缓存
    - HTTP
image: ""
keywords:
    - Cloudflare
    - 缓存
    - HTTP
pitfalls:
    - "在构建命令里加 `--baseURL $CF_PAGES_URL` 会让每次部署的 canonical / og:url 指向当次预览子域。域名只在 `hugo.toml` 里维护一份。"
    - "HTML 千万别设长缓存。静态资源可以 `immutable`，HTML 一旦被 CDN 记住，清缓存前所有访客都看不到新文章。"
    - "`curl -I` 看的是 CDN 缓存状态，浏览器 DevTools 的 `from disk cache` 是另一层。两处都要查。"
    - "Pages 的部署成功只代表产物上传完，不代表边缘节点全部刷新完。别在 push 后 5 秒内就断定缓存有问题。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

「部署成功」和「访客看到新版」不是一回事。这篇记一次完整的排查：push 之后 Cloudflare Pages 显示构建通过，但手机上刷新还是旧文章。

## 三层缓存，先定位再动手

| 层 |  symptom | 怎么看 |
| --- | --- | --- |
| 浏览器 | 别人看到了新版，自己没有 | DevTools → Network → Size 列显示 `from disk cache` |
| Cloudflare CDN | 所有人都是旧的 | `curl -I https://site/` 看 `cf-cache-status` 和 `age` |
| Pages 构建 | HTML 里根本没有新内容 | `curl -s https://site/ \| grep 新标题` |

第一步永远是拿 HTML 原文。如果线上 HTML 已经有新标题，问题在缓存；如果没有，问题在构建（分支、命令、提交）。

```bash
# 绕过浏览器和 CDN，看源站到底构建了什么
curl -s "https://blog-err.pages.dev/?v=$(date +%s)" \
  | grep -o '<title>[^<]*'
```

加随机查询参数是为了绕过 CDN 缓存键——如果带参数的请求是新内容、不带参数的是旧内容，结论就是 CDN 缓存。

## 读响应头

```bash
curl -sI https://blog-err.pages.dev/ \
  | grep -iE 'cache-control|cf-cache-status|etag|age'
```

- `cf-cache-status: HIT` + 很大的 `age`：边缘节点存着旧副本
- `cf-cache-status: MISS` 但内容旧：回源拿到的是旧产物，去查 Pages 构建日志
- `cache-control: public, max-age=31536000` 出现在 HTML 上：配置写错了

## `_headers` 的正确分层

静态站点的缓存规则放在 `static/_headers`：

```text
/*.js
  Cache-Control: public, max-age=31536000, immutable

/*.css
  Cache-Control: public, max-age=31536000, immutable

/index.html
  Cache-Control: public, max-age=0, must-revalidate

/*
  Cache-Control: public, max-age=3600
```

关键：**只有带内容哈希的文件才能 `immutable`**。Hugo Pipes 生成的 `/ts/cookies.<hash>.js` 每次内容变化文件名都变，可以放心缓存一年；`index.html` 文件名永远不变，只能 `must-revalidate`。

## 构建侧的两个坑

**`baseURL` 别用环境变量覆盖。** Cloudflare 的 `$CF_PAGES_URL` 是当次部署的预览地址，写进构建命令会让 canonical 和 og:url 指向预览域名。正确做法是在 `config/_default/hugo.toml` 里写死生产域名：

```toml
baseURL = "https://blog-err.pages.dev/"
```

构建命令只有 `hugo --gc --minify`。

**子模块要真的拉下来。** Pages 会自动 `git submodule update --init --recursive`，前提是 `.gitmodules` 已提交、主题目录的 gitlink 存在。否则构建日志里会出现 `theme not found`。

## 验证顺序

1. `curl` 带随机参数取 HTML → 确认构建产物对不对
2. `curl -I` 看 `cf-cache-status` → 确认是不是 CDN 缓存
3. DevTools 禁用缓存刷新 → 确认是不是浏览器缓存
4. 以上都正常但用户还看到旧的 → 检查是否有 Service Worker 缓存了 HTML

按这个顺序走，不用盲清缓存。实践里九成问题停在第 1 步——所谓「缓存问题」其实是 push 到了别的分支。

- 上一篇：[给博客做性能优化：移动端 Lighthouse 99 分是怎么来的](/p/lighthouse-mobile/)
- 下一篇：[一次 DNS 解析失败的完整排查](/p/dns-debug/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
