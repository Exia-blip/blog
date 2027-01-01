---
title: "从阅读进度条到 58 张 OG 图：好看、省流量和收尾连成一条链"
description: "四次提交把站点从「能用」推到「好看且省」：阅读进度条与目录滚动高亮、首页可选 CSS 按需加载、全站 CSS 拆成 base/post/search 三档、文末上一篇/下一篇与相关文章卡片。最后给相关文章补封面缩略图、统一首页封面裁切与遮罩，并用本机 Chrome headless + CDP 为 58 篇文章各生成一张 1200x630 OG 图，模板按 slug 找图再 fingerprint 输出绝对 URL。上线后 19/19、21/21 真浏览器审计通过，552 页 / 55,044 引用断链 0、SRI 23/23、CI 绿；随后按新约定全量重跑补图脚本，59 张图 SHA256 逐字节一致，线上抽查最新 8 篇 og:image 全部 200。"
date: 2027-01-01T00:16:00+08:00
cover: "/images/00247.82ea3f60.webp"
categories:
    - 拆解
tags:
    - Hugo
    - 美化
    - 性能优化
    - OG
    - 收尾
    - Cloudflare
image: ""
keywords:
    - OG 图生成
    - CSS 按需加载
    - 阅读进度条
    - 相关文章
    - fingerprint
pitfalls:
    - "CI / Cloudflare Pages 构建不会运行 `scripts/gen-og-images.mjs`，产物必须提交进仓库：`assets/og/` 是源图目录，`head.html` 用 `resources.Get \"og/<slug>.jpg\"` 取图，找不到就回退 `assets/og/site.jpg`。新增文章只写正文不补图，线上不会报错、只会静默显示全站默认图；判定命令是 `curl -s https://exia.loc.cc/p/<slug>/ | grep -o 'property=\"og:image\" content=\"[^\"]*\"'`，看路径里有没有该 slug。补图用 `node scripts/gen-og-images.mjs --only=<slug>`，并把 jpg 与文章放同一个提交。"
    - "Pjax 的 selectors 要求每个元素在**每一页**数量恒定，否则换页时数量校验失败、整块 head 不同步。方向 4 加进来的 `og:image:width`、`og:image:height`、`og:image:alt`、`twitter:image` 能入列，前提是 `head.html` 对 404 / 搜索 / 首页 / 文章都无条件输出各 1 个；同理早期 `keywords` 也是改成全站恒定输出后才敢纳入同步。"
    - "把主题 `main.scss` 拆出 `post.scss` 时，共用变量前导一开始用 `.html` partial 输出，引号被 HTML 转义后 Sass 直接报 Expected hex digit。改成 `layouts/partials/css/prelude.txt` 文本 partial 才解决；另外 `resources.ExecuteAsTemplate` 编译后的模板变量作用域要求首行保留 `{{ $params := .Site.Params }}` 这样的赋值，删掉会在编译期报 undefined。"
    - "相关文章加了封面缩略图后，移动端三张竖卡叠图把文末撑得过长。改为左侧 4:3 圆角小图（约 112px 宽）+ 右侧文字横排并隐藏摘要才收敛。审计脚本一开始在滚到 `.related-posts` 之前统计 `img.complete`，lazy 图必然 0/3；要先 `scrollIntoView({block:'center', behavior:'instant'})` 再等 1.2s 以上计数，外部 busuanzi 的 ERR_BLOCKED_BY_ORB 也要从失败项里排除，否则会把上游抖动算成本站改动。"
---

![从阅读进度条到 58 张 OG 图](/img/og-per-post.svg)

上一篇停在「全绿之后还差三处」，那轮解决的是看不见的边角。这一轮方向反过来了：**站点已经稳定，接下来把观感、体积和文章之间的关系补齐。** 四次提交加上一次补图复核，正好把「好看」「省流量」「收尾连成网」串成一条链。

## 1. 前情：四次提交，一条主线

| 提交 | 做了什么 | 验证 |
| --- | --- | --- |
| `47019d0` | 顶部阅读进度条、桌面与移动目录滚动高亮、Pjax 换页清理旧监听 | `audit-reading.mjs` 本地/线上 21/21 |
| `ae15923` | 首页不直出 photoswipe / KaTeX / Waline CSS，改由 Pjax 按 DOM 补注入；文末上一篇/下一篇与相关文章卡片 | 首页省 52,144 字节；`audit-optional-related.mjs` 14/14 |
| `9a7ef00` | 全站 CSS 拆成 `base` / `post` / `search` 三档，主题 `main.scss` 拆出单页片段，统一按 `href` 去重补注入 | 21/21；首页 86 KB / 2 请求 → 52.3 KB / 1 请求 |
| `c64efd5` | 相关文章封面缩略图、首页封面统一裁切与遮罩、每篇独立 OG 图 | 19/19；58 张文章图 + 1 张站点图 |

主线其实只有一句：**先把不属于当前页面的东西搬走，再把属于这篇文章的东西补回来。** 前者是 CSS 分档按需加载，后者是文末导航、相关文章与 OG 图。

## 2. 一篇文章结束之后应该有什么

以前翻到正文末尾就是评论区，读者要么按浏览器返回，要么靠侧栏目录重新找路。现在同一条 50rem 宽的容器里依次落三块：

- **上一篇 / 下一篇**：`PrevInSection` / `NextInSection` 两列卡片，带方向标签、两行截断标题、日期与主分类；只有一侧有文章时加 `post-nav--single` 让单卡占满整行，移动端降为单列。
- **相关文章**：`.Site.RegularPages.Related` 配 `related.toml` 的 tags 100 / categories 200 / 阈值 60，排除自身取前 3；中英界面文案分别落 `i18n/zh.toml`、`i18n/en.toml` 与 `zh-CN.yml`。
- **封面缩略图**：卡片顶部 16:9，优先 `.Params.cover`，缺省回退 `hugo.Data.covers[0]`；`loading="lazy"`、`decoding="async"`、固定 `width=480` / `height=270` 防跳动，hover 放大 1.06，暗色主题用独立遮罩。

移动端是这轮唯一需要回炉的地方：三张带图竖卡把文末拖得过长，改成左图右文横排（4:3 小图约 112px 宽、隐藏摘要）才收敛。这类问题静态扫描看不出来，得截图比对。

## 3. 封面统一：同一个裁切点，同一套遮罩

`assets/css/site.css` 第 5 节把首页卡片封面统一到 `object-fit: cover` + `object-position: center 32%`，再用 `.post-cover::after` 叠上下暗角与红晕两层渐变，颜色走 `--cover-shade` / `--cover-shade-mid` / `--cover-tint`，暗色主题切换同一组变量。桌面 `.post-cover.left/right::after` 额外向 `var(--color-wrap)` 渐隐，把主题斜切的硬边揉软；移动端改为底部渐隐到卡片色。

好处不是「更好看」一句话：所有卡片的视觉重心一致之后，标题、分类胶囊和阅读时长的落点才稳定，相关文章缩略图也能沿用同一套 `object-position` 与遮罩语言。

## 4. 每篇一张 OG 图：生成链路

之前全站只有一张默认图，分享任何文章都是同一张。上一轮给当时的 58 篇文章各配一张 1200×630；本篇是第 59 篇，按同一约定用 `--only=og-per-post` 补了第 59 张，模板一行没改：

| 环节 | 实现 |
| --- | --- |
| 生成 | `scripts/gen-og-images.mjs`，无 npm 依赖；Node 22 + 本机 Chrome headless + CDP 的 `Page.setDocumentContent`，SVG / 封面 / 头像 base64 内联，标题按字数自适应字号 + `text-wrap: balance`，右侧放正文首个 `/img/*.svg` 插图卡，无插图时用封面；输出 JPEG q88 |
| 产物 | `assets/og/<slug>.jpg` × 59（本篇发布后）+ `assets/og/site.jpg`，约 5.2 MB，提交进仓库 |
| 模板 | `layouts/partials/head.html` 按 `path.Base (path.Dir .File.Path)` 取 slug → `resources.Get` → `fingerprint "sha256"` → 绝对 URL，始终输出 `og:image:width/height`=1200/630、`og:image:alt`、`twitter:image` |
| 配置 | `params.yml` 补 `twitter_card: summary_large_image`；`pjax.ts` selectors 补四个新增 meta；`static/_headers` 加 `/og/*` immutable |

内容哈希是关键：改图即换 URL，边缘的 immutable 缓存不会挡住更新，也不用给 CDN 写 purge 逻辑。旧域名时代的 `static/img/og-cover.png` 已删除（模板无引用；线上 CF 边缘仍可能软保留 200，但新逻辑不会再引用它）。

## 5. 补图复核：把新约定真正跑一遍

生成脚本是本机工具，CI 和 Cloudflare Pages 构建都不跑它，所以 README 里写死了一条约定：**新增文章或改标题 / 分类后要重跑脚本，并把 `assets/og/` 产物一起提交**，否则该篇静默回退到 `site.jpg`。

上线后按这条约定做了一次全量复核：

- 58 篇文章目录 ↔ 58 张 `<slug>.jpg` + `site.jpg` = 59 张，集合对比缺图 0、孤儿图 0；无草稿、无缺 `index.md` 的目录、`git status` 干净。
- `node scripts/gen-og-images.mjs` 全量重跑（58 张 + `site.jpg`，4.94 MB，7.1s），**59 个文件 SHA256 与重跑前逐字节一致** —— 既没有缺图，也没有因标题 / 分类改动而过期的图，因此无需提交或重新部署。
- 线上抽查日期最新的 8 篇，`og:image` 全部指向自身 slug 的指纹图，图片请求 8/8 返回 200。

「静默回退」是最值得防的一类问题：页面 200、审计全绿、只有分享卡片不对。写进 README 再加上一次可复跑的哈希对比，才算把这条约定闭环。本篇发布时就是按它执行的：跑 `--only=og-per-post` 生成单张图，与两篇 `index*.md` 放进同一个提交，上线后核对 `og:image` 路径里带 `og-per-post` 而不是 `site`。

## 6. 验证基线

| 检查面 | 结果 |
| --- | --- |
| `audit-og-thumb.mjs`（本地 / 线上） | 19/19：封面裁切与遮罩、暗色、移动无溢出、相关 3 图 lazy 加载、Pjax 跳相关卡片后 meta 各 1 且指向新 slug |
| `audit-reading.mjs` / `audit-optional-related.mjs` | 均 21/21（唯一失败项来自外部 busuanzi 偶发 ERR_BLOCKED_BY_ORB） |
| 全量文章页 | 116 个中英文文章页 `og:image` 均指向自身 slug，3 张相关缩略图齐全；非文章页用 `site.jpg`（本篇上线后为 118 个文章页） |
| 站内与资源 | 552 页 / 55,044 条引用 / 断链 0；SRI 23/23；CI success（本篇上线后基线会变，以发布前自检为准） |
| 体积 | `base.min.css` 52.3 KB、`post.min.css` 34.2 KB、`site-search.min.css` 1.3 KB；404 从约 123 KB 降到 52.3 KB |

本篇的站内跳转：

- 上一篇：[全绿之后还差三处：284 页体检、502 重试耗尽与多域 canonical](/p/green-but-not-done/) · [把 8 个坑写成手册：排障知识怎么从一次性复盘变成可复用资产](/p/pitfalls-playbook/)
- 同线索：[从 NXDOMAIN 到 280 页全绿：主域掉线、旧缓存错位与一次全站体检](/p/domain-cache-recovery/) · [上线前后逐项对账：README 975→127 行，站点 522→532 页](/p/readme-before-after/) · [性能账本](/p/perf-ledger/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 后续：[从 0/45 到 45/45：旧缓存、焦点环、暗色插图与文末节奏的收尾](/p/hidden-debt-sweep/)（旧缓存自愈、焦点环与暗色视觉收尾）
- 友链：[友情链接](/links/)

## 7. 一句话

进度条、CSS 分档、文末卡片和 OG 图看着是四件事，其实都在回答同一个问题：**这一页该带什么、不该带什么。** 把不该带的搬走，把该带的按 slug 精确补回来，再用一次逐字节复核确认没有静默回退 —— 站点才算从「页面能打开」走到「每一页都是完整的一页」。
