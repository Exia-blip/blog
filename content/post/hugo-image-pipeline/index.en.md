---
title: "Hugo 图片处理实战：WebP + srcset + 懒加载"
description: "把一张图变成响应式 srcset，顺带搞清楚 page bundle 和 assets 的分工。"
date: 2026-11-27T20:00:00+08:00
cover: "/images/00057.63eaa41f.webp"
categories:
    - 折腾
tags:
    - Hugo
    - 图片
    - 性能
image: ""
keywords:
    - Hugo
    - 图片
    - 性能
pitfalls:
    - "图片放 `static/` 就只是原样拷贝，Hugo Pipes 拿不到。`resources.Get` 的路径始终相对 `assets/`。"
    - "`Resize` 只改尺寸，`Fill` 会裁剪。封面图要固定比例用 `Fill`，正文图保持原比例用 `Resize`。"
    - "AVIF 编码慢得离谱，本地构建几十张图会明显卡住。先只开 WebP，等图片数量上来再评估。"
    - "响应式图必须写 `sizes`，否则浏览器会按 100vw 选最大的那张，srcset 等于白做。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

Stack v4 用 Hugo 内置图片管道处理封面和正文图，构建时自动生成响应式尺寸。这套机制不用装任何插件，但有几个概念不先说清楚就会踩坑。

## 图片放哪里

| 位置 | 行为 | 能否被 Hugo 处理 |
| --- | --- | --- |
| `static/` | 原样拷到 `public/` | 否 |
| `assets/` | 走资源管道 | 是 |
| 文章目录下的 page bundle | 作为页面资源 | 是 |

`resources.Get` 的相对路径永远从 `assets/` 开始：

```go-html-template
{{ $img := resources.Get "img/cover.jpg" }}
{{ $webp := $img.Resize "800x webp" }}
<img src="{{ $webp.RelPermalink }}"
     width="800" height="{{ $webp.Height }}">
```

文章专属的图更适合 page bundle：

```text
content/post/my-post/
├── index.md
└── cover.jpg
```

在文章里用 `{{ .Resources.Get "cover.jpg" }}` 取到，不污染全局 `assets/`。

## 响应式 srcset

生成多个宽度并交给浏览器选：

```go-html-template
{{ $img := .Resources.Get "cover.jpg" }}
{{ $widths := slice 480 800 1600 }}
{{ $srcset := slice }}
{{ range $widths }}
    {{ $r := $img.Resize (printf "%dx webp" .) }}
    {{ $srcset = append $srcset
        (printf "%s %dw" $r.RelPermalink .) }}
{{ end }}
<img
    src="{{ ($img.Resize "800x webp").RelPermalink }}"
    srcset="{{ delimit $srcset "," }}"
    sizes="(max-width: 768px) 100vw, 800px"
    loading="lazy"
    decoding="async"
    alt="{{ .Params.alt }}"
>
```

`sizes` 必须与页面实际布局一致。写了 `sizes` 浏览器才知道视口多大，否则默认按 100vw 选最大的图。

## 懒加载与占位

正文图片加 `loading="lazy"` 就够了，首屏图不要加——会拖慢 LCP。宽高一定要写，否则图片加载完会撑开布局，CLS 直接爆掉。

低质量占位图（LQIP）可以这样生成：

```go-html-template
{{ $blur := $img.Resize "20x" }}
<img src="{{ $blur.RelPermalink }}"
     data-src="{{ $webp.RelPermalink }}"
     class="lazyload">
```

不过这要额外配 IntersectionObserver，静态博客通常不值得。Stack 自带的懒加载已经够用。

## 本站的实际配置

```toml
[params.imageProcessing]
    autoOrient = false

    [params.imageProcessing.content]
        enabled = true
        widths = [800, 1600, 2400]

    [params.imageProcessing.thumbnail]
        enabled = true
```

`autoOrient` 按 EXIF 旋转照片，手机拍的图建议开。`widths` 是 srcset 的档位，改之前先想清楚访客的屏幕分布——四档以上收益很小，构建时间却线性上涨。

## 什么时候关掉

图片多到构建超过一分钟就该权衡了。把 `content.enabled` 和 `thumbnail.enabled` 都设为 `false`，Hugo 直接用原图，构建速度立刻回来。对于以代码为主的技术博客，这往往是正确的取舍。

- 上一篇：[Stack 主题改造：把默认卡片流改成我想要的样](/p/stack-theme-custom/)
- 下一篇：[给博客做性能优化：移动端 Lighthouse 99 分是怎么来的](/p/lighthouse-mobile/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
