---
title: "实验室"
slug: "labs"
description: "可运行的前端实验合集：排序可视化、CSS 粒子、Raymarching 着色器、傅里叶级数、WebGL 管线探针、事件循环观测台、限流器、布隆过滤器、LRU 缓存。"
date: 2026-12-09
cover: "/images/00241.0a3fa808.webp"
menu:
    main:
        identifier: labs
        name: 实验室
        weight: -102
        params:
            icon: flask
---

这里放能亲手点的东西。每篇复现笔记对应一个独立 demo，纯静态 HTML、无外部依赖，单独打开也能跑。

## 四件套

{{< demo name="sort-visualizer" title="排序可视化" desc="冒泡 / 插入 / 快排逐帧对比，实时统计比较与交换次数" >}}

[复现笔记：把 O(n²) 画成动画](/p/repro-sorting/) —— 固定种子实测，n=100 时冒泡 4950 次、插入 2573 次、快排 619 次比较。

{{< demo name="css-particles" title="CSS 粒子" desc="80 个 span 加一条 keyframes，不用 canvas 和 WebGL" >}}

[复现笔记：不用 WebGL，用 CSS 复现一个粒子效果](/p/repro-css-particles/) —— 含 `prefers-reduced-motion` 降级。

{{< demo name="shader-raymarching" title="Raymarching SDF" desc="WebGL2 光线步进，球数 / 步数 / 分辨率可调" >}}

[复现笔记：一个 fragment shader 画出一个球](/p/repro-shader-raymarching/) —— SDF、中心差分法线、软阴影，附参数回填表。

{{< demo name="webgl-pipeline" title="WebGL 管线探针" desc="读上下文参数、测 shader 编译耗时、列出活跃 uniform、量单帧 GPU 时间" >}}

[拆解笔记：一个 drawArrays 怎么变成屏幕上的像素](/p/webgl-pipeline/) —— 七个阶段逐层拆，附 timer query 的正确用法。

{{< demo name="event-loop" title="事件循环观测台" desc="队列快照逐 tick 刷新，三组实验：混合代码执行顺序 / 微任务饥饿 / setTimeout 嵌套钳制" >}}

[拆解笔记：rAF 为什么排在两个 setTimeout 之后](/p/browser-event-loop/) —— 实测微任务自旋 100ms 让渲染推迟 123.3ms，嵌套第 6 层起钳到 4ms 以上。

## 系统类

{{< demo name="rate-limiter" title="限流器对比" desc="令牌桶 / 漏桶 / 固定窗口，同一份突发流量的放行曲线" >}}

[复现笔记：三种限流器到底差在哪](/p/repro-rate-limiter/) —— 实测令牌桶 24/50、漏桶 25/50、固定窗口 20/50，边界突刺一秒放 40。

{{< demo name="bloom-filter" title="布隆过滤器" desc="调 m/n 与 k，实时看假阳性率与理论公式的贴合" >}}

[复现笔记：把假阳性率调到理论线附近](/p/repro-bloom-filter/) —— 实测 k=5 时 0.975%，理论 0.943%。

{{< demo name="lru-cache" title="LRU 缓存" desc="Zipf 访问分布下，容量对命中率的影响" >}}

[复现笔记：容量翻 10 倍命中率能涨多少](/p/repro-lru-cache/) —— 容量 10→500，命中率 20.97%→84.26%。

## 数学可视化

{{< demo name="fourier-series" title="傅里叶级数逼近方波" desc="拖 N 看吉布斯过冲，逐项叠加看正弦波堆出方波；峰位、峰高实时扫描" >}}

[复现笔记：把方波拆成正弦波，吉布斯过冲量在哪里](/p/repro-fourier-series/) —— 峰高收敛到 17.898% 不降，峰位严格锁在 `1/(2N)`；下冲只有 9.72%，不对称。

## 怎么用

- demo 都是独立静态页，可以直接另存下来改。源码在仓库 `static/demo/`。
- 每篇笔记末尾有「踩坑记录」，写的都是真踩过的，不是预想出来的。
- 想量性能就用 raymarching 页里的回填表；headless 给出的 60 FPS 只是 vsync 天花板，别当结论。
