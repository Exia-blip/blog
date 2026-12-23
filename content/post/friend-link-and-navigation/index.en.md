---
title: "加一条友链，为什么改了两个文件：两套数据模型、双语同步和断掉的文末导航"
description: "老板给了一个 URL，让加到友链。落地只有 2 行 Markdown，但动手前要确认当前生效的是 content/page/links 的普通列表，不是主题自带的 friendsLink shortcode 与 data/friends.yml；英文页要同步，全站定位是仅界面双语、正文中文原文，所以描述不翻译；两个文件都是 CRLF，插入时别留混合行尾。构建后还要在两页产物里 grep 目标域名才算验完。更值得收尾的是顺手查出来的另一件事：最近 4 篇文章的文末导航全部断成 0 条，而旧文有 4 条。这篇把一行改动和整张网接回去。"
date: 2026-12-22T00:00:00+08:00
cover: "/images/00243.b3a10692.webp"
categories:
    - 拆解
tags:
    - Hugo
    - 友链
    - i18n
    - 收尾
    - 内链
image: ""
keywords:
    - friendsLink shortcode
    - hugo.Data.friends
    - 双语文同步
    - CRLF 行尾
    - 文末导航
pitfalls:
    - "一个主题里可能同时存在两套友链数据模型。themes/hugo-theme-reimu/layouts/shortcodes/friendsLink.html 读的是 hugo.Data.friends（主题 data/friends.yml），输出卡片式列表；但本站 content/page/links/index.md 实际写的是普通 Markdown 列表，压根没调用这个 shortcode。改主题 data 文件夹不会上线，动手前先看产物用的是哪套。"
    - "开启 i18n 后，/links/ 和 /en/links/ 是两个独立的 content 文件，只改中文页英文页不会变。但全站定位已经明确为「仅界面双语、文章正文为中文原文」，所以英文页的友链描述也保持中文，不擅自翻译——本地化边界要和 `SELF-CLAIM-CLOSURE-2026-12-21.md` 里定下的口径一致，别一处改了另一处拧着。"
    - "两个友链文件都是 CRLF 行尾。用 LF 插入新行会留下混合行尾，git 还会刷 CRLF will be replaced by LF 警告。先检查行尾风格再编辑，保持原样最省事。"
    - "Hugo 构建 RC=0 只说明模板没报错，不代表目标页真的出现了新链接。要在 public/links/index.html 和 public/en/links/index.html 里分别 grep 目标域名，才算验证闭环。push 到 main 后由 Cloudflare Pages 自动部署，不手动发版。"
    - "连成网不是靠继续加文章解决的。最近 4 篇的文末导航块都是 0 条，而旧的 credits-and-links 有上一篇 / 下一篇 / 上一篇回顾 / 起点共 4 条。文章数量堆到 51 篇，跳转入口断了，读者只能靠站内搜索回到主线——这次补回导航，比再加一篇更有用。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

![加一条友链：两个文件、两套模型、一条断掉的导航](/img/friend-link-and-navigation.svg)

老板给了一个地址 `https://exia.de5.net/`，要求加进网站友链。改动落地是 2 行 Markdown，但真动手之前有几个坑要先排掉：这套主题里其实躺着两套友链模型，英文页是独立文件，两个文件还是 CRLF。顺手查文末导航时又发现一个更值得收尾的问题，一并记在这里。

## 1. 先分清哪套友链在生效

翻 `config/_default/params.yml` 只看到：

```yaml
# friend links
friends:
  shuffle: false  # whether to shuffle the friend links
```

只有开关，没有条目。主题的 `friendsLink.html` 读 `hugo.Data.friends`，对应的是主题目录下的 `data/friends.yml`——但全站 `data/` 里只有 `covers.yml`、`external.toml`、`vendor.yml`，没有 `friends.yml`。

再看 `content/page/links/index.md`，实际内容是三条普通 Markdown 列表：

```markdown
- [Hugo](https://gohugo.io/) —— 这站怎么长出来的
- [Hugo Theme Stack](https://github.com/CaiJimmy/hugo-theme-stack) —— 你现在看到的主题
- [Cloudflare Pages](https://pages.cloudflare.com/) —— 托管与 CDN
```

所以**当前生效的是内容文件里的 Markdown 列表**，不是主题的卡片 shortcode。改主题 `data/friends.yml` 不会有任何效果，这是最容易改错的地方。

## 2. 标题不是猜的，描述按内容定位

直接抓 `https://exia.de5.net/` 的页面标题，拿到「Exia 的博客」。正文是一组 Cloudflare Workers、D1、CSP nonce、搜索高亮 XSS 的拆解记录，和本站「记录、拆解、复现」的定位是同一路子，描述就写成「另一处技术拆解与复盘现场」。

于是两边的最终条目都是：

```markdown
- [Exia 的博客](https://exia.de5.net/) —— 另一处技术拆解与复盘现场
```

没有套 `rel="noopener nofollow noreferrer"` 那套卡片模板，因为 Markdown 渲染走的是站内默认链接规则，跟现有三条保持一致。

## 3. 双语文同步与 CRLF

站点开了中英双文，`/links/` 与 `/en/links/` 是两个独立 content 文件，必须各加一行。但英文页的友链描述**不翻译**——仓库根目录 `SELF-CLAIM-CLOSURE-2026-12-21.md` 对照表 里已经把口径定死为「仅界面双语，文章正文为中文原文」，51 篇英文页的提示都是这么写的，友链列表跟着保持一致，不制造第三套规则。

编辑前查了行尾：

```text
index.md     CRLF, ends_nl=True
index.en.md  CRLF, ends_nl=True
```

两个都是 CRLF。插入时沿用 `\r\n`，不留混合行尾，也不触发 git 的换行警告。

## 4. 验证清单与自动部署

```text
hugo --source blog --gc --minify --cleanDestinationDir  → RC=0，Pages 208(ZH)/207(EN)
grep -o 'exia.de5.net[^<"]*' public/links/index.html    → exia.de5.net/>Exia 的博客
grep -o 'exia.de5.net[^<"]*' public/en/links/index.html  → exia.de5.net/>Exia 的博客
git status --short                                      → 仅 2 个友链文件
git commit + push origin HEAD                           → 043f354 → main
```

Cloudflare Pages 接的是 `main` 分支，push 即触发部署，不手动发版。到这一步，老板交代的一行友链就算彻底落地了。

## 5. 真正要收尾的：断掉的文末导航

按上一轮「别再加文章数量，把短板收在收尾和连成网上」的判断，查了一下最近几篇的文末导航：

| 文章 | 文末导航条数 |
|---|---|
| [友链与出处](/p/credits-and-links/) | 4（上一篇 / 下一篇 / 上一篇回顾 / 起点） |
| [开关全打开不等于功能上线](/p/theme-features-unlock/) | 0 |
| [一个 favicon 换三轮](/p/favicon-avatar-mobile-icons/) | 0 |
| [跟进：图标为什么还是糊](/p/favicon-blur-root-cause/) | 0 |
| [一次全站扫描揪出三个真问题](/p/site-scan-three-fixes/) | 0 |

四篇新文各自孤立，连回 [自托管复盘](/p/self-host-migration/)、[全站扫描](/p/site-scan-three-fixes/)、[开站 4 天复盘](/p/four-days-review/) 和友链页的出口全断了。文章数堆到 51 篇，读者却只能靠站内搜索找主线——这正是「加文章」和「连成网」的差别。

这次把上面 4 篇的导航块补齐，本篇也自带导航：

- 上一篇：[一次全站扫描揪出三个真问题：251 页、13 个 FAIL 和 4 类误报](/p/site-scan-three-fixes/)
- 下一篇：[把最后一首外部请求拆掉：152 首歌单搬进站内，外加混合内容与 CF 回 404 两个坑](/p/meting-playlist-localize/)
- 上一篇回顾：[开关全打开不等于功能上线](/p/theme-features-unlock/) · [友链与出处：这站用了谁的东西，哪些没附许可证](/p/credits-and-links/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)

想看这次一行改动对应的完整校验过程，见 [一次全站扫描揪出三个真问题](/p/site-scan-three-fixes/) 的第 6 节；想看双语口径怎么定的，见 仓库根目录 `SELF-CLAIM-CLOSURE-2026-12-21.md` 对照表。

## 6. 一句话

加一条友链只要 2 行，但「改对地方、双语同步、验到产物、接回导航」才算一次完整收尾。**数量不是短板，断掉的入口才是。**
