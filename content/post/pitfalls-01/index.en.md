---
title: "踩坑记录 #01：文章改了，线上还是旧的"
description: "文章改了线上还是旧的？按浏览器、CDN、部署、本地产物、源文件五层排查。"
date: 2026-12-08T22:30:00+08:00
cover: "/images/00243.b3a10692.webp"
categories:
    - 记录
tags:
    - Cloudflare
    - 缓存
    - Hugo
image: ""
keywords:
    - Cloudflare
    - 缓存
    - Hugo
pitfalls:
    - "用 taxonomy（分类/标签）页面判断部署是否生效会假阳性：Hugo 即使没有 _index.md 也会自动生成 taxonomy 页，旧版本里本来就有这个页面。"
    - "curl 查归档页如果不带随机参数，拿到的可能是 CDN 缓存的旧产物，会误判「部署没生效」。加 ?v=$(date +%s%N) 绕一次。"
    - "本机挂 HTTP 代理时 curl -I 第一行是「200 Connection Established」，那是代理隧道，不是目标站响应。要 --noproxy '*'。"
    - "CSS 样式改了没生效，可能不是缓存而是 Hugo 的资源缓存没清：删掉 resources/_gen 再重建。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

这是「踩坑记录」栏目第一期。问题很普通：文章改完、push 完，打开线上还是旧内容。

![五层缓存排查图](/img/cache-layers.svg)

## 第一反应是错的

遇到这事，第一反应通常是「CDN 缓存没清」——然后去后台点清除缓存，刷新，还是旧的。这时候你已经浪费了两分钟，因为问题可能在五层里的任何一层。

正确做法是从最近的一层查起。

## 五层排查

**① 浏览器**：Ctrl+Shift+R 硬刷新，或开无痕窗口。DevTools 里勾 Disable cache。如果无痕窗口是新的，问题就在浏览器缓存。

**② CDN**：用命令行绕开浏览器：

```bash
curl -sL "https://blog-err.pages.dev/index.xml?v=$(date +%s%N)" \
  | grep '<pubDate>' | head
curl -sI --noproxy '*' https://blog-err.pages.dev/ \
  | grep -iE 'cf-cache-status|age:|etag'
```

第一条用随机查询参数换一个缓存键，强制回源。第二条看边缘状态。注意那个 `--noproxy '*'`——本机有 HTTP 代理时，`curl -I` 第一行会显示 `HTTP/1.1 200 Connection Established`，那是代理的隧道响应，不是 Cloudflare 的。

**③ Pages 构建**：看部署日志是否成功。push 完 5 秒内就下结论太早，构建加边缘传播需要时间。

**④ 本地产物**：如果改的是样式，可能是 Hugo 的资源缓存没清：

```bash
rm -rf resources/_gen
hugo --gc --minify
```

**⑤ 源头文件**：最容易被跳过的一层。

```bash
git status --short
git log -1 --oneline
```

改动真的提交了吗？真的 push 了吗？本站就出现过本地改了没 commit、盯着线上刷新的情况。

## 一个假阳性陷阱

判断「部署是否生效」要选对指标。本站曾用过「分类页里有没有某篇文章」作为信号，结果一直假阳性——Hugo 对分类和标签这类 taxonomy，即使你没有创建 `_index.md`，也会自动生成列表页。旧版本里本来就有这个页面，你当然能查到文章。

换成 RSS 的 `pubDate` 才可靠：这个字段直接来自文章的 `date`，改动会跟着变。用 `?v=$(date +%s%N)` 绕过 CDN 缓存后 grep 它，看到新日期才是真的生效。

## 顺手把验证做成流程

现在每次改完本站，固定跑一遍：

1. 本地 `hugo --gc --minify` 构建通过
2. `curl` 取产物 HTML，grep 关键字符串
3. 浏览器实际点一遍，尤其 Cookie 同意后的统计和评论
4. 统计 API 查一次计数变化

静态站点最容易被忽略的不是构建，是验证。构建成功只说明没报错，不说明产物是你想要的。

## 结论

「改了没生效」不是缓存一个原因，是五层里任意一层的问题。从浏览器往源站查，每层用对工具，比上来就清缓存快得多。

- 上一篇：[复现 LRU 缓存：容量翻 10 倍，命中率能涨多少](/p/repro-lru-cache/)
- 下一篇：[复现三种限流器：令牌桶、漏桶、固定窗口到底差在哪](/p/repro-rate-limiter/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
