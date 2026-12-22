---
title: "拆 WebGL 渲染管线：一个 drawArrays 怎么变成屏幕上的像素"
description: "从 JS 调用到帧缓冲，用本机 WebGL2 探针拆开七个阶段：编译与链接、图元装配、光栅化、片元执行，以及 GPU 计时为什么不能用 performance.now()。"
date: 2026-12-09T22:40:00+08:00
cover: "/images/00247.82ea3f60.webp"
lastmod: 2026-12-11T00:25:00+08:00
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

> This site offers a bilingual interface; article text is in Chinese (original).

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
// 扩展不支持时不要碰 ext.TIME_ELAPSED_EXT
const q = ext && gl.createQuery();
if (ext) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
gl.drawArrays(gl.TRIANGLES, 0, 3);
if (ext) gl.endQuery(ext.TIME_ELAPSED_EXT);

// 隔一个事件循环再读，没就绪就继续等
if (ext) (function poll() {
  const ready = gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE);
  const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
  if (!ready) return requestAnimationFrame(poll);
  const ns = !disjoint
    ? gl.getQueryParameter(q, gl.QUERY_RESULT) : null;
  console.log(ns === null ? '读取失败' : ns / 1e6 + ' ms');
})();
```

探针读到单帧 0.009ms，重跑正式 demo 是 0.0597ms——差了 6 倍，仍同属微秒级。这些是软件渲染下的读数，只证明 timer query 通路可用，**不能当成显卡性能**；有价值的结论是"读数可重复获得"和它所在的量级，不是小数点后几位。上一篇里同步循环算出 Infinity FPS，根因就在这里——`performance.now()` 量的是 CPU 入队，不是 GPU 执行。

## 怎么自己验证

页面里的探针是完整实现，直接打开就能跑。想在 DevTools 里手工核对，按这个顺序：

1. `gl.getSupportedExtensions()` 看 timer query 在不在。
2. `gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS)` 逐个列名字，和源码声明对一遍。
3. `gl.getShaderInfoLog()` 和 `gl.getProgramInfoLog()` 即使编译成功也要看，驱动常在这里写警告。
4. `gl.getError()` 在每次状态变更之后调一次，别攒到最后——WebGL 只保留一个错误码。

## 展开：一个 uniform 是怎么静默消失的

"编译器真的会删代码"在探针里只占一行，但它是 WebGL 里一类**静默失败**的典型——没有报错、没有警告，只有画面不动。值得单独拆开。

### 声明不等于活跃

链接 program 时，GLSL 编译器做的是依赖图分析：从 `fragColor` 往回追溯，只有能影响到最终输出的变量才被标记为 active uniform。`uniform float uTime;` 这一行只是声明，不构成"使用"。

探针的片元着色器里，颜色只由 `gl_FragCoord`、`uRes` 和 SDF 步进结果决定。`uTime` 没有任何路径通往 `fragColor`，于是链接器把它从活跃表里摘掉——`ACTIVE_UNIFORMS` 从 2 变成 1。

### 为什么静默

WebGL 规范写得很明确：**location 为 `null` 时，`uniform*` 调用被静默忽略，不产生任何错误**。这是设计选择，目的是让开发者能安全地写：

```js
const loc = gl.getUniformLocation(p, "uTime");
if (loc) gl.uniform1f(loc, t);   // 合法写法
```

代价是拼错名字和变量被优化掉表现完全一样：都返回 `null`，赋值无声无息。`gl.getError()` 干净，控制台干净，只有画面不动。

### 四种触发场景

| 场景 | 例子 | 本质 |
|---|---|---|
| 重构残留 | 删掉动画代码，声明和 JS 赋值留着 | 死代码消除（DCE） |
| 常量折叠 | `if (1.0 > 2.0) c = sin(uTime);` 整枝被消 | DCE |
| 条件编译 | `#if 0 ... uTime ... #endif` | 预处理阶段就没了 |
| 名字不一致 | JS 写 `uTime`，GLSL 写 `u_time` | 不是 DCE，症状相同 |

区分方法：查 `gl.getActiveUniform(p, i).name` 的完整列表。名字根本不在表里 → 被优化掉；名字在表里但 `getUniformLocation` 仍返回 `null` → 多半是拼写或数组下标写法问题（数组 uniform 的名字会带 `[0]` 后缀）。

### 三份 shader 的对照

| Shader | `uTime` 用途 | 活跃列表 | 结果 |
|---|---|---|---|
| raymarching demo | 球的位置动画，`map()` 里直接引用 | 含 `uTime` | 动画正常 |
| 正式管线 demo（页面里的探针） | 声明了，`main()` 完全没引用 | 只有 `uRes`（2 / 1） | `getUniformLocation` 返回 `null` |
| 临时探针简化版（已删） | 从 raymarching 简化时删了动画，声明和赋值忘了同步删 | 只有 `uRes`（2 / 1） | 同上，最初就是这么踩到的 |

最初踩坑的是第三行那个临时探针：它从 raymarching shader 简化而来，我把动画删了，声明和 JS 赋值留在原处，属于"重构残留"那一类。正式 demo 是整理后的版本，为了展示"声明 2 / 活跃 1"这个现象保留了同样的写法——别以为只有临时版会中招。

### 为什么跨平台会"玄学"

DCE 是**允许**的优化，不是**强制**的。编译器可以选择保守保留未使用的 uniform。所以同一份 shader：

- 桌面驱动：可能保留 `uTime`，动画照常
- 移动 GPU（Mali / Adreno）：大概率消除，动画不动
- 本机 ANGLE + SwiftShader：实测消除

"我电脑上是好的"不能证明代码正确——这类 bug 按设备分布，不按代码版本分布。

### 代码检查清单

- [ ] **取值即判空**：`getUniformLocation` 返回 `null` 就记日志，不要直接传给 `uniform*`。
- [ ] **启动时对账**：把源码里声明的 uniform 名和 `ACTIVE_UNIFORMS` 列表比一遍，缺的逐个报错。
- [ ] **归一化数组名**：对账前去掉 `name[0]` 的 `[0]` 后缀，否则数组 uniform 永远对不上。
- [ ] **重构后重查**：删动画、改分支、动 `#if` 之后重新列一次活跃表，别信上次的结论。
- [ ] **跨设备过一遍**：桌面和移动端各跑一次，只在本机正常不算验证通过。
- [ ] **别依赖保留行为**：不要假设"没用到的 uniform 编译器会留着"——DCE 非强制。

配套两个函数，可以直接抄：

```js
function setUniform1f(gl, program, name, value) {
  const loc = gl.getUniformLocation(program, name);
  if (loc === null) {
    console.warn(`[WebGL] uniform "${name}" 不存在或已被优化掉`);
    return false;
  }
  gl.uniform1f(loc, value);
  return true;
}

function auditUniforms(gl, program, declared) {
  const active = new Set();
  const n = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const u = gl.getActiveUniform(program, i);
    active.add(u.name.replace(/\[0\]$/, ""));
  }
  for (const name of declared) {
    if (!active.has(name))
      console.error(`[WebGL] uniform 未激活: ${name}`);
  }
}
```

第一个挡住"赋值无效"，第二个在启动时把声明与活跃表的差异一次性暴露出来。探针面板上的"声明 / 活跃 2 / 1"就是第二段的实时版。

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

复现篇用[raymarching 的旋钮](/p/repro-shader-raymarching/)把这里的"每个片元多少次"变成可以自己填的表。但"编译与链接"那一段究竟在哪一刻结束，是[另一篇](/p/glsl-compile-chain/)的事：`COMPILE_STATUS` 返回 true 时，后端其实还没编完。本篇讲的是编译完之后每一段干了什么，那篇讲的是编译这一步本身在哪里收尾。

---

> 这一跳在整条链路里的位置，见[《从 URL 到像素：一次请求在我这条链路上发生了什么》](/p/url-to-pixel/)。

- 上一篇：[复现 Raymarching SDF 着色器：一个 fragment shader 画出一个球](/p/repro-shader-raymarching/)
- 下一篇：[一次代码块审计跑了四轮：我漏掉的比抓到的多](/p/audit-log/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
