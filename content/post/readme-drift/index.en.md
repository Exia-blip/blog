---
title: "把 975 行 README 压到 127 行：一份仓库文档是怎么和站点脱节的"
description: "文章里承认过的问题逐条闭环以后，轮到仓库门面了。旧 README 975 行、63.6 KB，前半的配置路径、搜索方案、统计开关、站点规模全和线上对不上，后半是 Stack v4 时期的排障存档。这一轮把旧版原样归档为 README.legacy.md，重写一份 127 行的现状版：不抄配置值，只指唯一事实来源；把主题目录内 3 处改写和 Pages Functions 路由表全列进清单；最后用 Hugo 构建、内链检查、SRI 三条基线验证，commit 72b91c3 已推送。"
date: 2026-12-25T23:00:00+08:00
cover: "/images/00241.0a3fa808.webp"
categories:
    - 拆解
tags:
    - Hugo
    - 文档
    - 维护
    - Cloudflare
    - 收尾
image: ""
keywords:
    - README 过期
    - 单一事实来源
    - 主题覆盖清单
    - SRI 校验
    - 文档归档
pitfalls:
    - "README 里一旦抄了具体配置值或文件路径，就产生了第二份事实来源。config/_default 从 params.toml/menu.toml 改成 params.yml 时，README 没跟着改，于是文档指着一串不存在的文件；同样地，把搜索从 Algolia 凭证骨架改成本地索引弹窗、把 busuanzi 从停用改成本地化启用，每一处都让旧 README 多错一行。正确写法是指向源头文件（hugo.toml / params.yml / data/vendor.yml / static/_headers），让人去读权威值，而不是复述一份快照。"
    - "旧 README 不能直接删：后半 800 行里有 TOML 顶层键静默失效、lastmod 浅克隆漂移、RSS 格式、Waline 双前缀等真踩过的坑，是站点最贵的排障资产。归档成 README.legacy.md 并在新 README 的文档索引里明确标注「命令/路径已不适用，仅作排障知识参考」，既不丢知识，也不会出现两份互相打架的 README。"
    - "升级 vendored 主题时最容易漏的是「覆盖」和「合并」两种语义混在一起：layouts/ 与 assets/ 是文件级覆盖，static/、data/、i18n/、config/_default/ 是合并；而本站还改了主题目录内的 3 个文件（assets/js/algolia_search.ts、layouts/partials/afterFooter.html、static/live2d/js/live2d-autoload.js），整目录替换会一次全丢。逐文件 diff 清单比凭记忆回忆可靠。"
    - "改过主题目录内 live2d-autoload.js 的 apiPath 与内联图标后，data/vendor.yml 里的 sha384 必须同步。local| 条目运行时不会输出 SRI 属性，所以页面不会坏，但配置层校验会从 25/25 掉到 24/25；README 里把「27 条 local|、其中 25 条带 sha384」写清，避免下次升级把这两类条目混为一谈。"
    - "hugo --gc --minify 不会清掉 public/ 里已经生成的旧指纹 CSS，改过样式或模板必须加 --cleanDestinationDir。CI 的 build.yml 与本地构建命令要分开记：CI 用 vars.SITE_BASEURL 覆盖 baseURL，而线上 canonical/og:url 只认 config/_default/hugo.toml 的 baseURL，别在 CF 构建命令里多加 --baseURL $CF_PAGES_URL。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

![把 975 行 README 压到 127 行：仓库文档的过期账](/img/readme-drift.svg)

前面几轮一直在收「文章里承认过的问题 → 站上当前状态」，对照表闭环到六类之后，仓库里还有一处没动：根目录的 `README.md`。它有 975 行、63.6 KB，是一份从 Stack v4 时代一路改到 reimu 时代的混合文档——前半是门面，后半是排障存档。问题在于前半已经和线上对不上了，而且错的不是一两个数字，是配置路径、功能开关和站点规模这些会让接手的人直接走错路的东西。

这一轮不动文章内容、不动主题，只清仓库门面：旧版原样归档为 `README.legacy.md`，重写一份 127 行的现状版，commit `72b91c3` 已推到 `main`。

## 1. 过期账逐条对

把旧 README 蹲一遍，能确认的漂移至少六处：

| 旧 README 的写法 | 站点当前实际 | 权威来源 |
|---|---|---|
| `config/_default/params.toml`、`menu.toml` | 只有 `params.yml`，菜单在 `params.yml` 的 `menu:` 下 | `config/_default/` |
| Algolia 凭证骨架、上传脚本 | `algolia_search.ts` 改为读 `/algolia.json` 本地过滤，零凭证零外域 | `params.yml` 的 `algolia_search` |
| `busuanzi` 已停用 | `footer.busuanzi: true`，用本地 `/vendor/bsz.pure.mini.js`，PV 另走 Waline `/article` | `params.yml` 的 `footer` |
| 36 张封面池、43 篇文章、251 页 | 4 张内容哈希封面轮换；53 篇中文 + 53 篇英文配对；522 页、52,134 条站内引用 | `data/covers.yml`、`content/post/` |
| 未提音乐 / Live2D / 反馈通知 | 152 首本地歌单、`/music/url`、`/live2d/api/`、`/feedback-notify` 全上线 | `static/music/`、`functions/` |
| 未提旧域名 301 与缓存分档 | `_middleware.js` 301 到 `exia.pvf.cc`；`_headers` 按有无内容哈希分档 | `functions/`、`static/_headers` |

最坑的是第一类：路径写错不会报任何错，只会让人打开一个不存在的文件，然后怀疑自己看错了分支。

## 2. 新 README 的原则：不抄值，只指源头

重写时定了一条硬规矩——**门面文档不复述任何会变的配置值**，数量和版本只在开头概览表里放一次，细节一律指向文件：

| 想知道什么 | 去读哪里 |
|---|---|
| 域名、主题、输出格式、`lastmod` 解析链 | `config/_default/hugo.toml` |
| 功能开关、菜单、友链统计、播放器参数 | `config/_default/params.yml` |
| 第三方依赖与 sha384 | `data/vendor.yml` |
| 缓存分档与 SW 头 | `static/_headers` |
| Pages Functions 路由 | `functions/` |
| 逐次变更与排障过程 | `CHANGELOG.md` 及各份专题报告 |

这样下次改配置，只要改源文件，README 不会立刻变成一份假快照。开头那张概览表仍会过期，但只有 8 行，改一次成本极低，而且跑一次 `check-internal-links.py` 就能顺手看到文章数和页面数。

## 3. 旧版不删，归档并标明边界

975 行里真正该留的是后半截：TOML 顶层键写在 `[table]` 之后会静默失效、`lastmod` 在 CF 浅克隆下被 `:git` 压成构建时刻、Waline v2 / v3 两套 payload 与响应头不一致、OAuth 302 的 `redirect` 域名问题……这些是花过时间实测才捞出来的，删掉等于下次重踩。

所以处理方式是原样 `cp README.md README.legacy.md`，新 README 的文档索引里给它一行：

> Stack v4.0.4 时期的完整维护文档（历史存档，命令/路径已不适用，仅作排障知识参考）

一行边界声明解决两个诉求：知识不丢，且不会有人照着旧命令去执行。

## 4. 升级主题时，这份清单怎么防漏

新 README 单列了「站点层覆盖」表，把三类改动摊开写：

1. **站点目录覆盖**：`layouts/partials/head.html`（本地 iconfont preload + 补丁样式）、`article.html`（文末 `pitfalls` 渲染）、`post/date.html`（`Lastmod ≠ Date` 才显示更新时间）、`post/comment.html`（本地预览用同源 `/wl-v2`）、`robots.txt` / `sitemap.xml`、`_shortcodes/demo.html`、`layouts/page/search.html`；`assets/css/` 下两个补丁样式。
2. **主题目录内改写**：`themes/hugo-theme-reimu/assets/js/algolia_search.ts`、`layouts/partials/afterFooter.html`、`static/live2d/js/live2d-autoload.js`。这三处不在站点层，整目录替换主题会直接覆盖掉。
3. **合并语义的目录**：`static/`、`data/`、`i18n/`、`config/_default/` 与主题同名文件是合并，不是覆盖。同一节还写清了已知陷阱：站点层 `i18n/zh.toml` 与主题 `i18n/zh-CN.yml` 是两套字典、不合并，改界面文案必须改主题文件。

比清单更重要的是那句升级步骤：`mv themes/hugo-theme-reimu themes/_reimu-old` → 解压新版本 → **删 `static/resources/`**（主题自带 13 MB 未引用第三方库）→ 逐项 diff 上表 → 重跑 SRI 与内链。

## 5. 验证与发布

按发布前固定三件套跑：

```bash
export PATH="/c/Users/Exia/tools/hugo:/c/Users/Exia/tools/dart-sass:$PATH"
hugo --gc --minify --cleanDestinationDir
python check-internal-links.py
python ../check-sri.py
```

结果：

| 项 | 结果 |
|---|---|
| Hugo 构建 | RC=0 |
| 站内链接 | 522 页 / 52,134 条站内引用 / 断链 0 |
| SRI | 25/25 一致，0 不一致、0 无 SRI |
| 本篇发布后 | 532 页 / 53,492 条站内引用 / 断链 0；中英 sitemap 均收录 `/p/readme-drift/` |
| README 引用文件 | 文档中列出的 13 个仓库路径逐个核对，全部存在 |
| Git | `72b91c3`，2 files changed，已 push 到 `origin/main` |

`data/vendor.yml` 里 27 条 `local|` 与 25 条带 sha384 的差额也写进了 README：差额来自 live2d 那两条 `src`/`base` 型条目，运行时不输出 SRI 属性，别把它们当成漏配。

本篇的站内跳转：

- 下一篇：[上线前后逐项对账：README 975→127 行，站点 522→532 页](/p/readme-before-after/)
- 上一篇：[把最后一首外部请求拆掉：152 首歌单搬进站内，外加混合内容与 CF 回 404 两个坑](/p/meting-playlist-localize/)
- 上一篇回顾：[加一条友链，为什么改了两个文件：两套数据模型、双语同步和断掉的文末导航](/p/friend-link-and-navigation/) · [一次全站扫描揪出三个真问题：251 页、13 个 FAIL 和 4 类误报](/p/site-scan-three-fixes/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)

## 6. 一句话

站点代码每天在动，README 却常常停在最后一次「想起来更新」的那天。把它从一份复述配置的快照改成一张指向唯一事实来源的索引，再给历史文档划一条归档边界，975 行就能压到 127 行，而且下次改配置不会再欠新账。
