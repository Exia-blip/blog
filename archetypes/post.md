---
title: "{{ replace .File.ContentBaseName "-" " " | title }}"
description:
date: {{ .Date }}
categories:
    -
tags:
    -
# SEO 关键词数组；主题 head 会输出 <meta name="keywords">
keywords:
    -
image:
# 文末统一渲染「踩坑记录」，没有内容就留空数组（本站扩展字段）
pitfalls:
    -
# 以下四键为 Stack 文档列出的 front matter 开关；留空即走 config/_default/params.toml
math:
toc:
readingTime:
license:
comments: true
draft: true
---
