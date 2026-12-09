---
title: "搜索"
slug: "search"
layout: "search"
description: "站内全文搜索"
date: 2026-12-08
# 功能页，无正文内容：不进 sitemap，并输出 noindex（layouts/_partials/head/custom.html 读这个键）
noSitemap: true
menu:
    main:
        identifier: search
        name: 搜索
        weight: -80
        params:
            icon: search
outputs:
    - html
    - json
---
