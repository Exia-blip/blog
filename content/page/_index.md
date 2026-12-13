---
title: "页面"
# 这层只是给 about/labs/links/search 提供父目录，本身不该成为一个页面：
# 不渲染、不进列表、不进 sitemap。否则 /page/ 会是个空壳，Hugo 还会报缺模板。
build:
  render: never
  list: never
---
