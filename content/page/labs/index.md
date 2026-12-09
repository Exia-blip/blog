---
title: "实验室"
slug: "labs"
description: "可运行的前端实验合集：排序可视化、CSS 粒子、Raymarching 着色器、WebGL 管线探针。"
date: 2026-12-09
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

## 怎么用

- demo 都是独立静态页，可以直接另存下来改。源码在仓库 `static/demo/`。
- 每篇笔记末尾有「踩坑记录」，写的都是真踩过的，不是预想出来的。
- 想量性能就用 raymarching 页里的回填表；headless 给出的 60 FPS 只是 vsync 天花板，别当结论。
