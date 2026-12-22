---
title: "不用 WebGL，用 CSS 复现一个粒子效果"
description: "80 个 span 加一条 CSS keyframes 实现粒子漂浮，不用 canvas 和 WebGL，附可运行 demo。"
date: 2026-12-07T21:00:00+08:00
cover: "/images/00243.b3a10692.webp"
lastmod: 2026-12-11T00:25:00+08:00
categories:
    - 复现
tags:
    - CSS
    - JavaScript
    - 可视化
image: ""
keywords:
    - CSS
    - JavaScript
    - 可视化
pitfalls:
    - "粒子动画别用 top/left 做位移，会触发布局重排。用 transform: translate3d 走合成层，80 个粒子也能保持 60fps。"
    - "animation-delay 设成正数会让所有粒子一开始挤在原点不动。用负延迟（-rnd()*12s）让它们从不同进度起步。"
    - "opacity 从 0 到目标值的插值如果写死，所有粒子会同步闪烁。把目标透明度也做成自定义属性 --o，每个粒子不同。"
    - "prefers-reduced-motion 必须处理：开启系统「减少动态效果」时直接关掉动画、固定显示粒子，别只把速度调慢。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

粒子效果不一定要上 WebGL。80 个 `<span>` + 一条 `@keyframes` 就够，而且能直接跑在任何静态页面上。

![纯 CSS 粒子效果示意](/img/css-particles.svg)

{{< demo name="css-particles" title="纯 CSS 粒子 demo" desc="80 个粒子，可暂停，尊重系统减少动态效果设置" >}}

## 分工

JS 只干一件事：创建 DOM 并写入自定义属性。动画完全交给 CSS：

```js
p.style.setProperty('--x', (rnd() * 100).toFixed(2) + '%');
p.style.setProperty('--y', (rnd() * 100).toFixed(2) + '%');
p.style.setProperty('--dx', ((rnd() - .5) * 90).toFixed(1) + 'px');
p.style.setProperty('--dy', (-30 - rnd() * 90).toFixed(1) + 'px');
p.style.setProperty('--dur', (5 + rnd() * 9).toFixed(2) + 's');
p.style.setProperty('--delay', (-rnd() * 12).toFixed(2) + 's');
p.style.setProperty('--o', (.35 + rnd() * .6).toFixed(2));
```

每个粒子的初始位置、漂移方向、周期、延迟、最大透明度都不同。种子固定，所以每次刷新看到的星图一致。

## 动画本体

```css
.particle {
  position: absolute;
  left: var(--x); top: var(--y);
  width: var(--s); height: var(--s);
  border-radius: 50%;
  background: #d6f0ff;
  box-shadow: 0 0 calc(var(--s) * 4) calc(var(--s) * 1.5)
              rgba(140,210,255,.75);
  opacity: 0;
  animation: drift var(--dur) var(--delay) infinite alternate
             ease-in-out;
  will-change: transform, opacity;
}
@keyframes drift {
  0%   { transform: translate3d(0,0,0) scale(.7); opacity: 0; }
  25%  { opacity: calc(var(--o) * .9); }
  60%  { transform: translate3d(var(--dx), var(--dy), 0)
                    scale(1.15);
         opacity: var(--o); }
  100% { transform: translate3d(calc(var(--dx) * .4),
              calc(var(--dy) * 1.6), 0) scale(.85);
         opacity: 0; }
}
```

几个关键点：

- **位移用 `translate3d`**：触发 GPU 合成，不触发布局。用 `top/left` 每帧都会重排，粒子一多就掉帧。
- **`animation-delay` 用负值**：负延迟让动画从中间进度开始，页面打开时粒子就已经分布在各处。用正值的话，所有粒子会先挤在原点等延迟结束。
- **`opacity` 的目标值参数化**：`--o` 每个粒子不同，闪烁就不同步。`calc(var(--o) * .9)` 在 CSS 里合法。
- **发光靠 `box-shadow`**：没有 blur filter，没有额外图层。半径跟粒子尺寸 `--s` 联动。

## 可访问性

```css
@media (prefers-reduced-motion: reduce) {
  .particle { animation: none; opacity: var(--o); }
}
```

开启系统「减少动态效果」时，粒子静止显示，位置依然随机分布。这不是可选项——动画类 demo 必须留这条路。demo 里还有暂停按钮，切换的是 `animation-play-state: paused`。

## 性能

80 个粒子、每个独立 `will-change` 合成层，在现代浏览器上稳定 60fps。如果粒子数上到几百，就该换成 canvas 了——那时瓶颈不在动画实现，而在 DOM 节点数和合成层数量。

## 结论

CSS 能做的比多数人以为的多。位移、淡入淡出、尺寸呼吸、发光，全部在合成层完成，JS 只负责生成初始状态。对这种规模的效果，WebGL 是杀鸡用牛刀。

反过来这也意味着它压根不经过着色器编译那条路。对比[《拆 fragment shader 的编译链》](/p/glsl-compile-chain/)里那四层翻译，这条路要付的代价全在合成层数量和重绘范围上——所以粒子数上到几百就该换 canvas，而不是换 WebGL。

同属纯 JS 驱动的动画，[排序可视化](/p/repro-sorting/)验证的是另一件事：每帧能画多少步，取决于帧预算而不是算法本身。

- 上一篇：[复现排序可视化：把 O(n²) 画成动画](/p/repro-sorting/)
- 下一篇：[把 1.26MB 依赖塞进自己仓库：KaTeX + Waline 自托管复盘](/p/self-host-migration/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
