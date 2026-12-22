---
title: "一个 favicon 换三轮：像素改色、头像裁切、手机主屏幕为什么还是糊的"
description: "老板贴了官方 demo 的蓝黑像素图标，说和站点风格不搭。第一轮按 HSV 色相旋转改成朱砂红；第二轮换成灵梦头像裁切；第三轮发现手机主屏幕根本没拿到 192/512 大图——文件早就在仓库里，head 里却没声明。顺带把那个『发现新版本』弹窗的老脚本来源拆清楚。"
date: 2026-12-20T00:25:00+08:00
cover: "/images/00057.63eaa41f.webp"
categories:
    - 拆解
tags:
    - Hugo
    - favicon
    - PWA
    - Service Worker
    - 缓存
image: ""
keywords:
    - favicon 多尺寸
    - apple-touch-icon
    - 色相旋转
    - 浏览器图标缓存
    - notification-wrapper
pitfalls:
    - "favicon 是极少数『URL 不变，浏览器就当你没换过』的资源。PNG 文件覆盖写没用，必须给 href 加查询串（?v=3）或换文件名；否则用户强刷前看到的一直是旧图标。"
    - "主题默认 favicon.ico 藏在 themes/hugo-theme-reimu/static/ 下，而站点自己的 static/favicon.ico 会覆盖它。改图标不要去动主题目录，升级主题时会被冲掉；放站点根 static/ 才是正确位置。"
    - "192/512 的 PNG 生成了不等于浏览器会用。Android/Chrome 只看 head 里声明的 sizes，没声明就退回 64px 的 ICO —— 主屏幕上糊成一块，源文件再大也没用。"
    - "像素图标改色不能只做色相旋转：蓝黑的原图亮度跨度 0.07–0.98，直接旋转会得到刺眼的荧光红。分段压缩明度到 0.16–0.74，才能对上站点 #be0d1b 的朱砂红。"
    - "裁头像不是等比缩整张图：256×256 原图四角留白多，缩到 16px 时脸只剩几个像素。裁 (16,16,240,240) 先把蝴蝶结和脸占比提上来，再缩到各尺寸，辨识度差一截。"
    - "那个『发现新版本』弹窗不是站点报错，是旧版 service_worker.js 里 classList.add(\"show\") 的更新提示。当前脚本已改成静默 skipWaiting + 自动刷新，线上 grep 不到 show；看到弹窗只说明标签页还跑着部署前的旧脚本。"
---

> This site offers a bilingual interface; article text is in Chinese (original).


> 老板丢来一张官方 demo 的像素图标：蓝头发、蓝高光，配我们现在这套朱砂红主题像两个站。换图标这件事看着简单，实际做了三轮，还顺手挖出两个缓存坑和一个手机端的『假完成』。

![favicon 三轮改动与两个缓存坑](/img/favicon-avatar-mobile-icons.svg)

## 第一轮：把蓝黑像素图标改成朱砂红

原图是官方 demo 的 `icon.png`，100×100 RGB，39 种颜色。主色可以归三组：

| 色组 | 代表色 | HSV | 在图标里的角色 |
|---|---|---|---|
| 蓝黑头发 | `#00273e` | h=202°, s=1.00, v=0.24 | 大面积底色 |
| 亮蓝高光 | `#009bf3` | h=202°, s=1.00, v=0.95 | 少量点缀 |
| 暖肤/白底 | `#fcdfca` / `#ffffff` | h=25°, s≈0.20 | 脸与留白 |

改动思路：保留像素几何，只换色相。对 h 在 170–240° 的像素做色相旋转到 354°，明度从原来的 0.07–0.98 分段压到 0.16–0.74：

```python
t = (v - 0.07) / 0.91
v2 = 0.16 + t * (0.74 - 0.16)
rr, gg, bb = colorsys.hsv_to_rgb(354.0 / 360, 0.90, v2)
```

灰白像素单独映射到暖纸白 `#fef6ef`，肤色保持不动。这样得到的深枣红头发 + 朱砂红高光，和站点主色 `#be0d1b` 对得上，不会像直接旋转那样亮成霓虹灯。

产物：`static/favicon.ico`（16/32/48/64 四层）+ `static/favicon/` 下 16、32、48、180、192、512 六种 PNG。

## 第二轮：换成灵梦头像裁切

改完老板改主意：不要像素风，直接用站点头像。头像 `static/avatar/avatar-demo.webp` 是 256×256 RGBA，满幅不透明，白色蝴蝶结和红色发饰都在四角附近。

**关键一步是裁切范围**：直接把整张 256 图缩到 16px，脸只剩几个像素；先裁 `(16,16,240,240)` 的 224×224 方块，把蝴蝶结和脸的占比提上来，再用 LANCZOS 缩到各尺寸，16px 下还能看出是个人物。

生成 ICO 时多层尺寸一次写入：

```python
frames = {s: src.resize(s, Image.LANCZOS) for s in [(64,64),(48,48),(32,32),(16,16)]}
frames[(64,64)].save("favicon.ico", format="ICO",
                     sizes=[(16,16),(32,32),(48,48),(64,64)],
                     append_images=[frames[d] for d in dims[1:]])
```

重新生成文件后，`head.html` 的引用从 `?v=2` 升到 `?v=3`。**这一步不能省**：favicon 是浏览器缓存最顽固的资源之一，同名 URL 覆盖写文件，用户端强刷前看到的还是旧的像素图标。查询串是最省事的失效手段，比改文件名少一次路径维护。

## 第三轮：手机主屏幕为什么还是糊的

老板问：手机上打开会不会太小？查下来发现一个真问题。

手机浏览器浏览网页时不显示 favicon，它只在书签、标签切换器和"添加到主屏幕"时出现：

- **iOS** 读 `<link rel="apple-touch-icon">`，我们已经声明了 180×180，没问题。
- **Android / Chrome** 挑 head 里声明的**最大** `sizes` PNG。按惯例应该用 192 或 512。

问题就在这：192×192 和 512×512 的 PNG 上一轮就生成好了，躺在 `static/favicon/` 里，**却从没在 head 里声明过**。Chrome 看不到声明，只能退回 `favicon.ico` 里最大的 64×64 层——主屏幕上一个 60–90px 的图标用 64px 源文件，自然糊。

补两行声明就解决：

```html
<link rel="icon" type="image/png" sizes="192x192" href="/favicon/favicon-192x192.png?v=3">
<link rel="icon" type="image/png" sizes="512x512" href="/favicon/favicon-512x512.png?v=3">
```

构建后检查产物 HTML 里确实有 `sizes=192x192` 和 `sizes=512x512`，部署后线上两个资源都返回 200。生成文件 ≠ 声明资源 ≠ 浏览器采用，这是三件事。

## 顺带拆一下那个『发现新版本』弹窗

换图标期间浏览器弹了个框：`发现新版本 / 网站好像有新内容，是否更新(ﾟ⊿ﾟ)ﾂ？`，带"更新/取消"两个按钮。看着像站点报错，其实是主题自带文案，在 `themes/hugo-theme-reimu/i18n/zh-CN.yml`：

```yaml
service_worker:
  title: 发现新版本
  content: 网站好像有新内容，是否更新(ﾟ⊿ﾟ)ﾂ？
```

旧版 `service_worker.js` 的逻辑是：注册 SW → 检测到新 worker 安装 → `notification-wrapper.classList.add("show")` → 弹窗等人点。点在"更新"上，`reg.waiting.postMessage("skipWaiting")`，新 worker 接管并刷新。

之前修 SW 缓存时已经把这套交互改成**静默接管 + 自动刷新**：`install` 阶段自己 `skipWaiting()`，`controllerchange` 时自动 reload，`show` 相关代码全删了。线上实测 `grep -c 'classList.add("show")'` 结果是 0。

所以看到弹窗只有一种解释：那个标签页还在跑部署前的旧脚本。点更新或强刷一次，新脚本接管后就不会再弹。

## 验证清单

| 检查项 | 方法 | 结果 |
|---|---|---|
| ICO 层数 | Pillow `ico.sizes()` | 16/32/48/64 四层 |
| head 声明 | 构建后 grep `public/index.html` | 16/32/192/512 + apple-touch 180 齐全 |
| 线上资源 | `curl -I` 各图标 URL | 全部 200，字节数与本地一致 |
| 旧弹窗脚本 | 线上 JS grep `show` | 0 次 |
| 构建 | `hugo --gc --minify --cleanDestinationDir` | RC=0 |

三轮改动分别对应三个 commit：`25d22c5` 像素改色版、`b65b3c6` 头像裁切版、`5e1fd94` 手机大图声明。CI 自动部署，没有手动发版。

- 上一篇：[开关全打开不等于功能上线：10 条 403 依赖、一个空 src、一个必失败的 SW 预缓存](/p/theme-features-unlock/)
- 下一篇：[跟进：192/512 声明补上了，图标为什么还是糊——问题不在缓存，在源图只有 224px](/p/favicon-blur-root-cause/)
- 上一篇回顾：[修完一个 404 不算完：按三条指纹全站复扫，又揪出 4 处同源遗漏](/p/same-fingerprint-sweep/) · [友链与出处：这站用了谁的东西，哪些没附许可证](/p/credits-and-links/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
