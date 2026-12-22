---
title: "复现排序可视化：把 O(n²) 画成动画"
description: "用固定种子数据实测冒泡、插入、快排的比较次数，配可交互动画 demo。"
date: 2026-12-06T20:00:00+08:00
cover: "/images/00247.82ea3f60.webp"
lastmod: 2026-12-10T22:28:00+08:00
categories:
    - 复现
tags:
    - 算法
    - JavaScript
    - 可视化
image: ""
keywords:
    - 算法
    - JavaScript
    - 可视化
pitfalls:
    - "用 Math.random 生成初始数组，每次刷新都不一样，文章里的比较次数就没法复现。固定种子的 LCG 才能让数据可对照。"
    - "柱状图重绘时如果把已归位区间的颜色忘掉，动画看着像「排序结果又乱了」。要把 sorted 状态 Maintain 到下一次渲染里。"
    - "动画里每次比较都 innerHTML 重建整张图，n=100 时开销明显。把延迟放在 setTimeout 里让浏览器有机会 paints，别用忙等。"
    - "快排的 pivot 用最后一个元素，对已排序数组会退化到 O(n²)，比较次数和冒泡一样。demo 用随机种子数组，正好避开这个退化情形。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

把排序过程画出来，是理解复杂度最直观的办法。这篇把三种排序做成可交互 demo，并给出可复现的实测数据。

![排序可视化示意](/img/sort-visualizer.svg)

{{< demo name="sort-visualizer" title="排序可视化 demo" desc="切换冒泡 / 插入 / 快排，实时看比较与交换次数" >}}

## 实测数据

用固定种子 LCG 生成 100 个随机数，同一份输入分别跑冒泡、插入、快排：

| 算法 | 比较次数 | 交换次数 | 复杂度 |
|---|---|---|---|
| 冒泡 | 4950 | 2478 | O(n²) |
| 插入 | 2573 | 2478 | O(n²) |
| 快排 | 619 | 270 | O(n log n) |

冒泡的比较次数恒等于 `n(n-1)/2`——即使数组已经有序，它也会比完所有对。插入排序在近乎有序时比较次数接近 n，随机数据下约为冒泡的一半。快排在这个规模下只有 619 次比较，差距已经很明显。

```js
// 固定种子，保证每次刷新都是同一组数据
function seeded(n) {
  let s = 123456789;
  const out = [];
  for (let i = 0; i < n; i++) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    out.push(s % 10000);
  }
  return out;
}
```

## 动画怎么驱动

算法本身用 `async` 函数写，每一步 `await` 一个延迟，渲染函数根据当前状态给柱子染色：

```js
async function bubble(a, ctx) {
  for (let i = 0; i < a.length - 1; i++) {
    for (let j = 0; j < a.length - 1 - i; j++) {
      if (await ctx.compare(j, j + 1)) return;   // 橙色：正在比较
      if (a[j] > a[j + 1]) {
        if (await ctx.swap(j, j + 1)) return;    // 交换并计数
      }
    }
    ctx.sorted(a.length - 1 - i);                // 绿色：归位
  }
}
```

`ctx.compare` 每次递增计数器、重绘、然后 `setTimeout`。`token` 用来在暂停/重置时让旧的异步循环自动退出，不会出现两个算法同时改同一份数组。

快排把 pivot 染成紫色，分割过程中比较的是 `a[j]` 和 pivot：

```js
async function quickSort(a, lo, hi, ctx) {
  if (lo >= hi) return;
  const p = a[hi];
  let i = lo;
  for (let j = lo; j < hi; j++) {
    if (await ctx.compare(j, hi, 'pivot')) return;
    if (a[j] < p) { if (i !== j) await ctx.swap(i, j); i++; }
  }
  await ctx.swap(i, hi);
  await quickSort(a, lo, i - 1, ctx);
  await quickSort(a, i + 1, hi, ctx);
}
```

## 为什么要固定种子

可视化最怕「这次和上次数不一样」。用 `Math.random` 每次刷新数据都变，比较次数跟着变，读者没法验证你给的数字。固定种子之后，同一规模下三种算法的数字可以直接对照，文章里的表格才是可复现的结论。

## 结论

n=100 时快排比冒泡少一个数量级的比较次数，这就是 O(n log n) 和 O(n²) 的体感差距。demo 把每次比较和交换都画出来，复杂度不再是一个抽象符号。

动画本身受另一件事约束：每一帧能画多少步，取决于帧预算，和[拆解浏览器事件循环](/p/browser-event-loop/)里 rAF 的节拍是同一把尺子。把同样的画面换成着色器版本，度量方式就变成[编译链](/p/glsl-compile-chain/)里那套了。

- 上一篇：[CDN 回源拆开看：一个请求穿过几层缓存](/p/cdn-origin/)
- 下一篇：[不用 WebGL，用 CSS 复现一个粒子效果](/p/repro-css-particles/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
