---
title: "开关全打开不等于功能上线：10 条 403 依赖、一个空 src、一个必失败的 SW 预缓存"
description: "按官方清单核完 39 项功能，老板一句『能开的 8 项都开』。改 8 个 true 只花五分钟，时间全花在后面：10 条 vendor 映射仍指向实测 403 的 CDN，已开启的 material_theme 一直在从那里加载；Live2D 的 src 被拼成站点根；Service Worker 的预缓存清单里躺着两个指纹化后根本不存在的 CSS。从配置一路验到产物，把四道关卡逐层拆开。"
date: 2026-12-19T00:15:00+08:00
cover: "/images/00247.82ea3f60.webp"
categories:
    - 拆解
tags:
    - Hugo
    - 主题配置
    - Service Worker
    - 性能
    - 排查
image: ""
keywords:
    - webcache 403
    - vendor 本地化
    - Live2D 空 src
    - cache.addAll
    - Algolia 骨架
pitfalls:
    - "enable: true 只说明模板愿意加载。依赖能不能到、脚本地址对不对、安装清单全不全，是三道独立的关卡；只改开关然后看一眼页面『没崩』，等于没验。"
    - "主题 vendor 表默认全走 npm.webcache.cn，该源对非浏览器 UA 返回 403。新开一个功能先查它的 vendor 源，别等线上出现空功能才回头找。"
    - "已经开启的功能也要复查依赖地址：material_theme 一直是 true，但脚本从 403 的 CDN 拉，全站 304 个页面各失败一次，外观上只表现为『主题色好像没生效』。"
    - "模板 helper 的参数名必须和下游读取的 key 对齐。主题给 cdnJs 传 item，而 js.html 只读 src，结果空 src 被 absURL 补成站点根 —— 生成 HTML 里出现 src=https://你的域名/ 就是这类静默失败的指纹。"
    - "Service Worker 的 cache.addAll 是原子操作：清单里有一个 404，整个安装就失败。CSS 走 Hugo Pipes 指纹后，写死的 css/main.css 必然不存在；预缓存清单必须逐个核对产物。"
    - "统计数字对不上时先确认两边是不是同一套数据源，再动代码。页面显示的不蒜子站点计数与预期差一个量级，说明取数来源不同，不是格式化逻辑的问题。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

> 上一轮把主题官方清单 39 项逐条核了一遍：18 项已启用、8 项支持但未启用、7 项按设计关闭、6 项部分启用。老板丢来一句「能立刻开的 8 项都开」，我改了 8 个 `false → true`，五分钟收工——然后花了两个小时把功能真正弄上线。

![主题功能全开的四道关卡](/img/theme-features-unlock.svg)

## 先说结论：开关只是第一道关

把配置改完，构建也能过。但构建成功只证明 Hugo 没报错，不证明浏览器里功能真的跑起来了。这 8 项从配置到可用，中间还隔着三道关：

| 关卡 | 失败形态 | 能不能从构建日志看出来 |
|---|---|---|
| ① 开关 | 模板根本不输出脚本 | 不能，但配置可查 |
| ② 依赖源 | 脚本 403，功能静默缺席 | **不能**，Hugo 不管 CDN 可达性 |
| ③ 脚本地址 | `src` 指向站点根 | **不能**，HTML 语法完全合法 |
| ④ 安装清单 | Service Worker 永远装不上 | **不能**，404 发生在浏览器运行时 |

四道关里只有第一道在构建期可见。剩下三道，必须看产物、看生成 HTML、看浏览器行为。

## 第一关：8 个开关

改动集中在 `params.yml`，全是布尔值：

```yaml
footer:
  busuanzi: true              # 不蒜子站点 PV / UV
math:
  katex:
    enable: true              # 文章 math: true 即渲染公式
article_copyright:
  enable: true                # 文末版权块
share: [weibo, qq, weixin]    # weixin 走二维码海报
pjax:
  enable: true
service_worker:
  enable: true
live2d:
  enable: true
```

Mermaid 是例外：主题按文章 front matter 的 `mermaid: true` 门控加载，当前 0 篇文章用到，所以开关本身不需要改——它早就是「支持」状态。

Algolia 也留到最后：骨架已经完整，但三个凭证位还空着，`enable` 保持 `false`。拿占位凭证去请求 Algolia，只会在控制台收获一串 400。

## 第二关：10 条依赖全指向 403

主题的 `data/vendor.yml` 是一张第三方依赖地址表，默认前缀 `webcache` 指向 `npm.webcache.cn`。这个源在此前的排查里已经实测过：**对非浏览器 UA 一律 403**，0.04–0.28 秒返回。之前只把用到的 9 条本地化了，这次新开的 8 项又带来 10 条：

```yaml
mermaid:      webcache|mermaid@11.16.0/dist/mermaid.min.js
pjax:         webcache|theme-shokax-pjax@0.0.3/dist/index.umd.js
qrcode:       webcache|qrcode@1.5.1/build/qrcode.js
snapdom:      webcache|@zumer/snapdom@1.9.14/dist/snapdom.min.js
algolia:      webcache|algoliasearch@4.17.1/dist/algoliasearch-lite.umd.js
instantsearch: webcache|@reimujs/instantsearch.js@4.57.0-beta.1/...
katex:        webcache|katex@0.16.47/dist/katex.min.js
katex_auto_render: ...
live2d:       fastly_jsdelivr_gh|D-Sketon/plugin-live2d/...
material_theme: webcache|material-theme@1.0.0/dist/material-theme.umd.js
```

全部改成 `local|` 前缀，文件落到 `static/vendor/` 或 `static/live2d/`。SRI 不能照抄原值——本地 KaTeX 的字节和 CDN 上那版不一样，哈希自然不同，逐条重算：

```bash
openssl dgst -sha384 -binary static/vendor/mermaid.min.js | openssl base64 -A
```

### 顺手挖出一个已经坏了很久的功能

`material_theme` 原本就是 `enable: true`，动态主题色一直在用——但它的脚本地址是上面那条 webcache。也就是说：**全站 304 个页面，每页都发了一次 403 请求**，主题色脚本从来没成功执行过。表面上只是「颜色好像没按 demo 变」，没有任何报错。

这类问题最容易漏，因为功能开关是对的、配置也是对的，坏的是它背后那张依赖表。把它一起本地化之后，生成页里 `npm.webcache.cn` 的引用从 304 处降到 0。

## 第三关：Live2D 的 src 被拼成站点根

开关打开，构建通过，页面里却找不到 Live2D 脚本。生成的 HTML 长这样：

```html
<script>
  var setupLive2d = () => {
    live2d.init("/live2d/", {themeTipsPath: ""});
  }
</script>
<script src=https://exia.pvf.cc/ async onload=setupLive2d()
        integrity=sha384-... crossorigin=anonymous></script>
```

`src` 是站点根，不是脚本路径。原因在两层模板之间：

1. `afterFooter.html` 给 `cdnJs` 传了 `"item" $js.live2d.js`，想用它覆盖默认地址；
2. `cdnJs.html` 把这个 `item` 塞进 `$extra`，但下游 `js.html` 读的 key 是 **`src`**，根本没有 `item`；
3. `src` 为空，`absURL` 把它补成 `baseURL`，于是浏览器拿到了首页地址当脚本。

内联的 `setupLive2d` 倒是正常输出了——所以页面看起来「有 Live2D 代码」，只是真正干活的库从来没加载。

修法不需要动主题模板，给 vendor 映射补一个 `src` 字段即可，让 `cdnJs` 自己算对：

```yaml
live2d:
  src: local|live2d/js/live2d-autoload.js   # 关键：cdnJs 只认这个 key
  base: local|live2d/
  js: local|live2d/js/live2d-autoload.js
```

重新构建后，`src=/live2d/js/live2d-autoload.js`，脚本才真正到位。

**指纹**：生成 HTML 里出现 `src=https://你的域名/` 这种「空路径被补成站点根」的形态，先怀疑 helper 之间参数名对不上。

## 第四关：Service Worker 的原子失败

SW 的预缓存清单写在主题 `assets/js/sw.ts` 里：

```ts
const preCache = [
  '{{ "images/taichi.png" | relURL }}',
  '{{ "css/loader.css" | relURL }}',
  '{{ "css/main.css" | relURL }}',
  '{{ "js/main.js" | relURL }}',
  "{{ .Site.Params.banner | relURL }}",
];
```

前两个 CSS 路径在主题原站存在，在本站不存在——本站 CSS 全走 Hugo Pipes 指纹：

```text
/css/loader.min.14df05c0....css
/css/main.min.0fccf052....css
/css/site.min.49b3bdb7....css
```

`cache.addAll(preCache)` 是原子的：清单里任何一个请求失败，整个 Promise 拒绝，SW **永远停留在安装失败状态**。页面上不会有任何提示，只有控制台一行注册失败日志。

修法是把清单缩到确实存在的资源，样式表交给运行时的 fetch 策略按需缓存：

```ts
const preCache = [
  '{{ "images/taichi.png" | relURL }}',
  '{{ "js/main.js" | relURL }}',
  "{{ .Site.Params.banner | relURL }}",
];
```

构建后逐个核对：

```text
/images/taichi.png          OK
/js/main.js                 OK
/images/banner-demo.7f4c57df.avif    OK
```

## Algolia：骨架先搭好，凭证到位再开

搜索这块没有可填的真实凭证，所以按占位符推进：

```yaml
algolia_search:
  enable: false
  appID: YOUR_ALGOLIA_APP_ID
  apiKey: YOUR_SEARCH_ONLY_API_KEY    # 绝不能填 Admin Key
  indexName: YOUR_ALGOLIA_INDEX_NAME
```

骨架本身已经完整可用：

- `hugo.toml` 配置 Algolia 输出格式；
- `public/algolia.json` 已生成 47 条记录，字段为 `objectID / permalink / title / content / date / updated`；
- `scripts/upload-algolia.sh` 走 `atomic-algolia` 做 diff 同步，Admin Key 只从环境变量读；
- 前端两个库 `algoliasearch-lite` / `instantsearch` 也已本地化。

三个值替换掉、`enable` 改 `true`，弹窗搜索就上线。之所以不先开着，是因为占位凭证会拿去请求真实的 Algolia 服务，除了控制台报错什么都得不到。

## 验收：从配置一路看到产物

| 检查项 | 结果 |
|---|---|
| Hugo 0.171.2 构建 | RC=0，10 秒，ZH 188 页 / EN 187 页 |
| 生成页 webcache / fastly 外链残留 | 0 |
| Live2D 脚本实际 src | `/live2d/js/live2d-autoload.js` |
| 本地资源 HTTP 验收 | 13 项全部 200（sw.js、algolia.json、katex、mermaid、live2d 全套） |
| SW 预缓存清单 | 3 项，逐个存在 |

另外顺手做了页脚统计的美化：`stats-polish.js` 给不蒜子补了千分位、localStorage 缓存优先、超时兜底和 PJAX 重绑，CSS 用主题变量画了一枚跟随主色的统计胶囊。浏览器实测数字格式化正常，无 console error。

## 方法论：功能上线的四道关

1. **开关**：模板是否输出对应代码？
2. **依赖**：脚本/css 的地址能不能真正取到？不要假设 CDN 活着。
3. **地址**：生成 HTML 里的 `src` / `href` 是不是指向预期资源？空值被 `absURL` 补成站点根是最阴的一种。
4. **运行时**：Service Worker、PJAX、埋点这类在浏览器里才执行的东西，必须看产物和控制台，构建日志帮不了你。

这四关里，只有第一关在构建期可见。

## 一句话

`enable: true` 不是上线，只是「准备加载」。真正的验收标准是**产物里那条 URL 能被浏览器取回 200**——从配置看到 vendor 表，再看到生成 HTML，最后看到网络面板，少看一层都可能留下一个静默失败的功能。

- 上一篇：[修完一个 404 不算完：按三条指纹全站复扫，又揪出 4 处同源遗漏](/p/same-fingerprint-sweep/)
- 下一篇：[一个 favicon 换三轮：像素改色、头像裁切、手机主屏幕为什么还是糊的](/p/favicon-avatar-mobile-icons/)
- 上一篇回顾：[反馈进后台没人看：给站内表单接一条即时通知链路](/p/feedback-notify/) · [友链与出处：这站用了谁的东西，哪些没附许可证](/p/credits-and-links/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)

---

> **补记（2027-01-01）**：本文提到的 Mermaid 已在后续清理中整体下线——本站自托管的 `mermaid.min.js`（3.5 MB）、`/mermaid/LICENSE`、两层 `data/vendor.yml` 条目、模板加载分支与配置全部移除，起因是全站 0 篇文章使用 `mermaid: true`。上文的体积、许可证、帧数与门控数字均为当时的实测记录，保留原样便于复盘；当前状态以仓库 README 为准。
