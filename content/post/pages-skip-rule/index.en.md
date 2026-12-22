---
title: "HEAD 带 skip，整次 push 被吞：Pages 跳过规则实测"
description: "把 `[CF-Pages-Skip]` 加在 CHANGELOG 提交上，结果同一次 push 里的内容提交连 check-run 都没有，线上 sitemap 卡在 86 不动。用 check-runs API 实测六个提交：skip 的作用是 push 级而非 commit 级；GitHub Actions 的 build 只挂 HEAD；补一个空提交才触发 Pages。附省配额的正确提交顺序。"
date: 2026-12-13T00:10:00+08:00
cover: "/images/00057.63eaa41f.webp"
categories:
    - 拆解
tags:
    - Cloudflare
    - 构建
    - 缓存
    - 拆解
image: ""
keywords:
    - CF-Pages-Skip
    - check-runs
    - Pages 配额
    - push 语义
pitfalls:
    - "不要把文档提交和内容提交放进同一次 push 再给文档加 `[CF-Pages-Skip]`——实测 skip 作用于整次 push，内容提交会被一起吞掉。"
    - "check-runs API 只返回挂在某个 SHA 上的检查；同一次 push 的非 HEAD 提交可能 `total=0`，这不代表它没被 push，只代表没有检查挂在它上面。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

> 拆解线新篇：一次"省配额"操作反而把内容压在线下。用 GitHub Checks API 反推出 Pages 的跳过粒度。

Cloudflare Pages 免费版每月 500 次构建。为了省配额，站点约定：纯文档提交在 message 里加 `[CF-Pages-Skip]`，让 Pages 跳过构建。

这条约定有个前提——skip 只作用于带标记的那次提交。实测发现不是。

![六个提交的 check-runs 实测：skip 吞掉整次 push](/img/pages-skip-rule.svg)

## 实测数据

六个提交，逐个查 check-runs：

| 提交 | 角色 | check-runs | Cloudflare Pages |
|---|---|---|---|
| `52d2fa5` | 内容（5 篇 + 4 份 LICENSE） | 0 | 无 |
| `bf60ded` | CHANGELOG，带 skip | 1：`build:success` | **无** |
| `59f14ab` | 补的空提交 | 2：`Cloudflare Pages:success` + `build:success` | 有 |
| `29bfc3f` | LICENSE 修复，正常 | 2 | 有 |
| `8154c0f` | 抓帧修订，正常 | 2 | 有 |
| `c9a7d0b` | CHANGELOG，单独 push 带 skip | 1：`build:success` | 无 |

`52d2fa5` 和 `bf60ded` 是**同一次 push**。HEAD 是 `bf60ded`，带 skip。结果两个提交都没拿到 Pages 检查，`52d2fa5` 连 GitHub Actions 的 `build` 检查都没有。

线上验证：sitemap 条数卡在 86，5 篇新文没上线。补了空提交 `59f14ab` 之后才变成 97。

## 机制推演

三组现象要分开解释：

**1. Pages 是 push 级判断。** 看 HEAD commit message 里有没有 `[CF-Pages-Skip]`，有就跳过整次 push。所以同一次 push 里的 `52d2fa5` 内容再重要也跟着被吞。

**2. `build` 检查只挂 HEAD SHA。** GitHub Checks API 按 commit SHA 索引，`52d2fa5` 的 `total=0` 不是说它没被 push，是说没有检查挂在它上面。`bf60ded` 作为 HEAD 拿到了 `build:success`——Actions 那边是自己跑的，不认 Pages 的 skip 约定。

**3. 空提交能触发。** Pages 只看 push 事件和 HEAD message。`59f14ab` 没带 skip，于是重新跑一次构建，5 篇上线。

查命令：

```
curl -s -H 'Accept: application/vnd.github+json' \
  https://api.github.com/repos/{owner}/{repo}/commits/{sha}/check-runs
```

返回里看 `total_count` 和 `check_runs[].name`。

## 正确的提交顺序

要同时做到"内容上线"和"文档不耗配额"，必须拆成**两次 push**：

```
# 第一次：内容提交，不带 skip
git commit -m "content: 新文章"
git push                        # Pages 构建 1 次

# 第二次：文档提交，带 skip，单独 push
git commit -m "docs: CHANGELOG [CF-Pages-Skip]"
git push                        # Pages 跳过
```

第一次 push 里所有提交都不带 skip，Pages 正常构建。第二次 push 只有文档提交，HEAD 带 skip，Pages 跳过——这次跳过是故意的，CHANGELOG 本来不影响站点输出。

反例就是这次踩的：把两步塞进一次 push，HEAD 带 skip，内容跟着没上线。

## 配额账

这轮五篇上线实际吃了 3 次构建：

| 触发 | 提交 | 结果 |
|---|---|---|
| 内容提交 | `52d2fa5` | 被吞，0 次 |
| 补空提交 | `59f14ab` | 成功，1 次 |
| LICENSE 路径修复 | `29bfc3f` | 成功，1 次 |
| 抓帧修订 | `8154c0f` | 成功，1 次 |

如果按正确顺序提交，`52d2fa5` 那次本来就能直接上线，不需要 `59f14ab`。省一次。

另外 `c9a7d0b` 这种单独 push 的 skip 提交，check-runs 里 `total=1`（只有 Actions 的 build），Pages 那边确实 0 次——说明 skip 生效了，只是要在**单独的 push** 里。

## 验证判据

光看 push 成功不够。上线要查三样：

1. check-runs 里有没有 `Cloudflare Pages:success`。
2. 线上 sitemap 条数有没有变。
3. 页面 md5 和本地产物是否逐字节一致。

这轮第三项这么查：

```
online=$(curl -s https://blog-err.pages.dev/p/{slug}/ | md5sum)
local=$(md5sum public/p/{slug}/index.html)
```

两者前 12 位相同才算闭环。之前两轮都在这步抓到过缓存假阳性——线上返回旧页面但 HTTP 200。

## 这条线的其他文章

- 上一篇：[push 被代理掐断之后](/p/git-data-api/)
- 相关：[拆 Cloudflare Pages 的构建](/p/pages-build-deploy/) · [Cloudflare Pages 免费额度实测](/p/cf-pages-quota/)
- 缓存：[缓存键不是 URL](/p/cache-key/) · [Cloudflare Pages 缓存策略踩坑](/p/cf-pages-cache-pitfall/)
