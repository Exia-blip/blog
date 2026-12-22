---
title: "拆解浏览器事件循环：同一段代码，rAF 为什么排在两个 setTimeout 之后"
description: "在真实 Chromium 里跑三组实验，拿带时间戳的执行序列：微任务必须等同步段跑完才清空；rAF 不进宏任务队列，页面上没有动画时它会迟到 60ms；微任务自旋 100ms 让渲染推迟 123.3ms；嵌套 setTimeout 从第 6 层起被钳到 4ms 以上。"
date: 2026-12-09T19:30:00+08:00
cover: "/images/00243.b3a10692.webp"
lastmod: 2026-12-11T00:25:00+08:00
categories:
    - 拆解
tags:
    - JavaScript
    - 浏览器
    - 事件循环
    - 性能
image: ""
keywords:
    - 事件循环
    - Event Loop
    - 微任务
    - requestAnimationFrame
    - setTimeout 4ms 钳制
    - 主线程阻塞
pitfalls:
    - "微任务不是「插队执行」，是「本轮同步代码跑完后一次性清空」。在 `Promise.then` 里再派发微任务，新任务会在同一次清空里被处理，队列不空就不交还主线程——这就是微任务可以饿死渲染的原因。"
    - "`requestAnimationFrame` 不在宏任务队列里。它的回调是渲染步骤的一部分，浏览器只在真正要渲染一帧时才调用。页面静止、标签页在后台、或者没有视觉变更时，rAF 可能比 `setTimeout(0)` 晚几十毫秒甚至无限推迟。别拿它当定时器。"
    - "`setTimeout(fn, 0)` 不是 0 毫秒。嵌套达到 5 层后规范要求最小 4ms，实测第 6 层起稳定在 4.9–7.7ms。第一层之前还有一次任务调度开销，实测 65ms（含点击事件到回调的整个链路）。"
    - "微任务自旋会完全独占主线程：实测 100ms 内跑了 80460 次微任务，期间渲染帧数为 0，rAF 被推迟到 123.3ms。用 `queueMicrotask` 做分片任务时，必须自己给自己让出宏任务，不能只往微任务队列里塞。"
    - "`requestAnimationFrame` 的回调时间戳参数和 `performance.now()` 不是同一个时钟起点，但差值可靠。要做帧间隔统计用回调传入的 timestamp，别在回调里重新调 `performance.now()`——那测的是「回调被调度的时刻」，不是「帧开始的时刻」。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

「宏任务先、微任务后、微任务清空再渲染」——这三句背下来只要一分钟，但真写代码时照样踩坑。原因很简单：这三句话没告诉你**队列之间怎么交接**，也没告诉你 **rAF 根本不在队列里**。

这篇不推演，直接在 Chromium 里跑，把带时间戳的执行序列抓出来。

## 三个队列和一个步骤

先把模型摆正。浏览器主线程上并排跑着四个东西，性质完全不同：

| 名字 | 谁往里放 | 什么时候被取 | 能否被饿死 |
|---|---|---|---|
| 任务队列（宏任务） | `setTimeout`、`setInterval`、I/O、用户事件 | 每轮取**一个** | 能（微任务不清空就不取） |
| 微任务队列 | `Promise.then`、`queueMicrotask`、`MutationObserver` | 同步代码结束后**全部清空** | 不能（自己就是饿死别人的那一方） |
| 渲染回调（rAF） | `requestAnimationFrame` | 渲染步骤开始前 | 能（没有渲染就不调用） |
| 渲染步骤 | 浏览器自己 | 由 vsync 驱动，约 60Hz | 能（主线程被占就不跑） |

关键区别在最后一列。宏任务和微任务是**队列**，有明确的入队出队规则；rAF 和渲染是**渲染管线的一个阶段**，由浏览器的合成器决定要不要跑。把它们混成一类，就会写出「用 rAF 做精确定时」这种代码。

![事件循环的三层队列与渲染步骤](/img/event-loop.svg)

## 实验环境

- Chromium（WorkBuddy 内置浏览器），桌面端
- 页面是一个自制的队列观测台，左侧画队列快照，右侧打时间戳日志
- 所有时间戳来自 `performance.now()`

下面所有毫秒数都是这台机器的真实值。**微任务的相对顺序是规范保证的，绝对毫秒数不是**——换台机器、换个负载，4.9ms 可能变成 8.2ms。看结论看顺序，看数字看量级。

## 实验一：混合代码的真实执行顺序

一段把所有机制混在一起的代码：

```js
console.log('script start');

setTimeout(() => {
  console.log('setTimeout#1');
  Promise.resolve().then(() =>
    console.log('  └ setTimeout 内派发的微任务'));
}, 0);

Promise.resolve().then(() => console.log('Promise.then#1'));
queueMicrotask(() => console.log('queueMicrotask'));

requestAnimationFrame(() => console.log('requestAnimationFrame'));

setTimeout(() => console.log('setTimeout#2'), 0);

console.log('script end');
```

按「宏任务先微任务后」的朴素理解，会猜 `setTimeout#1` 排第一。真实日志：

```
+0.00ms    1. script start
+1.00ms    2. script end（同步部分结束）
+3.50ms    3. Promise.then#1（微任务）
+4.20ms    4. queueMicrotask（微任务）
+55.30ms   5. setTimeout#1 (0ms) 回调
+56.80ms   6.   └ setTimeout 内派发的微任务
+58.00ms   7. setTimeout#2 (0ms) 回调
+117.30ms  8. requestAnimationFrame（渲染前）
```

两个反直觉点，各有各的原因。

**第一，微任务在 `script end` 之后。** 不是「Promise 一 resolve 就立刻执行」，是「当前这个宏任务（整段同步脚本）跑完，才清空微任务队列」。所以 `script end` 一定在 `Promise.then#1` 前面。这条如果搞错，就会以为能在同步代码里依赖微任务的副作用。

**第二，rAF 排到了最后，比第一个定时器晚 62ms。** 这条最容易被判成「实现有 bug」。

原因不在队列，在**渲染是否发生**。这个页面上没有动画、没有视觉变更，浏览器合成器判断「这一帧不需要画」，渲染步骤就一直不启动，rAF 回调自然一直挂着。等到某个时刻浏览器决定跑一帧（可能因为定时器改了 DOM、或者内部有个兜底节拍），rAF 才被调用。

反过来，如果页面上有个 CSS 动画在跑，每帧都有渲染，rAF 就会稳定在 `setTimeout` 之前——因为渲染步骤优先于任务队列。

**同一个 API，页面状态不同，顺序就不同。** 这是 rAF 不能当定时器的根本原因，不是浏览器实现不稳定。

## 实验二：微任务能把渲染饿死多久

微任务队列「不空就不交还主线程」这条规则，反过来就是一把刀：只要在微任务里继续派发微任务，主线程永远不会回到事件循环，渲染永远等不到机会。

实测：让微任务自旋 100ms，同时注册一个 rAF，看 rAF 迟到多久。

```js
const start = performance.now();
let ticks = 0;

function spin() {
  ticks++;
  if (performance.now() - start < 100) queueMicrotask(spin);
  else console.log('微任务链结束，共 ' + ticks + ' 次自旋');
}
queueMicrotask(spin);

requestAnimationFrame(() => {
  const gap = (performance.now() - start).toFixed(1);
  console.log('rAF 触发，距自旋开始 ' + gap + 'ms');
});
```

真实输出：

```
+19627.00ms  启动一条 100ms 的微任务自旋链，同时注册 rAF
+19728.20ms  微任务链结束，共 80460 次自旋
+19751.50ms  rAF 触发，距自旋开始 123.3ms（自旋设定 100ms）
```

- 100ms 内跑了 **80460 次**微任务，每次约 1.24μs
- rAF 被推迟到 **123.3ms**
- 期间渲染帧数 **0**

这 23.3ms 的额外延迟不是自旋造成的，是自旋结束后浏览器还要走一趟渲染调度才轮到 rAF。所以「微任务自旋 100ms」对渲染的实际伤害是 123ms，比设定值多两成。

这条对做「分片处理大数据」的人最致命。常见的错误写法：

```js
function processChunk(items, i, done) {
  const end = Math.min(i + 1000, items.length);
  for (let k = i; k < end; k++) heavyWork(items[k]);
  if (end < items.length) {
    // 错：永不交还主线程
    queueMicrotask(() => processChunk(items, end, done));
  } else done();
}
```

`queueMicrotask` 不释放主线程，页面在这段时间完全冻结——不是「卡顿」，是「没有任何一帧被画出来」。

正确做法是让出到**宏任务**，哪怕只是 `setTimeout(..., 0)`：

```js
function processChunk(items, i, done) {
  const end = Math.min(i + 1000, items.length);
  for (let k = i; k < end; k++) heavyWork(items[k]);
  if (end < items.length) {
    // 对：交还主线程，让渲染插队
    setTimeout(() => processChunk(items, end, done), 0);
  } else done();
}
```

代价是每片至少 4ms（见实验三），但页面能画。想更快又不想冻页面，用 `scheduler.postTask` 或 `requestIdleCallback`，别用微任务。

## 实验三：setTimeout 的 4ms 从第几层开始

规范里那条「嵌套超过 5 层，最小延迟钳到 4ms」，实测边界在哪一层？

连续嵌套 `setTimeout(fn, 0)`，记录每层实际间隔：

| 层数 | 实测间隔 | 说明 |
|---|---|---|
| 0 | 65.10 ms | 点击事件到首次回调的整条调度链路 |
| 1 | 0.80 ms | |
| 2 | 0.20 ms | |
| 3 | 0.20 ms | |
| 4 | 0.20 ms | |
| 5 | 0.20 ms | 第 5 层还没钳 |
| 6 | 31.50 ms | 撞上了一次渲染帧 |
| 7 | 4.90 ms | 钳制生效 |
| 8 | 5.40 ms | |
| 9 | 7.70 ms | |
| 10 | 4.90 ms | |

结论有三条：

1. **第 1–5 层没被钳**，稳定在 0.2–0.8ms。规范说的是「嵌套层级 ≥5 时最小 4ms」，也就是从第 6 层开始。
2. **第 6 层的 31.5ms 是个体**，不是钳制值——那一层正好撞上渲染，主线程被拿去画帧了。这恰好说明「4ms 是下限，不是实际延迟」，实际延迟取决于主线程有多忙。
3. **7 层以后在 4.9–7.7ms 之间浮动**，下限 4ms 成立。

所以「`setTimeout(0)` 大约 4ms」这句话只对嵌套深的场景成立。第一次调用的真实开销是 65ms 起——大部分不在定时器，在事件派发、任务入队、调度决策这一整条链路。

## 跑一遍

下面这个观测台就是上面三组实验的现场。点按钮，看左侧队列快照怎么变、右侧日志怎么打。

{{< demo name="event-loop" title="事件循环观测台" desc="三组实验：混合代码执行顺序 / 微任务饥饿测 rAF 延迟 / setTimeout 嵌套钳制。队列快照逐 tick 刷新" >}}

数字会和上面不同（机器不同、负载不同），但顺序和量级是一致的。

## 一条能落地的判断规则

从这三组实验里能抽出几条硬规则，写代码时直接照着判：

1. **要「尽快但可让路」** → `queueMicrotask`，同一 tick 内清空，最快，但不释放主线程。
2. **要「让路给渲染」** → `setTimeout(fn, 0)`，代价 4ms 起，但页面能画。
3. **要「跟着帧走」** → `requestAnimationFrame`，只在有渲染时调用，不能当定时器，不能用来算精确间隔。
4. **要「浏览器空闲时做」** → `requestIdleCallback`，可能永远不调用，必须带超时兜底。
5. **看到页面完全冻住而不是卡顿** → 先查微任务链，`Promise.then` 里递归是最常见的元凶。

第 5 条是这篇最想留的东西。卡顿和冻结是两种病：卡顿是渲染慢，冻结是渲染根本没机会跑。前者查性能，后者查事件循环。

判断"渲染慢"的时候还得记住一件事：rAF 的间隔不是 shader 的执行时间，它混着合成、vsync 和主线程调度。[拆 WebGL 渲染管线](/p/webgl-pipeline/)里拆过这七段各自该用什么工具量，而[拆 fragment shader 的编译链](/p/glsl-compile-chain/)里实测 `gl.finish()` 在这个后端上恒返回 0——想拿到 GPU 自己的时间戳又没有计时扩展，最后能用的尺子还是这里说的帧节拍。

---

> 这一跳在整条链路里的位置，见[《从 URL 到像素：一次请求在我这条链路上发生了什么》](/p/url-to-pixel/)。

- 上一篇：[复现三种限流器：令牌桶、漏桶、固定窗口到底差在哪](/p/repro-rate-limiter/)
- 下一篇：[复现 Raymarching SDF 着色器：一个 fragment shader 画出一个球](/p/repro-shader-raymarching/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
