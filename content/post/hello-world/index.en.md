---
title: "开始写吧"
description: "第一篇文章，以及这个博客长什么样"
date: 2026-11-24T10:00:00+08:00
cover: "/images/00057.63eaa41f.webp"
categories:
    - 记录
tags:
    - Hugo
image: ""
keywords:
    - Hugo
    - 博客
---

> This site offers a bilingual interface; article text is in Chinese (original).

这篇文章是为了让站点不是空壳。删掉它，然后写自己的东西。

## 目录结构

```text
blog/
├── archetypes/          # 新建文章的模板
├── content/
│   ├── post/            # 文章，一篇文章一个目录
│   └── page/            # 独立页面：about / archives /
│                        # search / links
├── themes/
│   └── hugo-theme-stack/  # Stack 主题 v4
├── static/              # 直接拷贝到根目录的文件
├── config/_default/     # 全部配置：hugo / params / menu / languages
│                        # markup / related
└── public/              # 构建产物（gitignore）
```

## 写一篇新文章

```bash
hugo new content post/my-post/index.md
```

生成的文件带好 front matter，`draft: true` 记得改掉。

## 本地预览

```bash
hugo server -D --navigateToChanged
```

打开 <http://localhost:1313>，改文件会自动刷新。

## front matter 常用字段

| 字段 | 作用 |
| --- | --- |
| `title` | 标题 |
| `description` | 摘要，用于列表页和 SEO |
| `date` | 发布时间 |
| `categories` | 分类，支持层级（`A/B/C`） |
| `tags` | 标签 |
| `image` | 文章封面图路径 |
| `draft` | 草稿，`hugo server -D` 才显示 |
| `math` | 是否加载 KaTeX 数学公式 |
| `comments` | 是否显示评论区 |

## 数学公式

行内 $E = mc^2$，块级：

$$
\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}
$$

## 代码块

```python
def hello(name: str) -> None:
    print(f"hello, {name}")
```

就这样。开写。

- 下一篇：[Hugo + Stack + Cloudflare Pages 部署笔记](/p/hugo-stack-cf-pages/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
