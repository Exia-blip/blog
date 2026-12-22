---
title: "push 被代理掐断之后：用 Git Data API 把提交直接写进远端"
description: "git push 报 CONNECT tunnel failed 502，api.github.com 却正常。实测两条路径：本地提交与 API 创建的提交 tree/parent 完全相同、author 身份和时间不同，SHA 因此不同；rebase 时 Git 直接跳过重复提交。附四步 API 流程与等价性判据。"
date: 2026-12-13T00:05:00+08:00
cover: "/images/00243.b3a10692.webp"
categories:
    - 拆解
tags:
    - Git
    - Cloudflare
    - 网络
    - 拆解
image: ""
keywords:
    - Git Data API
    - CONNECT 502
    - 等价提交
    - rebase
pitfalls:
    - "判断两次提交内容是否相同，比 `git diff` 更硬的判据是 `git rev-parse <sha>^{tree}`——tree 相同就代表工作树快照完全一致，author 和 committer 不参与 tree 计算。"
    - "API 创建的提交默认用 token 所属账号的邮箱和当前时间戳，和本地 noreply 邮箱不同，所以 SHA 必然不同；想要同 SHA 必须逐字节复刻 author/committer 行。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

> 拆解线新篇：一次 push 失败之后的完整绕行。不换网络、不装工具，用 GitHub 自己的 API 把 blob、tree、commit、ref 逐个写上去。

`git push` 报这个：

```
fatal: unable to access 'https://github.com/Exia-blip/blog/':
CONNECT tunnel failed: 502
```

同一时刻 `curl https://api.github.com` 返回 200。也就是说 GitHub 的 HTTPS API 通、git 的 smart HTTP 通道不通。这两条路径走的都是 443，差别在 git 需要先 `CONNECT` 建隧道再跑自己的协议。

![两条提交路径：git push 与 Git Data API](/img/git-data-api.svg)

## 先确认哪条路通

不要猜，逐个试：

```
git push        -> CONNECT tunnel failed 502
api.github.com  -> 200
www.github.com  -> 200（网页可读）
```

结论：写操作可以走 REST API，因为 API 的域名和 git transport 不是同一个入口。GitHub 的 Git Data API 正好提供原子写：blob → tree → commit → ref。

## 四步写上去

API 路径都挂在仓库下，按顺序执行：

```
POST   /repos/{owner}/{repo}/git/blobs
POST   /repos/{owner}/{repo}/git/trees
POST   /repos/{owner}/{repo}/git/commits
PATCH  /repos/{owner}/{repo}/git/refs/heads/main
```

每一步拿上一步返回的 SHA：

| 步骤 | 输入 | 输出 |
|---|---|---|
| blob | 文件内容 + `encoding:utf-8` | blob SHA |
| tree | `base_tree` + 变更路径列表 | tree SHA |
| commit | tree SHA + parent SHA + message | commit SHA |
| ref | commit SHA | 远端 main 指向新提交 |

关键点：`base_tree` 填当前远端 HEAD 的 tree，只列出变更过的文件。这样没动过的文件沿用旧 blob，不需要重传整个仓库。

一个 tree 条目长这样：

```
{"path":"content/post/x/index.md",
 "mode":"100644",
 "type":"blob",
 "sha":"<上一步的 blob SHA>"}
```

## 提交之后：本地和远端 SHA 对不上

push 之后拉下来一看，远端多了一个提交，但本地那次内容相同的提交 SHA 不一样。这不是丢数据——比对一下：

```
local  9bbbc82  tree=3886d9ed  parent=8d84b64
remote 9834e68  tree=3886d9ed  parent=8d84b64
```

tree 和 parent 完全一致。再看 commit 对象里的 author 行：

```
local  = Exia-blip <Exia-blip@users.noreply.github.com> @1797005707
remote = Exia-blip <huaxia2012@gmail.com>             @1797005866
```

Git 的 commit SHA 是对 `commit <长度>\0` 加 header 和 message 做 SHA-1。header 里包含 author、committer 的名字、邮箱和时间戳。这三样只要有一个不同，SHA 就不同——但 tree 不受影响，因为 tree 只描述文件快照。

时间差 159 秒，正好是本地提交到 API 写入的间隔。邮箱差来自 token 所属账号，跟本地 `user.email` 配置不同。

第二对提交同样：

```
local  5d3c0de  tree=dd9a1374  parent=9bbbc82
remote dc3c959  tree=dd9a1374  parent=9834e68
```

tree 仍然相同，parent 不同是因为上一轮的等价提交本身就不同 SHA。

## rebase 会不会重复

会尝试，但 Git 认得出内容相同：

```
$ git rebase origin/main
Current branch main is up to date.
```

或者另一种情况——rebase 把本地提交逐个重放到远端历史顶端，遇到 tree 相同的提交直接跳过，不会产生第二份文件改动。

判据用这条：

```
echo "local  $(git rev-parse 5d3c0de^{tree})"
echo "remote $(git rev-parse dc3c959^{tree})"
```

两个输出一样，就可以放心 rebase。这比 `git diff` 更硬——diff 只比内容，tree 相同还意味着文件路径、mode、symlink 状态全部一致。

## 什么时候该用这条路

代理 502 只是其中一种。Git Data API 适用的场景有共同特征：

- **协议层被拦，HTTPS API 可用。** 公司代理、隧道故障、防火墙白名单只放 api 域名。
- **仓库写操作是小批量、少文件。** 四步 API 每次只改几个路径；全量重传不划算。
- **需要可审计的写入记录。** 每次调用都有 response SHA，比 push 的日志更容易对账。

不适用：需要完整历史重写、大文件、或者要做交互式 rebase——那些还是本地 git 顺手。

## 代价

API 写上去的提交 author 身份跟本地不一致。如果仓库开了 commit signature 校验，API 创建的提交没有签名，会被 CI 挡下来。这时候要么让 CI 按 tree 而不是按签名放行，要么修好 git transport 走正常 push。

本站没开签名校验，所以这条路能闭环。CHANGELOG 里那句"SHA 不同但 tree 一致"就是这么来的。

## 这条线的其他文章

- 相关：[拆 Cloudflare Pages 的构建](/p/pages-build-deploy/) · [Cloudflare Pages 缓存策略踩坑](/p/cf-pages-cache-pitfall/)
- 数据来源：[读 RFC 9113：抓帧拆掉 enablePush 疑点](/p/reading-rfc9113-settings/) · [从 URL 到像素](/p/url-to-pixel/)
- 工具：[三个工具实测](/p/tool-bench/) · [缓存键不是 URL](/p/cache-key/)

- 上一篇：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/)
- 下一篇：[HEAD 带 skip，整次 push 被吞：Pages 跳过规则实测](/p/pages-skip-rule/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
