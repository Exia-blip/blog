---
title: "复现 Raymarching SDF 着色器：一个 fragment shader 画出一个球"
description: "从 SDF 距离函数到光线步进，再到中心差分法线和软阴影，用一段 WebGL2 fragment shader 从零复现经典 raymarching 场景。"
date: 2026-12-09T21:00:00+08:00
cover: "/images/00243.b3a10692.webp"
lastmod: 2026-12-12T00:05:00+08:00
categories:
    - 复现
tags:
    - GLSL
    - WebGL
    - 可视化
image: ""
keywords:
    - GLSL
    - WebGL
    - Raymarching
    - SDF
pitfalls:
    - "WebGL2 的 fragment shader 必须写 `#version 300 es` 且放在第一行，前面连注释都不能有；否则编译直接失败。"
    - "raymarching 循环必须给硬上限（demo 里 140 步）。GPU 不支持无限循环，不设上限会导致驱动超时或整页卡死。"
    - "法线用中心差分时，epsilon 不能太小也不能太大：0.0012 左右合适。太小会放大浮点误差让表面出现噪点，太大会让边缘法线偏斜、高光位置不对。"
    - "同步循环 + `performance.now()` 测 WebGL 会算出 Infinity FPS：GPU 命令是异步入队的，`now()` 量到的是 CPU 把命令塞进队列的时间，不是 GPU 执行完的时间。要量 GPU 耗时用 `EXT_disjoint_timer_query_webgl2`；只想看整体流畅度就异步采样 rAF 帧间隔，取中位数避开首帧抖动。"
    - "分辨率缩放要同时改 canvas.width/height 和 gl.viewport；只改后者画出来的图会被拉伸，球变成椭圆。"
    - "刚 push 完文章页短暂 404 不是缓存污染：是 Pages 构建尚未完成、CDN 边缘节点尚未同步的叠加。Cloudflare 的 Cache Purge 只清已缓存的内容，清不掉还没部署出来的新页面；Pages 部署成功后新路径才可被边缘拉取。带随机参数绕缓存只能证明「源站已有新产物」，不能证明所有边缘都同步了——详见[《CDN 回源拆开看》](/p/cdn-origin/)。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

Shadertoy 上那些「一个球、一块地、几秒写完」的效果，背后的算法叫 raymarching。这篇从零复现一遍，看清楚它到底怎么把一个数学函数变成屏幕上的像素。

![Raymarching 沿射线步进示意](/img/shader-raymarching.svg)

{{< demo name="shader-raymarching" title="Raymarching SDF demo" desc="1~3 个球、步进上限、分辨率与速度全可调，实时显示帧率" >}}

## 核心思路

传统渲染把三角形送进管线，光栅化后得到像素。Raymarching 反过来：对每个像素发射一条射线，沿射线一步步往前走，问「当前点离最近的表面还有多远」，走够了距离就命中，走出场景就画背景。

距离由 **SDF（Signed Distance Field，有符号距离场）** 给出。球和地面的 SDF 简单到只有一行：

```glsl
float sdSphere(vec3 p, float r) { return length(p) - r; }
float sdPlane(vec3 p) { return p.y + 1.0; }
```

多个物体用 `min` 合并——取最近的那一个：

```glsl
float map(vec3 p) {
    float d = sdPlane(p);
    for (int i = 0; i < 3; i++) {
        if (i >= uBalls) break;
        float a = uTime * 0.5 + float(i) * 2.0944;
        vec3 c = vec3(cos(a) * 1.6, 0.1 + sin(a) * 0.55,
              sin(a) * 1.6);
        d = min(d, sdSphere(p - c, 0.85));
    }
    return d;
}
// uBalls / uTime 是 JS 侧传入的 uniform：球数量与时间
```

步进循环因此非常短：

```glsl
for (int i = 0; i < 140; i++) {
    if (i >= uSteps) break;
    vec3 p = ro + rd * t;
    float d = map(p);
    if (d < 0.001) { hit = true; break; }  // 命中
    t += d;                                 // 前进 d，绝不穿过表面
    if (t > 30.0) break;                    // 走出场景
}
```

关键在第 `t += d`：因为 d 是到最近表面的**安全距离**，沿射线走这么远一定不会穿过任何东西。这比固定步长高效得多——离表面远时大步跨，靠近时自动减速。

## 法线从哪来

命中之后要算光照，光照需要法线。SDF 没有三角形也没有顶点，法线用**中心差分**从距离场本身估计：

```glsl
vec3 calcNormal(vec3 p) {
    vec2 e = vec2(0.0012, 0.0);
    return normalize(vec3(
        map(p + e.xyy) - map(p - e.xyy),
        map(p + e.yxy) - map(p - e.yxy),
        map(p + e.yyx) - map(p - e.yyx)));
}
```

本质是分别在 x / y / z 方向上挪一小步，看距离场怎么变——变化最快的方向就是梯度，也就是法线。代价是每算一次法线要调用 6 次 `map`。

## 软阴影

硬阴影只要判断「到光源的射线是否被挡住」。软阴影更聪明：沿光源方向做第二次 marching，记录过程中「最近距离 / 已走距离」的最小值，据此把阴影边缘软化：

```glsl
float softShadow(vec3 ro, vec3 rd) {
    float res = 1.0;
    float t = 0.02;
    for (int i = 0; i < 24; i++) {
        float h = map(ro + rd * t);
        res = min(res, 8.0 * h / t);
        t += clamp(h, 0.02, 0.25);
        if (h < 0.001 || t > 8.0) break;
    }
    return clamp(res, 0.0, 1.0);
}
```

那张 demo 截图里球在地面上的影子，边缘从深到浅的过渡就是这个函数算出来的。系数 8 控制软硬：越小越软。

## 实测环境（不是性能结论）

本机 headless Chrome，1 球 / 60 步 / 分辨率 1006×566（1× 原生）：

| 指标 | 数值 |
|---|---|
| FPS | 60.0 |
| 帧耗时 | 16.7ms |

**这组数字只说明「渲染跑通、没有明显掉帧」，不构成性能结论。** 60.0 是 headless 的 vsync 天花板——只要单帧预算没超 16.7ms，读数就会一直钉在 60，看不出参数差异。

所以 demo 里把步进上限、球数、分辨率全做成可调。把下面这张表抄走，在你自己的机器上填：

| 球数 | 步进上限 | 分辨率 | 你的 FPS |
|---|---|---|---|
| 1 | 24 | 1× | _____ |
| 1 | 60 | 1× | _____ |
| 1 | 140 | 1× | _____ |
| 1 | 140 | 0.4× | _____ |
| 3 | 140 | 1× | _____ |

`uSteps` 从 24 调到 140，单像素最坏采样次数放大近 6 倍；分辨率降到 0.4× 让像素数降到 16%。这两个旋钮对帧率的影响通常比球数大得多——但大到什么程度，得你自己的机器说了算。

## 为什么这算「复现」

整段 shader 不到 100 行，没有引入任何库，也不依赖 Shadertoy 的运行时。SDF 组合、光线步进、中心差分、软阴影——这四个部件拼起来就是经典 raymarching 的完整骨架。看懂之后，任何 SDF 场景（文字、分形、机械零件）都只是替换 `map` 函数而已。

另一种画法是完全不写 shader——[CSS 粒子](/p/repro-css-particles/)那篇里 80 个 div 就能出效果，代价的位置也从"每片元步数"换成了"合成层数量"。这段 shader 后来还当了另一篇的探针样本：它的 941 字节被 ANGLE 翻译成 5,175 字节 HLSL，`normalize(vec3(0.8,0.6,0.4))` 在编译期就被折叠成一个常量三元组，见[《拆 fragment shader 的编译链》](/p/glsl-compile-chain/)。

也是一屏看懂的路子，但完全在 CPU 上算的是[傅里叶级数逼近方波](/p/repro-fourier-series/)：同一条「看曲线量数字」的思路，把 fragment shader 换成 sin 求和，过冲峰高量到 17.898%——那篇里两个把测量脚本自己坑了的错误，比结论更值得看。

- 上一篇：[拆解浏览器事件循环：同一段代码，rAF 为什么排在两个 setTimeout 之后](/p/browser-event-loop/)
- 下一篇：[拆 WebGL 渲染管线：一个 drawArrays 怎么变成屏幕上的像素](/p/webgl-pipeline/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
