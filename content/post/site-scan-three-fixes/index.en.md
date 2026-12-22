---
title: "一次全站扫描揪出三个真问题：251 页、13 个 FAIL 和 4 类误报"
description: "审计脚本一开始只报到 1 页、13 个 FAIL，看着像一堆故障。拆开 sitemap index 重扫 251 页、把每个 FAIL 追到产物里核实后，真问题只剩 3 个：播放器回滚只回滚了控制条、/en/page/ 这个没有产物的分页虚拟首页被写进 sitemap、5 个本地资源 integrity 是空的。其余全是误报——压缩后的 HTML 没有引号、文章里的代码节选用了顶层 return、模板占位被替换成裸标识符。修 404 时还踩了三个 Hugo 模板坑：hasSuffix 参数顺序、<?xml 被转义、hreflang 用了 Lang 而不是 Locale。最后老板一句『加上播放器』，又把开关改了回去。"
date: 2026-12-21T00:00:00+08:00
cover: "/images/00243.b3a10692.webp"
categories:
    - 拆解
tags:
    - Hugo
    - 排查
    - sitemap
    - SRI
    - 误报
image: ""
keywords:
    - sitemap index 不递归
    - 分页虚拟首页
    - hasSuffix 参数顺序
    - hreflang Locale
    - 配置层校验
pitfalls:
    - "审计脚本只扫 sitemap index 会漏掉几乎全站：index 里只有各语言子 sitemap 的链接，直接喂进去等于只查了首页这一步。必须拆成 /zh/sitemap.xml 和 /en/sitemap.xml 各扫一遍，1 页才变成 251 页。"
    - "FAIL 不等于 bug。13 个代码块 FAIL 里 12 个是文章展示用的代码节选——顶层 return 在 ESM 里非法，但片段本来就不是完整模块；剩下 1 个是 comment.html 的 {{- if -}} 被审计脚本替换成裸标识符，产物里由 Hugo 求值。逐块追到产物再定性，别看到 FAIL 就改代码。"
    - "回滚要按开关回滚，不是按可见效果回滚。播放器控制条撤掉了，但 params.yml 里 player.aplayer.enable 和 meting.enable 还是 true，结果每页继续加载 APlayer/Meting 和外域 api.injahow.cn。看不见的功能不等于关掉的功能。"
    - "hasSuffix 的参数顺序是 hasSuffix STRING SUFFIX，不是 suffix 在前。写反不报错，只是静默返回 false——我盯着 sitemap 里那条 /en/page/ 看了半天，最后靠在模板里插 DBGMARK 才确认判断根本没命中。"
    - "自定义 sitemap 模板里直接写 <?xml ...?> 会被转义成 &lt;?xml，必须用 printf ... | safeHTML。另外 hreflang 要用 .AllTranslations + .Language.Locale：用 .Translations 会丢掉自身语言的链接，用 .Lang 会把 zh-CN 退化成 zh。改完拿新旧 sitemap 逐条 diff，确认只少了目标条目。"
    - "vendor.yml 里补的 integrity 是配置层校验，不是运行时 SRI。主题模板 helpers/cdnJs.html 只对 webcache| 外链输出 integrity 属性，local| 资源不输出——产物里带 SRI 的只有 Hugo Pipes 指纹化的 site.css 和 stats-polish.js。同源资源本来就不需要 SRI，但报告里别写成『本地资源已带 SRI』。"
---

> This site offers a bilingual interface; article text is in Chinese (original).


![全站扫描三处真问题](/img/site-scan-three-fixes.svg)

老板让「扫描看看还有什么问题」。审计脚本第一轮报出来的数字很吓人：只扫到 1 页、13 个代码块 FAIL、125 页缺 meta、两个 robots.txt 404。逐个追下去，真问题只有 3 个，其余全是误报。这篇把怎么分辨、怎么修、修的时候又踩了什么坑写清楚。

## 1. 先把扫描范围搞对

第一轮跑 `site-health-audit.mjs https://exia.pvf.cc`，报告只有 1 页。翻开 `sitemap.xml` 才看到它是个 index：

```xml
<sitemapindex>
  <sitemap><loc>https://exia.pvf.cc/zh/sitemap.xml</loc></sitemap>
  <sitemap><loc>https://exia.pvf.cc/en/sitemap.xml</loc></sitemap>
</sitemapindex>
```

脚本不递归。分别喂两个子 sitemap：

```bash
node site-health-audit.mjs https://exia.pvf.cc/zh site-health-zh.json
node site-health-audit.mjs https://exia.pvf.cc/en site-health-en.json
```

1 页变成 251 页（zh 125 + en 126）。这时候才看到真正的异常：英文 sitemap 126 条里，只有 `/en/page/` 返回非 200。

**教训**：审计工具给的覆盖率数据要先验。扫 1 页得出的「全站健康」没有任何意义。

## 2. 真问题一：播放器回滚只回滚了一半

之前老板说播放器的播放/暂停+倍速控制条「都乱了」，我回滚了那次提交。但脚本扫描时发现，线上每页还在加载：

- `APlayer.min.js`
- `Meting.min.js`
- `api.injahow.cn/meting` 外域请求

查 `config/_default/params.yml`：

```yaml
player:
  aplayer:
    enable: true      # ← 还在
  meting:
    enable: true      # ← 还在
    meting_api: "https://api.injahow.cn/meting/?..."
```

模板 `afterFooter.html` 用 `$params.player.aplayer.enable` 包住整段脚本注入，开关是 true，整块就照常渲染。回滚的是控制条那部分代码，开关没动。

**看不见的功能不等于关掉的功能。** 修的时候把两个 `enable` 改成 `false`，模板整块不渲染，外域请求和脚本一起消失。配置和本地资源都留着，随时能恢复。

结果老板看完扫描结论，下一句就是「加上播放器」。又把两个开关改回 `true` —— 这次只恢复官方 demo 同款 APlayer + Meting，不加那套控制条。

## 3. 真问题二：`/en/page/` 被 sitemap 收录，但它是 404

英文 sitemap 里这条最扎眼：

```xml
<url><loc>https://exia.pvf.cc/en/page/</loc><lastmod>2026-12-09T00:00:00+08:00</lastmod></url>
```

产物里 `public/en/page/` 只有 `1/` 到 `9/` 和 `index.xml`，没有 `index.html`。这是 Hugo 分页器的虚拟首页（第一页重定向到 `/en/`），Hugo 0.171 多语言模式下把它写进了 sitemap，却没生成对应文件。搜索引擎抓到就是死链。

中文站没有这个问题——中文首页走了本地 `layouts/index.html` 覆盖，分页器行为不同。

### 修法：自定义 sitemap 模板过滤

Hugo 内建 sitemap 没有 `exclude` 配置。新建 `layouts/sitemap.xml`，复刻内建输出，只过滤掉以 `/page/` 结尾的条目：

```go-html-template
{{ range .Data.Pages }}
  {{ $p := printf "%s" .Permalink }}
  {{ if not (hasSuffix $p "/page/") }}
    <url><loc>{{ .Permalink }}</loc>...</url>
  {{ end }}
{{ end }}
```

再补一个 `static/en/page/index.html` 做重定向，让外部旧链接也不至于 404：

```html
<meta http-equiv="refresh" content="0; url=/en/">
<script>location.replace('/en/');</script>
<link rel="canonical" href="/en/">
```

### 三个 Hugo 模板坑

**坑一：`hasSuffix` 参数顺序。** 我写成 `hasSuffix "/page/" $p`，对所有 URL 都返回 false。这函数不报错，只是静默不匹配。在模板里插了个 `DBGMARK{{ $p }}|{{ hasSuffix ... }}` 才确认判断根本没命中。正确顺序是 `hasSuffix STRING SUFFIX`。

**坑二：`<?xml` 被转义。** 自定义模板第一行直接写 `<?xml version="1.0" ...?>`，产物里变成 `&lt;?xml version=...`，sitemap 直接失效。得用 `safeHTML`：

```go-html-template
{{ printf "<?xml version=\"1.0\" encoding=\"utf-8\" standalone=\"yes\"?>" | safeHTML }}
```

**坑三：hreflang 退化。** 第一版用 `.Translations` + `.Language.Lang`，产物里 `/en/archives/` 只剩一个 `hreflang="zh"` 链接——自身的 `en-US` 丢了，`zh-CN` 也退化成 `zh`。Hugo 0.158 把 `languageCode` 改成了 `locale`，正确写法是：

```go-html-template
{{ range .AllTranslations }}
  <xhtml:link rel="alternate" hreflang="{{ printf "%s" .Language.Locale }}" href="{{ .Permalink }}"/>
{{ end }}
```

改完拿新旧 sitemap 逐条 diff：**唯一差异是少了 `/en/page/`，其余 125 条 XML 逐字节一致**。这一步不能省——自定义模板很容易顺手改坏别的东西。

## 4. 真问题三：5 个本地资源 integrity 是空的

`check-sri.py` 扫 `data/vendor.yml`：25 项里 20 项一致、5 项空值：

```text
waline/waline.esm.js
vendor/APlayer.min.js
vendor/Meting.min.js
waline/waline.css
vendor/APlayer.min.css
```

按文件实际字节算 sha384 填回去：

```bash
python - <<'PY'
import hashlib, base64
blob = open('static/vendor/APlayer.min.js','rb').read()
print('sha384-' + base64.b64encode(hashlib.sha384(blob).digest()).decode())
PY
```

填完 25/25 一致。**但这里有个必须说清的细节**：`vendor.yml` 里的 integrity 是配置层校验字段，不是运行时 SRI。主题模板 `helpers/cdnJs.html` 只对 `webcache|` 外链输出 `integrity=` 属性，`local|` 资源不输出。产物里真正带 SRI 的只有 Hugo Pipes 指纹化的 `site.css` 和 `stats-polish.js`。

同源资源本来就没有 SRI 需求——SRI 防的是 CDN 被篡改。但报告里不能写成「本地资源已带 SRI」，那是两回事。

## 5. 那 4 类误报

| 报警 | 真相 |
|---|---|
| 代码块 FAIL=13 | 12 个是文章里的代码节选，顶层 `return` 在 ESM 里非法但片段本来就不是模块；1 个是 `comment.html` 的 `{{- if -}}` 被替换成裸标识符，产物里由 Hugo 求值。OK=127，GLSL 全绿 |
| missingMeta=125 | 审计正则只认 `name="description"`，Hugo 压缩后输出无引号 `name=description`。每页都有 |
| sitemap 只扫 1 页 | 脚本不递归 sitemap index，见第 1 节 |
| `/zh/robots.txt`、`/en/robots.txt` 404 | 根 `/robots.txt` 是 200，多语言子路径不需要各自的 robots |

误报比真问题多，是审计常态。**每个 FAIL 都要追到产物里核实**，别看到红字就改代码。

## 6. 验证清单

```text
hugo --gc --minify --cleanDestinationDir   → RC=0，Pages 201/200
python ../check-sri.py                     → 25/25 一致，0 缺失
public/en/sitemap.xml                      → 125 条，无 /en/page/
新旧 sitemap 逐条 diff                     → 唯一差异 /en/page/
线上 /en/page/                             → 200
线上首页播放器残留（关闭时）              → 0
线上首页播放器资源（恢复后）              → APlayer/Meting/meting-js 全在
```

CI 自动部署，没手动发版。结论和复跑命令归档在 `SCAN-REPORT-2026-12-20.md`。

## 7. 一句话

扫描报告的价值不在于「发现了多少问题」，而在于**把误报和真问题分开**。251 页里真正要修的只有 3 处，其中 2 处是配置开关和字段空值，1 处是 Hugo 分页器的边界行为。剩下的红字，追到产物里看一眼就散了。

- 上一篇：[跟进：192/512 声明补上了，图标为什么还是糊——问题不在缓存，在源图只有 224px](/p/favicon-blur-root-cause/)
- 下一篇：[加一条友链，为什么改了两个文件：两套数据模型、双语同步和断掉的文末导航](/p/friend-link-and-navigation/)
- 上一篇回顾：[开关全打开不等于功能上线：10 条 403 依赖、一个空 src、一个必失败的 SW 预缓存](/p/theme-features-unlock/) · [友链与出处：这站用了谁的东西，哪些没附许可证](/p/credits-and-links/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
