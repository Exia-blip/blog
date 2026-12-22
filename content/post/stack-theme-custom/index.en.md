---
title: "Stack 主题改造：把默认卡片流改成我想要的样"
description: "不改主题源码，用 Hugo 的覆盖机制把头像、字体、页脚、OG 和 GDPR 全部换成自己的。"
date: 2026-11-26T21:00:00+08:00
cover: "/images/00243.b3a10692.webp"
categories:
    - 折腾
tags:
    - Hugo
    - Stack
image: ""
keywords:
    - Hugo
    - Stack
    - 主题定制
pitfalls:
    - "把覆盖模板放进主题的 `layouts/` 里，主题一升级全部被冲掉。站点覆盖必须放**站点根目录**的 `layouts/`，路径与主题内完全一致。"
    - "`data/external.toml` 是**文件级替换**，不是按键合并。复制主题全文后只改目标段，漏掉任何一段都会让对应 CDN 资源消失。"
    - "头像放 `static/` 拿不到图片宽高，主题的 `helper/image.html` 走资源管道，必须放 `assets/`。"
    - "页脚脚本别直接塞 `custom.html`，它输出在 `</body>` 前，视觉上贴边。结构要另开一个 partial，插到 `site-footer` 里。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

Stack v4 的默认卡片流已经很好看，但「好看」和「是自己的」是两回事。这套博客最后没有 fork 主题、没有改一行主题源码，全部靠 Hugo 的覆盖机制完成。

## 覆盖优先级

Hugo 找模板的顺序是：**站点 `layouts/` → 主题 `layouts/`**。只要路径和文件名完全一致，站点版本就赢。

```text
# 主题原版
themes/hugo-theme-stack/layouts/_partials/footer/footer.html
# 站点覆盖，生效
layouts/_partials/footer/footer.html
```

本次覆盖的文件：

| 文件 | 干什么 |
| --- | --- |
| `layouts/baseof.html` | 插入顶部公告条钩子 |
| `layouts/rss.xml` / `sitemap.xml` | 日期格式走自定义配置 |
| `layouts/_partials/footer/{footer,extra,custom}.html` | 结构 / 脚本分离 |
| `layouts/_partials/head/{custom,custom-font}.html` | 统计埋点 / 字体预加载 |
| `layouts/_partials/head/opengraph/provider/*.html` | OG 图回退 |
| `layouts/_partials/comments/provider/waline.html` | 评论客户端本地化 |
| `layouts/_partials/article/article.html` | 文末「踩坑记录」块 |

升级主题时只需要 `git diff` 这些同名文件，看主题改了什么，再决定要不要同步。

## 视觉层：头像、字体、配色

侧栏头像换成 `assets/img/avatar.png`（512×512），右下角加一个 ⚡ 圆标。`params.sidebar.emoji` 填表情即可，留空整个圆标不渲染——文档写的是 "above the avatar"，实际 CSS 定位在右下角，别被文档带偏。

字体全自托管，不请求 Google Fonts：

- `static/fonts/` 放 woff2（Inter + JetBrains Mono 的 latin 子集）
- `assets/scss/custom.scss` 里 `@font-face` + 覆盖 `--base-font-family`
- 中文走系统字体栈，不塞 CJK webfont（一个文件 5 MB 起）

配色方案只有两个键：

```toml
[params.colorScheme]
    toggle = true
    default = "auto"
```

`default` 只在首次访问时生效，用户手动切过之后以 localStorage 为准。想锁死配色就把 `toggle` 设为 `false`。

## 结构层：页脚与文章末尾

主题的 `footer/custom.html` 输出在 `</body>` 前，只适合放脚本。可见结构另开 `footer/extra.html`，在覆盖后的 `footer.html` 里、`</footer>` 前调用——这样它和版权行同处 `site-footer`，横向对齐天然一致。

文章末尾的「踩坑记录」做成了模板自动注入，而不是每篇手写一段。文章 front matter 写：

```yaml
pitfalls:
    - "Hugo 的 `enableGitInfo` 写在 `[outputs]` 后面会静默失效。"
    - "TOML 顶层键必须在第一个 `[table]` 之前。"
```

`layouts/_partials/article/components/pitfalls.html` 读取这个数组并渲染成统一样式，没有 `pitfalls` 字段的文章不输出任何东西。这样「固定加一段」不会靠人记住。

## 社交层：OG 与评论

主题把 `twitter:card` 包在 `if $image` 里，文章没填 image 时分享出去什么预览都没有。修法是给站点加一个兜底图：

```toml
[params.opengraph]
    image = "/img/og-cover.png"
```

然后在 `layouts/_partials/head/opengraph/provider/base.html` 里用 `default .Site.Params.opengraph.image .Params.image` 回退，页面 front matter 的 image 优先。

评论从 Giscus 换成了自托管 Waline（Cloudflare Workers + D1），客户端和 emoji 全放在 `static/waline/`。主题模板写死了 unpkg 地址，同样用同名文件覆盖掉。

## 合规层：GDPR

启用 Cookie 横幅后，主题的 consent 门控只覆盖 Google Analytics——本站的统计是自建 Worker，默认会绕过横幅直接上报。所以在 `head/custom.html` 里自己接事件：

```js
window.addEventListener('onCookieConsentChange', function (e) {
    if (e.detail && e.detail.analytics) send();
});
```

评论区不需要自己写：主题的 `comments/include.html` 会把评论区放进 `<template>`，等 `functional` 同意后再挂载。

实测结果：新访客打开页面不发统计请求；点「全部接受」后统计计数 +1；点「仅必要」则永远不发。

## 什么时候不该这么改

如果你的站点只是想写文章，主题默认配置已经够用。覆盖模板的代价是每次主题升级都要做一次 diff——这套站点目前维护 11 个覆盖文件，属于「可控但不再无脑」的状态。真要省心，就只在 `params.toml` 里调参数，别碰模板。

- 上一篇：[Hugo + Stack + Cloudflare Pages 部署笔记](/p/hugo-stack-cf-pages/)
- 下一篇：[Hugo 图片处理实战：WebP + srcset + 懒加载](/p/hugo-image-pipeline/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
