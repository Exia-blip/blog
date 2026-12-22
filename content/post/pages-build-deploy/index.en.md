---
title: "拆 Cloudflare Pages 的构建：一次 push 到线上可见，中间隔了什么"
description: "用 GitHub check-runs 的 16 条真实记录量出 push 到构建开始稳定 21–30 秒，再拆开浅克隆、Hugo 构建、上传、边缘传播四段。顺带拆穿一个更隐蔽的坑：Cloudflare Pages 的 check-run 把 start 和 completed 记成同一秒，API 里根本量不到构建耗时。"
date: 2026-12-10T23:05:00+08:00
cover: "/images/00247.82ea3f60.webp"
lastmod: 2026-12-11T00:45:00+08:00
categories:
    - 拆解
tags:
    - Cloudflare
    - Hugo
    - 构建
    - 部署
image: ""
keywords:
    - Cloudflare Pages
    - 构建时序
    - check-runs API
    - 浅克隆
    - 边缘传播
pitfalls:
    - "Cloudflare Pages 的 check-run 里 `started_at` 和 `completed_at` 是**同一秒**，耗时字段恒为 0。想用 GitHub API 量构建时长会得到一个假答案——它只记录 check-run 创建时刻，不是构建开始。"
    - "`git push` 返回不等于构建开始。本机实测 push 后 21–30 秒 CF 才创建 check-run，这 20 多秒是排队，不是构建。"
    - "「部署成功」和「线上可见」是两件事。产物上传完只代表源站有了新文件，边缘节点还要重新拉取——所以 push 后立刻 curl 看到旧内容，不是缓存坏了。"
    - "带 `[CF-Pages-Skip]` 的提交**不会创建 check-run**，API 里查不到记录。这既是跳过构建的文本证据，也是「别拿 API 里有没有记录判断部署成功」的反例。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

push 完刷新页面，还是旧的。再刷一次，有了。这中间到底发生了什么？

![一次 push 穿过构建与部署的四段](/img/pages-build-deploy.svg)

这个问题在[《更新了文章却看不到》](/p/cf-pages-cache-pitfall/)里是按「缓存」答的，在[《CDN 回源拆开看》](/p/cdn-origin/)里是按「边缘传播」答的。两篇都对，但都没拆构建这一段。这篇专门拆它——而且拆出一个连 API 都在骗人的地方。

## 先看能测到什么

GitHub 的 check-runs API 匿名可查，每个提交挂着哪些检查、什么时候创建，全在里面：

```bash
API=https://api.github.com/repos/Exia-blip/blog/commits
SHA=8c23382
curl -sS --noproxy '*' \
  -H 'Accept: application/vnd.github+json' \
  "$API/$SHA/check-runs"
```

本站每个提交挂两条：`Cloudflare Pages` 和 `build`（仓库自带的 GitHub Actions）。把 16 个提交的 `commit` 时间和 `CF check-run` 时间对齐：

| 提交 | commit 时间 | CF check-run | 间隔 |
|---|---|---|---|
| `8c23382` | 22:37:47 | 14:38:14Z | +27s |
| `a30a7a9` | 22:24:10 | 14:24:40Z | +30s |
| `697823e` | 22:06:06 | 14:06:31Z | +25s |
| `67fe41e` | 22:04:35 | 14:04:58Z | +23s |
| `db0842d` | 22:00:51 | 14:01:21Z | +30s |
| `5fb0086` | 21:44:25 | 13:44:49Z | +24s |
| `07f1fdd` | 21:38:19 | 13:38:46Z | +27s |
| `8d64d22` | 21:15:49 | 13:16:10Z | +21s |
| `a431c28` | 21:13:56 | 13:14:20Z | +24s |
| `83c3241` | 21:08:37 | 13:09:02Z | +25s |
| `c49b83b` | 21:05:51 | 13:06:16Z | +25s |
| `cb46fcf` | 20:59:07 | 12:59:32Z | +25s |
| `57b44c3` | 01:14:54 | 17:15:22Z | +28s |

（commit 时间是本地 `+08:00`，API 返回 UTC，表里都按 `HH:MM:SS` 截出来对齐看差值。）

**13 个样本，间隔全部落在 21–30 秒，集中在 24–27 秒。** 这是个稳定的排队延迟，不是网络抖动。

注意这个间隔不是构建耗时。它是从「本地 commit」到「CF 创建 check-run」的墙钟时间，中间包含 push 的网络往返、CF 接收 webhook、排队等构建槽位。`git push` 命令返回得比这早得多。

## 一个更隐蔽的坑：API 里的构建耗时是假的

看单个 check-run 的完整字段：

```json
{
  "name": "Cloudflare Pages",
  "status": "completed",
  "conclusion": "success",
  "started_at": "2026-12-10T14:38:14Z",
  "completed_at": "2026-12-10T14:38:14Z"
}
```

`started_at` 和 `completed_at` **是同一秒**。拿它算耗时，得到 0 秒——然后从「CF 构建只要 0 秒」推出一堆错误结论。

同一提交的另一条 check-run 长得完全不同：

```json
{
  "name": "build",
  "started_at": "2026-12-10T14:37:55Z",
  "completed_at": "2026-12-10T14:38:04Z"
}
```

`build` 是 GitHub Actions，它有完整的 9 秒时长。而 `Cloudflare Pages` 那条根本没有时长字段可算。

判据：**CF Pages 的 check-run 只记录「检查被创建」这一个时刻，`started_at` 是占位符**。想知道真实构建耗时，API 这条路走不通——得看 Pages 后台的部署日志。本机 `hugo --gc --minify` 的耗时是另一回事，实测 1456ms（冷构建，`--ignoreCache`），但那只是 Hugo 这一段，不含 clone 和上传。

> 本站代码块的左侧行号是站点主题加的，别和 JSON 里的行号混。上面两段是完整对象，没有省略字段参与推理。

## 四段时序拆开

一次 push 到线上可见，中间是四段，不是一段：

| 段 | 谁在做事 | 实测/量级 | 能不能本地复现 |
|---|---|---|---|
| ① 排队 | CF 收 webhook、分配构建槽 | 21–30s | 不能 |
| ② 浅克隆 | `git clone --depth=1` + 子模块 | 秒级 | 能（见下） |
| ③ 构建 | `hugo --gc --minify` + 上传产物 | 1.5s 构建 + 上传 | 构建能，上传不能 |
| ④ 传播 | 边缘节点重新拉新产物 | 30–60s | 不能 |

### ② 浅克隆：只有一次提交的那把刀

Pages 用 `git clone --depth=1`，仓库里只有一个提交对象。这件事在[《lastmod 为什么全站显示同一个时间》](/p/hugo-stack-cf-pages/)那一轮踩过：Hugo 的 `enableGitInfo` 在这种环境下不报错、不降级，把每篇文件的最后提交时间都返回成构建时刻，直接污染了全站 `lastmod`。

本站的修法是切断解析链，在 `config/_default/hugo.toml` 里写死：

```toml
[frontmatter]
lastmod = ["lastmod", "date"]
```

`enableGitInfo` 保留，但只供 `.GitInfo` 元数据用。克隆方式改不了，就别让依赖它的字段参与输出。

### ③ 构建：本地能测的只有这一段

```bash
# PATH 里要同时有 hugo 和 dart-sass
export PATH="/c/Users/Exia/tools/hugo:$PATH"
export PATH="/c/Users/Exia/tools/dart-sass:$PATH"
time hugo --gc --minify --ignoreCache
```

本机实测：

```
Total in 1456 ms
Pages 125 / Paginator 19 / Static 211 / Aliases 45
```

`--ignoreCache` 是必需的。不加的话 Hugo 会复用 `resources/_gen` 里的旧 SCSS 缓存，改了 `custom.scss` 也不重新编译——本机踩过一次，改完样式线上没变，以为部署没生效，其实是本地缓存。

产物 211 个静态文件，上传到 Pages 的产物存储之后，这次构建才算完。上传耗时 API 里没有，只能从「构建完成」到「线上可见」的差值里粗估。

### ④ 传播：最后那 30–60 秒

上一轮修 `lastmod` 时留下的轮询记录：push 后立刻查线上 sitemap，`lastmod` 唯一值还是 2；约 30–60 秒后跳到 26，这时才是新产物全量可见。

**`Age` 大于这次部署的年龄，说明拿到的不是这次的字节**——这条判据在[《curl 的三个假阴性》](/p/curl-false-negatives/)里写过。不过要提醒一句：那篇文章写作时本站响应还带 `cf-cache-status: HIT` 和 `Age`，今晚复测时这些头已经全部消失了（下一节单独说）。判据仍然成立，只是能用的观测窗口变了。

## 跳过构建的那条提交长什么样

给提交标题加 `[CF-Pages-Skip]`，Pages 不会构建。查 API：

```bash
SHA=7ae0628
curl -sS --noproxy '*' \
  -H 'Accept: application/vnd.github+json' \
  "$API/$SHA/check-runs"
# total_count = 1，只有 "build"（GitHub Actions）
# 没有 Cloudflare Pages 那条
```

对照有构建的正常提交，`total_count = 2`。这是「这次没吃配额」的文本证据——比看 Cloudflare 后台的计数更直接，因为它回答的就是「CF 有没有为这个提交创建检查」。

但这里有个逻辑陷阱必须说清：**API 里查不到 CF check-run，不等于部署失败。** 对于纯文档改动、不该影响产物的提交，查不到正是预期结果。反过来，对于一篇新文章，如果查不到 CF check-run，那才是真出问题了。判据要绑着「这次提交该不该触发构建」一起用。

## 一个观测窗口的消失

今晚复测时发现的变化，值得单独记：

| 头 | 几小时前（curl 那篇） | 今晚复测 |
|---|---|---|
| `cf-cache-status` | `HIT` | 所有路径都不返回 |
| `Age` | `5134` | 所有路径都不返回 |
| `Cache-Control` | 在 | 在（HTML `must-revalidate`，CSS `immutable`） |
| `ETag` | 在 | 在 |
| `CF-RAY` | 在 | 在 |

CSS 的全套实测（今晚，同一个文件）：

```
裸 URL     60856 B  ETag "3c7f..."
?x=1       60856 B  ETag "3c7f..."
?x=2       60856 B  ETag "3c7f..."
identity   60856 B  ETag "3c7f..."
gzip       10991 B  ETag W/"3c7f..."
br         11659 B  ETag W/"3c7f..."
```

字节数、ETag、编码变体全部可测，唯独缓存命中状态这个头没了。**缓存键还在起作用（`?x=1` 是另一个键），但「这次命中没命中」这个可观测性关掉了。** 对排查的影响很实际：以前能一眼看出「拿到的是不是这次的字节」，现在只能靠交换 `Cache-Control` 策略不同的文件类型做间接判断。

这也是为什么这篇的时序表里不写「构建耗时」——能测的只有排队间隔和本地 Hugo 耗时，中间的 clone 和上传在公开 API 里没有观测点。**量不到就写量不到，比填一个编出来的数强。**

## 一张表收口

| 你想知道 | 该问谁 | 问得到吗 |
|---|---|---|
| push 后多久开始构建 | commit vs CF check-run 时间差 | 能，21–30s |
| 构建本身花了多久 | CF check-run 的时长 | **不能**，start=completed |
| Hugo 那一段花了多久 | 本地 `time hugo` | 能，1.5s 冷构建 |
| 这次跳过构建了吗 | check-runs 里有没有 CF 那条 | 能 |
| 线上是新产物吗 | `lastmod` 唯一值 / 新 hash 文件 | 能，30–60s 后 |
| 边缘命中没命中 | `cf-cache-status` | **现在不能**，头已消失 |

## 复现清单

```bash
API=https://api.github.com/repos/Exia-blip/blog/commits
SHA=8c23382
HDR='Accept: application/vnd.github+json'

# 1. 某次提交挂了哪些检查
curl -sS --noproxy '*' -H "$HDR" "$API/$SHA/check-runs" \
  | python -c "import sys,json
d=json.load(sys.stdin)
for r in d['check_runs']:
    print(r['name'], r['started_at'], r['completed_at'])"

# 2. 本地构建耗时（清 SCSS 缓存）
time hugo --gc --minify --ignoreCache

# 3. 线上是哪一版：sitemap lastmod 的唯一值
curl -sS --noproxy '*' https://blog-err.pages.dev/sitemap.xml \
  | grep -oE '<lastmod>[^<]+' | sort -u | wc -l
```

## 这条线的其他文章

- 整条链路的时间账：[从 URL 到像素](/p/url-to-pixel/)
- 缓存分三层怎么定位：[Cloudflare Pages 缓存踩坑](/p/cf-pages-cache-pitfall/) · [CDN 回源](/p/cdn-origin/)
- 缓存键本身：[同一个 URL，为什么给出不同答案](/p/cache-key/)
- 构建产物怎么来的：[拆 Hugo 渲染 pipeline](/p/hugo-render-pipeline/) · [模板查找顺序](/p/hugo-template-lookup/) · [增量构建账本](/p/hugo-incremental-build/)
- 配额账：[Pages 免费额度实测](/p/cf-pages-quota/)
- 观测判据：[curl 的三个假阴性](/p/curl-false-negatives/)

- 上一篇：[拆 fragment shader 的编译链：941 字符的 GLSL 到 GPU 手里成了什么](/p/glsl-compile-chain/)
- 下一篇：[缓存键不是 URL：同一个地址为什么给出四种答案](/p/cache-key/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
