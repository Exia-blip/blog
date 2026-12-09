---
title: "复现 Raymarching SDF 着色器：一个 fragment shader 画出一个球"
description: "从 SDF 距离函数到光线步进，再到中心差分法线和软阴影，用一段 WebGL2 fragment shader 从零复现经典 raymarching 场景。"
date: 2026-12-09T21:00:00+08:00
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
    - "基准测试别用同步循环 + performance.now()：WebGL 是异步提交的，计时器精度也不够，headless 下会直接算出 Infinity FPS。要看性能就看 rAF 的真实帧间隔。"
    - "分辨率缩放要同时改 canvas.width/height 和 gl.viewport；只改后者画出来的图会被拉伸，球变成椭圆。"
---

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
        vec3 c = /* 随时间运动的球心 */;
        d = min(d, sdSphere(p - c, 0.85));
    }
    return d;
}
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

## 实测性能

本机 headless Chrome，1 球 / 60 步 / 分辨率 1006×566（1× 原生）：

| 指标 | 数值 |
|---|---|
| FPS | 60.0 |
| 帧耗时 | 16.7ms |

60 FPS 是 headless 环境的帧率上限，看不出参数差异——所以 demo 里把步进上限、球数、分辨率都做成可调，读者可以在自己机器上观察。`uSteps` 从 24 调到 140 时，步进循环的最坏情况放大近 6 倍；分辨率降到 0.4× 则让像素数降到 16%，这两个旋钮对帧率的影响比球数大得多。

## 为什么这算「复现」

整段 shader 不到 100 行，没有引入任何库，也不依赖 Shadertoy 的运行时。SDF 组合、光线步进、中心差分、软阴影——这四个部件拼起来就是经典 raymarching 的完整骨架。看懂之后，任何 SDF 场景（文字、分形、机械零件）都只是替换 `map` 函数而已。

## 踩坑记录

1. **`#version 300 es` 必须是第一行**，前面空行或注释都不行，WebGL2 编译会失败。
2. **步进循环要有硬上限**，GPU 不喜欢无限循环，驱动会杀掉超时 kernel。
3. **法线 epsilon 取 0.0012 左右**，太小出噪点，太大高光位置偏。
4. **计时别用同步循环**：WebGL 异步提交，`performance.now()` 在 headless 下精度不够，会算出 Infinity FPS。看 rAF 的真实帧间隔才靠谱。
