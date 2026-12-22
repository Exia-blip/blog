---
title: "改一个字母，重写 211 个文件：Hugo 的增量构建到底增量在哪"
description: "425 个产物文件，改一句正文后 211 个被重写，真正变字节的只有 10 个；什么都不改重跑一次，照样 211 个重写。用 mtime、字节数和 --logLevel info 的分段耗时，拆开 Hugo 0.171 的「增量」到底省了什么、又不省什么。"
date: 2026-12-11T00:41:00+08:00
cover: "/images/00241.0a3fa808.webp"
lastmod: 2026-12-11T00:41:00+08:00
categories:
    - 拆解
tags:
    - Hugo
    - 构建
    - 缓存
    - 性能
image: ""
keywords:
    - Hugo 增量构建
    - resources/_gen
    - partial rebuild
    - 构建耗时分解
---

> This site offers a bilingual interface; article text is in Chinese (original).

之前为了省 Cloudflare Pages 的 500 次/月构建配额，试过一条路：让构建变快，最好只重建改过的那一页。结论先说死——**Hugo 的「增量」只发生在资源管道，页面渲染每次都是全量**。下面是我在本站（132 页、425 个产物文件）上量出来的账。

![425 个产物里 211 个被重写，只有 10 个字节真变；800 毫秒的分段构成](/img/hugo-incremental-build.svg)

## 先把三种「增量」拆开

「Hugo 支持增量构建」这句话能指三件完全不同的事，混在一起就没法讨论：

| 层 | 机制 | 存在吗 |
|---|---|---|
| 资源管道 | `resources/_gen` 缓存 `toCSS`、`js.Build`、图片处理的产物 | 有，跨进程有效 |
| 页面渲染 | 判断哪些 Page 的输入变了，只重渲染那几页 | 没有，每次全量 |
| 开发服务器 | `hugo server` 的内存重建 + 浏览器热重载 | 有，但只在 server 模式 |

所以「改一篇文章只重建一页」这个期待，本身就落错了层。下面用三组实验证明第二行确实不存在。

## 实验一：什么都不改，重跑一次

```bash
find public -type f -printf '%P\t%T@\n' | sort > /tmp/m0.txt
hugo --gc --minify
find public -type f -printf '%P\t%T@\n' | sort > /tmp/m1.txt
```

结果：

```
产物文件总数      425
mtime 变化        211
其中 index.html   152
静态文件变化      0
```

什么都没改，211 个文件的时间戳照样被刷新——152 篇文章/列表页的 `index.html`，加上 RSS、JSON 索引、sitemap 一类。只有 `static/` 下的 214 个静态文件完全没动（Hugo 只复制，不渲染）。

也就是说，Hugo 每次运行都会把 211 个渲染产物重新走一遍模板、重新 `--minify`、重新写盘。它不会去比对「这页的输入有没有变」。

## 实验二：改一句正文，多少文件真的变了

mtime 只能说明「被写过」，不能说明「内容变了」。把统计口径换成字节数：

```bash
find public -type f -printf '%P\t%s\n' | sort > /tmp/s0.txt
printf '\n补一段用于测试的字。\n' \
  >> content/post/curl-false-negatives/index.md
hugo --gc --minify
find public -type f -printf '%P\t%s\n' | sort > /tmp/s1.txt
join -t$'\t' -j1 /tmp/s0.txt /tmp/s1.txt | awk -F'\t' '$2!=$3'
```

20 个字进去，字节真正变化的文件是 **10 个**：

```
p/curl-false-negatives/index.html      文章本身
tags/curl/index.xml                    5 个 tag 的 RSS
tags/http/index.xml
tags/缓存/index.xml
tags/排查/index.xml
tags/cloudflare/index.xml
categories/拆解/index.xml               分类 RSS
index.xml                              全站 RSS
post/index.xml                         文章列表 RSS
search/index.json                      搜索索引
```

重写 211 个，10 个有意义。剩下 201 个文件的字节一个都没变，只是被覆盖了一遍。这就是「全量渲染 + 全量写盘」的形状：代价付了，收益没有。

题外话：这 10 个文件的分布正好画出了 Hugo 的依赖图——正文 → 该文章页 → 它所属的 tag RSS → 分类 RSS → 全站 RSS → 搜索索引。改正文会让整条链上的 RSS 都变，因为 RSS 里带全文摘要。

## 实验三：改模板，影响面是另一条曲线

同一套口径，改 `layouts/_partials/footer/footer.html` 里的一个可见字符：

```
改 footer 模板 → 字节变化 107 / 425
```

107 正好是所有带页脚的 HTML 页面。模板改动的影响面是「模板被谁 include」，正文改动的影响面是「内容进了谁的聚合」。两条曲线完全不同，这也解释了为什么改主题样式类的东西总是「全站都变了」。

## 实验四：冷缓存和热缓存，差多少

既然页面渲染是全量，那 `resources/_gen` 这张缓存表到底值多少钱？删掉它再构建，连续三次：

```bash
for i in 1 2 3; do
  rm -rf resources/_gen
  hugo --gc --minify
done
```

| 条件 | 三次耗时 |
|---|---|
| 热缓存（`resources/_gen` 存在） | 801 / 785 / 802 ms |
| 冷缓存（每次删掉） | 801 / 803 / 877 ms |
| `--ignoreCache`（连 Hugo 自己的缓存一起忽略） | 1321 ms |

冷热差异在噪声里。原因很朴素：这个站的 `resources/_gen` 只有 61 KB，命中与不命中省的是一百多毫秒的 SCSS 编译，而页面渲染本身就占了 500 ms 以上。

`--ignoreCache` 那次 1321 ms 的增量也不是缓存失效造成的，是 Dart Sass 冷启动——每次调用 `sass.bat` 要拉起一个 Dart 进程，实测单次编译 194 ms（9,743 B SCSS → 9,296 B CSS）。三次里第一次撞上进程冷启动，就多出来五百毫秒。

## 800 毫秒花在哪：日志分段

`--logLevel info` 会把构建按子步骤打点。改一篇文章后的一次构建：

```
collect files     41 files / 41 pagesources        15.28 ms
render html                                        425.57 ms
render json                                         32.05 ms
render rss                                          64.06 ms
render pages      156 content 105                  522.23 ms
```

四项相加：collect 15 + render 522 = 537 ms，再加 SCSS 的 194 ms ≈ 731 ms，剩余是写盘、minify、模块初始化。**渲染占七成，资源管道占两成半。**

`156 content 105` 这两个数也值得看一眼：一次构建渲染 156 个页面、其中 105 个是内容页。改一页，还是渲染 156 页。

## Cloudflare Pages 那边，这张缓存表根本不存在

这是最容易被忽略的一点：本站的 `.gitignore` 里有

```
/resources/_gen/
```

`git ls-files resources/_gen` 返回 0。也就是说 **Pages 每次构建拿到的都是一份没有 `resources/_gen` 的仓库**，冷启动，`--ignoreCache` 那个量级。本地看到的 800 ms 是热缓存下的数字，不能拿来估算线上。

顺带一个推论：想「靠提交缓存目录让线上构建变快」是行不通的——`resources/_gen` 里的路径带指纹，指纹依赖文件内容和 Hugo 版本，跨版本、跨机器命中率很低；真提交进去还会让仓库体积随每次构建膨胀。我试过一版，增量只有一两百毫秒，直接把 `.gitignore` 改回去了。

## 结论

1. **页面渲染没有增量**。Hugo 0.171 在非 server 模式下不做 per-page 脏检查，425 个产物里 211 个每次重走模板。
2. **资源缓存有增量，但在这个站的尺度上不值钱**。61 KB 缓存、194 ms 的 Sass 编译，省下来也在噪声内。
3. **要省 Pages 配额，只能「不构建」，不能「构建得更快」**。这也是我最后走 `[CF-Pages-Skip]` 这条路的原因——把一个 800 ms 的构建优化掉 20%，不如把一次构建整个跳过。
4. 站点大到 1000 页以上时，账会变。那时值得考虑 `--renderSegments` 拆分、多语言分站点构建、或者干脆把内容拆成多个仓库各自部署。132 页这个量级，全量重建就是最优解。

## 复现清单

```bash
# 1. 无改动重跑，看 mtime 重写面
find public -type f -printf '%P\t%T@\n' | sort > /tmp/m0.txt
hugo --gc --minify
find public -type f -printf '%P\t%T@\n' | sort > /tmp/m1.txt
join -t$'\t' -j1 /tmp/m0.txt /tmp/m1.txt \
  | awk -F'\t' '$2!=$3' | wc -l

# 2. 改一句正文，看字节变化面
find public -type f -printf '%P\t%s\n' | sort > /tmp/s0.txt
hugo --gc --minify
find public -type f -printf '%P\t%s\n' | sort > /tmp/s1.txt
join -t$'\t' -j1 /tmp/s0.txt /tmp/s1.txt | awk -F'\t' '$2!=$3'

# 3. 冷热缓存对照
rm -rf resources/_gen && hugo --gc --minify      # 冷
hugo --gc --minify                                # 热
# 连 Hugo 内部缓存一起忽略
hugo --gc --minify --ignoreCache

# 4. 分段耗时
hugo --gc --minify --logLevel info \
  | grep -E "step (process|render)"

# 5. 单一资源编译成本
sass --no-source-map assets/scss/custom.scss /tmp/o.css
```

注意第 1 步和第 2 步都要在 `hugo` 之后立刻取样，中间别插别的写盘操作，否则 mtime 统计会被干扰。

## 这条线的其他文章

- 上一跳：[拆 Hugo 渲染 pipeline](/p/hugo-render-pipeline/) · [模板查找顺序](/p/hugo-template-lookup/)
- 下游：[拆 Cloudflare Pages 的构建](/p/pages-build-deploy/) · [Pages 额度实测](/p/cf-pages-quota/)
- 同类账本：[这个博客的性能账本](/p/perf-ledger/) · [缓存键不是 URL](/p/cache-key/)
- 全局位置：[从 URL 到像素](/p/url-to-pixel/)

- 上一篇：[拆 Hugo 的模板查找顺序：为什么站点根的同名文件会赢](/p/hugo-template-lookup/)
- 下一篇：[HTTP/2 在这条链路上省了什么：13 个请求，1 条连接](/p/http2-single-connection/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
