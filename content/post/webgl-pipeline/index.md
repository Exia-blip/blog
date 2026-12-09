---
title: "拆 WebGL 渲染管线：一个 drawArrays 怎么变成屏幕上的像素"
description: "从 JS 调用到帧缓冲，用本机 WebGL2 探针拆开七个阶段：编译与链接、图元装配、光栅化、片元执行，以及 GPU 计时为什么不能用 performance.now()。"
date: 2026-12-09T22:40:00+08:00
categories:
    - 拆解
tags:
    - WebGL
    - GLSL
image: ""
keywords:
    - WebGL
    - GLSL
    - 渲染管线
    - GPU
pitfalls:
    - "声明但没在 shader 里使用的 uniform 会被编译器消除：探针声明了 2 个（`uRes`、`uTime`），活跃列表只有 1 个。`getUniformLocation` 返回 `null` 时，`gl.uniform1f(null, ...)` 是静默无效，不报错也不生效。"
    - "`performance.now()` 量不到 GPU 时间——WebGL 命令只是异步入队，`now()` 测到的是 CPU 提交耗时。要量 GPU 用 `EXT_disjoint_timer_query_webgl2`，并且必须隔一个事件循环再读 `QUERY_RESULT`，同时检查 `GPU_DISJOINT_EXT`。"
    - "WebGL2 里即使不用顶点缓冲，也必须先 `bindVertexArray(gl.createVertexArray())` 再 draw。省略这一步在部分实现里能跑，在另一些实现里直接 INVALID_OPERATION。"
    - "headless / 软件渲染（SwiftShader、llvmpipe）下的编译和绘制耗时与真实显卡差几个数量级。探针数字只用来确认管线通路和阶段顺序，不要拿来做性能基准。"
    - "`gl_VertexID` 配合位运算能生成覆盖屏幕的大三角形，不需要上传顶点数据——但这是 WebGL2 / GLSL ES 3.00 特性，WebGL1 没有，别照抄。"
---

上一篇复现了 raymarching，一个 fragment shader 画出一个球。这篇往下拆一层：从 JS 调用 `drawArrays` 开始，到屏幕上一个像素亮起来，中间到底发生了什么。

和之前拆[ TLS 握手](/p/https-handshake/)、[Hugo 渲染管线](/p/hugo-render-pipeline/)、[CDN 回源](/p/cdn-origin/)用的是同一套办法——先跑一遍拿到真实数据，再按阶段拆开，最后讲清楚顺序为什么不能换。

![WebGL 渲染管线的七个阶段](/img/webgl-pipeline.svg)

{{< demo name="webgl-pipeline" title="WebGL 管线探针" desc="在你的浏览器里跑一遍：上下文参数、编译耗时、活跃 uniform 与 GPU 计时" >}}

## 先看实测环境

本机 headless Chrome 跑探针，读到的上下文参数：

```text
VERSION    WebGL 2.0 (OpenGL ES 3.0 Chromium)
GLSL       WebGL GLSL ES 3.00 (OpenGL ES GLSL ES 3.00 Chromium)
VENDOR     WebKit
RENDERER   WebKit WebGL

MAX_TEXTURE_SIZE             16384
MAX_FRAGMENT_UNIFORM_VECTORS 1024
MAX_VARYING_VECTORS          30
MAX_SAMPLES                  8
扩展数量                     32
```

注意 `RENDERER` 是 `WebKit WebGL`，说明这是软件渲染路径，不是独立显卡。后面所有耗时数字都要带着这个前提看。

## 七个阶段

### 1–2. JS 调用与上下文

`gl.drawArrays(gl.TRIANGLES, 0, 3)` 本身不画任何东西，它只是往 WebGL 状态机里提交一个命令。真正决定结果的是调用前已经设好的状态：当前 program、绑定的 VAO、uniform 值、视口。

这就是 WebGL 最难调试的地方——**没有"把参数传给 draw"这种事，只有"先改状态，再触发"**。

### 3–4. 顶点着色器与图元装配

探针的顶点着色器没有输入缓冲：

```glsl
#version 300 es
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
```

`gl_VertexID` 依次是 0、1、2，位运算展开后得到 `(0,0) (2,0) (0,2)`，减一后恰好三个覆盖整个裁剪空间的顶点。一个三角形盖满屏幕，片元着色器就会对每个像素跑一遍——这是全屏后处理的标准写法。

即使没有顶点属性，WebGL2 仍要先绑定一个 VAO。这是规范和实现之间的经典落差。

### 5. 光栅化

图元从裁剪空间映射到视口，然后决定哪些像素中心被三角形覆盖。这一步还会插值顶点输出——探针的顶点着色器没有 varying，所以没有插值开销；但一旦你从顶点传颜色或纹理坐标到片元，`MAX_VARYING_VECTORS = 30` 就是硬上限，超了直接链接失败。

### 6. 片元着色器

真正干活的地方。探针里是一段 60 步的 SDF 光线步进：

```glsl
for (int i = 0; i < 60; i++) {
  float d = map(ro + rd * t);
  if (d < 0.001 || t > 8.0) break;
  t += d;
}
```

这一段会在**每一个片元**上独立执行。512×512 的画布是 26 万个片元，最坏情况 1560 万次 `map` 调用。理解这一点，就能理解为什么片元着色器里的分支和循环比 CPU 代码敏感得多。

### 7. 帧缓冲与呈现

片元颜色写入默认帧缓冲，经过混合、深度测试等固定阶段，最后由合成器呈现到屏幕。这一步开发者几乎不写代码，但它是整条链路的出口——前面所有阶段的问题，最后都表现为这里"画得不对"。

## 从数据里读出的三件事

**编译不是瓶颈。** 探针这次读到顶点 0ms、片元 0ms、链接 0.1ms；重跑页面里的正式 demo 读到 0.000 / 0.000 / 0.000ms。重复运行会在 0～0.1ms 间波动，但量级说明它不在关键路径上——一段 60 步循环加 SDF 的 shader，编译开销始终在毫秒以下。"shader 太长导致卡顿"这个直觉通常是错的，运行时每个片元重复执行才是成本来源。

**编译器真的会删代码。** 探针声明了 `uRes` 和 `uTime` 两个 uniform，活跃列表里只有 `uRes`——片元着色器没用到 `uTime`，编译器直接消掉了。后果是 `getUniformLocation(p, 'uTime')` 返回 `null`，而 `gl.uniform1f(null, 1.0)` **不报错**。这类问题没有控制台输出，只能靠 `gl.getProgramParameter(ACTIVE_UNIFORMS)` 反查。

**计时必须换工具。** 32 个扩展里有 `EXT_disjoint_timer_query_webgl2`，这才是量 GPU 时间的正确入口。调用方式：

```js
const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
const q = gl.createQuery();
gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
gl.drawArrays(gl.TRIANGLES, 0, 3);
gl.endQuery(ext.TIME_ELAPSED_EXT);
// 隔一个事件循环再读，没就绪就继续等
const ready = gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE);
const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
const ns = ready && !disjoint ? gl.getQueryParameter(q, gl.QUERY_RESULT) : null;
```

探针读到单帧 0.009ms，重跑正式 demo 是 0.0597ms——差了 6 倍，仍同属微秒级。这些是软件渲染下的读数，只证明 timer query 通路可用，**不能当成显卡性能**；有价值的结论是"读数可重复获得"和它所在的量级，不是小数点后几位。上一篇里同步循环算出 Infinity FPS，根因就在这里——`performance.now()` 量的是 CPU 入队，不是 GPU 执行。

## 怎么自己验证

页面里的探针是完整实现，直接打开就能跑。想在 DevTools 里手工核对，按这个顺序：

1. `gl.getSupportedExtensions()` 看 timer query 在不在。
2. `gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS)` 逐个列名字，和源码声明对一遍。
3. `gl.getShaderInfoLog()` 和 `gl.getProgramInfoLog()` 即使编译成功也要看，驱动常在这里写警告。
4. `gl.getError()` 在每次状态变更之后调一次，别攒到最后——WebGL 只保留一个错误码。

## 拆到底

| 对象 | 入口 | 拆开看什么 |
|---|---|---|
| HTTPS | [TLS 1.3 握手](/p/https-handshake/) | 1-RTT 的四个时刻、证书在哪一包 |
| Hugo | [渲染 pipeline](/p/hugo-render-pipeline/) | config → content → 模板 → 资源管道 |
| CDN | [回源链路](/p/cdn-origin/) | DNS、TLS 终止、边缘缓存、回源 |
| WebGL | 本篇 | JS → 上下文 → 顶点 → 光栅化 → 片元 → 帧缓冲 |

四篇的结构是同一套：**拿真实数据 → 按阶段切开 → 解释顺序约束 → 给出验证方法**。拆协议、拆构建工具、拆网络、拆 GPU，方法是一样的。

## 结论

WebGL 的性能问题几乎从来不在"代码写得长不长"，而在"每个片元跑了多少次"和"计时工具用对没有"。把管线拆成七段之后，哪一段是当前瓶颈、该拿什么工具量，就能定位了。

下一篇复现篇会回到 shader 本身，用 raymarching 的旋钮把这里的"每个片元多少次"变成可以自己填的表。
