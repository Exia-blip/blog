---
title: "上线前后逐项对账：README 975→127 行，站点 522→532 页"
description: "上一篇写了 README 为什么过期、怎么重写；这篇把上线前后摆到同一张表上。取 a4de6f9（上线前）、72b91c3（README 上线）、78dea5c（复盘文章上线）三个 Git 快照，按同一套 Hugo 命令构建后逐项对账：README 975 行/63,638 B → 127 行/9,932 B，顶层章节 33 → 5；站点 HTML 522 → 532 页、站内引用 52,134 → 53,492 条、断链 0 → 0、搜索索引 53/53 → 54/54、中英 sitemap loc 136 → 139。顺手纠一个数字错：上一篇目测的「107 行」，wc -l 实测是 127 行，已原地修正。"
date: 2026-12-26T00:50:00+08:00
cover: "/images/00247.82ea3f60.webp"
categories:
    - 拆解
tags:
    - 文档
    - 维护
    - Hugo
    - Cloudflare
    - 收尾
image: ""
keywords:
    - 上线前后对比
    - Git 快照对账
    - README 治理
    - Hugo 构建产物
    - 实测立信
pitfalls:
    - "文档里的数字必须来自命令输出。上一篇写「127 行」之前先写成了「107 行」，那是目测值；git show 72b91c3:README.md | wc -l -c 实测 127 行 / 9,932 字节。已把上一篇中英两版和配图 SVG 里的 5 处/3 处「107 行」原地改为 127 行，避免两篇文章互相打架。"
    - "用 git archive 导出历史快照做构建对比时，临时目录没有 .git，而 config/_default/hugo.toml 开了 enableGitInfo = true，构建会在 /archives 报 failed to load Git data。加 HUGO_ENABLEGITINFO=false 即可；本站 frontmatter.lastmod = [\"lastmod\", \"date\"] 本就不依赖 git 时间，产物口径与线上一致。"
    - "public/sitemap.xml 是 sitemapindex，真正条目在 public/zh/sitemap.xml 与 public/en/sitemap.xml；而且它们是单行压缩 XML，`grep -c '<loc>'` 只会返回 1，必须 `grep -o '<loc>' | wc -l` 才得到 136 / 139。计数脚本写错会得出完全假的结论。"
    - "HTML 页数 522 → 532（+10）不等于新增 10 篇文章。逐路径 comm 对比后是 2 个新文章页（中/英）+ 8 个新 tag 分页：中英各新增「文档」「维护」两个 tag，每个 tag 生成首页和 /page/1/ 两页。做前后对比要列出增删路径，不要只看总数。"
    - "grep 命中数不能直接当「过期程度」：旧 README 命中 params.toml / menu.toml / Algolia / busuanzi / 36 张 / 43 篇 / 251 页 等关键词 16 行，新版命中 6 行；但新版的 6 行是在说明「已从什么改成什么」，不是残留的过期配置。计数只用来定位待读行，判定必须看上下文。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

![上线前后逐项对账：README 975→127 行，站点 522→532 页](/img/readme-before-after.svg)

上一篇交代了 README 怎么从 975 行重写成现状版，以及为什么把旧版归档成 `README.legacy.md`。那篇回答的是「改了什么」，这篇回答「上线前后到底差多少」。

方法很直接：取三个 Git 快照，按同一条命令各自完整构建，然后把文档、仓库、产物三层指标摆在一张表上。线上域名由 Cloudflare Pages Git 集成按同一命令构建，因此同一 commit 的本地产物就是上线内容的等价快照，口径一致、可随时复跑。

## 1. 三个快照与复跑命令

| 标记 | Commit | 含义 |
|---|---|---|
| 上线前 | `a4de6f9` | Meting 复盘文章发布后的状态，README 仍是 975 行旧版 |
| README 上线 | `72b91c3` | 重写 README + 归档 `README.legacy.md` |
| 含复盘文章 | `78dea5c` | 新增 `/p/readme-drift/` 与配图、补双向导航 |

导出历史快照并构建：

```bash
# 上线前快照（临时目录没有 .git，须关掉 gitInfo）
git archive a4de6f9 | tar -x -C /tmp/blog-before
cp check-internal-links.py /tmp/blog-before/
cd /tmp/blog-before
HUGO_ENABLEGITINFO=false hugo --gc --minify --cleanDestinationDir
python check-internal-links.py

# 当前快照
cd blog
hugo --gc --minify --cleanDestinationDir
python check-internal-links.py
```

`HUGO_ENABLEGITINFO=false` 不是妥协：`config/_default/hugo.toml` 里 `frontmatter.lastmod = ["lastmod", "date"]`，`.Lastmod` 早就不走 `:git`，关掉它不会改变 sitemap 的 `lastmod` 或页面更新时间。第一次没加这个开关，构建在 `/archives` 直接报 `failed to load Git data: not a git repository`。

## 2. README 本体前后对账

| 指标 | 上线前 `a4de6f9` | 上线后 `72b91c3` / `78dea5c` |
|---|---|---|
| 行数 / 字节 | 975 行 / 63,638 B | **127 行 / 9,932 B** |
| 顶层 `##` 章节 | 33 个（含 Stack 存档与代码块） | **5 个**（快速开始 / 目录结构 / 功能与本地化现状 / 构建与验证 / 文档索引） |
| 过期关键词命中行 | 16 行（真实过期配置） | 6 行（均为「改成什么」的说明） |
| 历史排障知识 | 混在 975 行里 | 原样归档 `README.legacy.md`（975 行） |
| 覆盖清单 | 只列站点层 | 站点层 + 主题目录内 3 处改写 + 合并语义目录 |
| Pages Functions 路由表 | 无 | 6 条完整列出 |
| 仓库跟踪文件 | 955 | 956 → 959（含归档与两篇复盘） |

**先纠一个数**：上一篇写「107 行」，那是目测。`git show 72b91c3:README.md | wc -l -c` 实测 **127 行 / 9,932 B**；已把上一篇中英两版 5 处和配图 SVG 3 处「107 行」原地改成 127 行。写站点复盘最忌讳自己文章里的数字未经命令核实，这一条比压缩了多少行更重要。

压缩比是 975 → 127（约 87%），但真正的收益不是少读 848 行，而是**门面不再复述会变的值**：配置细节指向 `hugo.toml`、`params.yml`、`data/vendor.yml`、`static/_headers`、`functions/` 这些唯一事实来源。

## 3. 站点产物前后对账

| 指标 | 上线前 `a4de6f9` | README 上线 `72b91c3` | 含复盘文章 `78dea5c` |
|---|---|---|---|
| 中文 / 英文文章 | 53 / 53 | 53 / 53 | **54 / 54** |
| 配图 SVG | 44 | 44 | **45** |
| HTML 页面 | 522 | 522 | **532** |
| 站内引用 / 断链 | 52,134 / 0 | 52,134 / 0 | **53,492 / 0** |
| 本地搜索索引（中/英） | 53 / 53 | 53 / 53 | **54 / 54** |
| 中/英 sitemap `<loc>` | 136 / 136 | 136 / 136 | **139 / 139** |
| `public/` 体积 | 28,595,512 B | 28,595,512 B | **28,967,597 B** |
| SRI 校验 | 25/25 | 25/25 | **25/25** |

README 是一次**纯文档提交**：`72b91c3` 只改了 `README.md` 与新增 `README.legacy.md`，产物字节数和页面数一行未动，断链仍 0。这本身就是一条值得记的验证结果——文档债清理没有引入任何站点回归。

`78dea5c` 带来的 +10 页、`+1,358` 条站内引用、`+372,085 B` 产物体积，全部来自新文章及其导航链。

## 4. +10 页逐路径拆开看

只看「522 → 532」容易误读成多了 10 篇文章。按路径 `comm` 对比增删集合，新增的 10 个页面是：

```text
p/readme-drift/index.html                 ← 中文文章页
en/p/readme-drift/index.html              ← 英文配对页
tags/文档/index.html                       ← 新 tag 首页
tags/文档/page/1/index.html                ← 新 tag 分页
tags/维护/index.html                       ← 新 tag 首页
tags/维护/page/1/index.html                ← 新 tag 分页
en/tags/文档/index.html                    ← 英文站对应 4 页
en/tags/文档/page/1/index.html
en/tags/维护/index.html
en/tags/维护/page/1/index.html
```

减少页面 0 个。也就是说：**2 页文章 + 8 页标签分页**。标签分页是 Hugo 按 taxonomy 自动生成的，写新文章时用了新 tag 就会连带多出这些页；如果下篇继续复用「文档」「维护」，页数只会 +2。

站内引用从 52,134 涨到 53,492（+1,358），除了新文章自身的正文、导航和双文配对页外，还包括上一篇补的「下一篇」链接、首页/归档/标签/搜索索引里新增的卡片入口。全站 53,492 条引用逐条按 Cloudflare Pages 静态查找规则校验，断链保持 0。

写到本篇时又撞上一次分页阈值：本篇复用同一组 tag，照上面规律只该 +2 页，实际构建却是 **532 → 542 页（+10）**、53,492 → 54,954 条站内引用、断链仍 0。逐路径 `comm` 后新增的是 2 篇文章页 + 中英各 4 个分页溢出页：`page/10/`、`post/page/10/`、`archives/page/10/`、`tags/hugo/page/5/`。文章数跨过每页 6 条的分页边界后，首页、文章列表、归档和 `hugo` 标签各自多出一页，中英双倍。所以「页数增量」不是文章数的线性函数，做前后对账必须列路径。

## 5. 全链路对账与口径

| 环节 | 动作 | 验证 |
|---|---|---|
| 文档治理 | `72b91c3` 重写 README + 归档 | 975→127 行，13 个仓库引用路径逐个存在 |
| 复盘文章 | `78dea5c` 新增中英文章 + 配图 + 双向导航 | Hugo RC=0，532 页 / 53,492 引用 / 断链 0 |
| 索引与地图 | 构建期自动生成 | `algolia.json` 54 条、`en/algolia.json` 54 条，`zh/sitemap.xml` / `en/sitemap.xml` 各 139 loc |
| 安全与完整性 | `data/vendor.yml` 逐条 sha384 | 25/25 一致，0 不一致、0 无 SRI |
| 发布 | push `main` → Cloudflare Pages Git 集成 | CI `build.yml` 用 Hugo 0.171.2 + Dart Sass 1.108.2 校验并上传 `public` artifact |
| 本篇发布后基线 | 复用同组 tag，跨过分页阈值 | 542 页 / 54,954 条站内引用 / 断链 0；索引 55/55；中英 sitemap 各 140 loc；SRI 25/25 |

`sitemap.xml` 根文件是 sitemapindex，只含 2 条指向 `zh/sitemap.xml`、`en/sitemap.xml` 的记录；统计 loc 要去子文件，且文件是单行压缩 XML，用 `grep -c '<loc>'` 会错算成 1，得用 `grep -o '<loc>' | wc -l`。

本篇的站内跳转：

- 下一篇：[从 NXDOMAIN 到 280 页全绿：主域掉线、旧缓存错位与一次全站体检](/p/domain-cache-recovery/)
- 上一篇：[把 975 行 README 压到 127 行：一份仓库文档是怎么和站点脱节的](/p/readme-drift/)
- 上一篇回顾：[把最后一首外部请求拆掉：152 首歌单搬进站内，外加混合内容与 CF 回 404 两个坑](/p/meting-playlist-localize/) · [加一条友链，为什么改了两个文件：两套数据模型、双语同步和断掉的文末导航](/p/friend-link-and-navigation/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)

## 6. 一句话

上线前后对账的价值不在「数字涨了多少」，而在把每一步的因果钉死：`72b91c3` 产物零变化，证明文档治理没有碰站点；`78dea5c` 的 +10 页能逐路径追到 2 篇文章和 8 个标签分页；而上一篇那个目测出来的「107 行」，只有跑一次 `wc -l` 才会暴露。**站点靠实测立信，文档也一样。**
