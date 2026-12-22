---
title: "拆 fragment shader 的编译链：941 字符的 GLSL 到 GPU 手里成了什么"
description: "用 WEBGL_debug_shaders 抓出 ANGLE 翻译后的真实文本：941 B 的 GLSL 变成 5,175 B 的 HLSL，其中 2,805 B 才是真正送进 D3DCompiler 的那一版。附常量折叠、死代码消除、循环不展开的实证，以及为什么 compileShader 只花 0.25 ms、gl.finish() 永远返回 0。"
date: 2026-12-10T22:20:00+08:00
cover: "/images/00247.82ea3f60.webp"
lastmod: 2026-12-10T22:20:00+08:00
categories:
    - 拆解
tags:
    - WebGL
    - GLSL
    - 编译
    - 性能
image: ""
keywords:
    - WebGL
    - GLSL
    - ANGLE
    - shader 编译
---

> This site offers a bilingual interface; article text is in Chinese (original).

写一段三十九行的 fragment shader，调 `compileShader`，然后 `getShaderParameter` 返回 true。整个过程 `performance.now()` 报 0 ms——不是快，是量不到。这篇要回答的是：这 0 毫秒里到底发生了什么，以及**你没看到的那部分什么时候才算做完**。

先给结论：你写的 GLSL 到真正跑在 GPU 上，中间过了四层翻译，而 Web 平台只让你看见第一层的全文。第二层只剩一个"编完了没有"的布尔值，第三层第四层连这个都没有。

![GLSL 到 GPU 指令的四层翻译](/img/glsl-compile-chain.svg)

## 先交代环境

| 项 | 值 |
|---|---|
| 渲染器 | `ANGLE (Microsoft, Microsoft Basic Render Driver (0x8C), Direct3D11 vs_5_0 ps_5_0, D3D11)` |
| WebGL | `2.0 (OpenGL ES 3.0 Chromium)` |
| GLSL | `ES 3.00` |

`Microsoft Basic Render Driver` 是 WARP——D3D11 的软件光栅，没有真 GPU。这一点要先说清楚：**这台机器上所有帧率数字都不代表真实显卡**，但**翻译链路是真的**。ANGLE 到 D3D11 到 HLSL 到 D3DCompiler 这一段，和插了张 NVIDIA 卡走的是同一条代码路径。

顺带一提扩展列表：`gl.getSupportedExtensions()` 返回 32 个，`WEBGL_debug_shaders` 和 `KHR_parallel_shader_compile` 都在，而 `EXT_disjoint_timer_query_webgl2` **不在**。后面两节都要用到这个事实。

## 四层，你只能看见第一层

| 层 | 谁在做 | 输入 → 输出 | 你能拿到什么 |
|---|---|---|---|
| L1 | ANGLE 前端 | GLSL ES → HLSL | `WEBGL_debug_shaders` 给全文 |
| L2 | D3DCompiler | HLSL → DXBC / DXIL | 只有 `COMPLETION_STATUS_KHR` |
| L3 | 显卡驱动 | DXBC → GPU 机器码 | 什么都没有 |
| L4 | GPU | 指令 → 每个片元的执行 | 本机连计时扩展都没有 |

L1 是同步的，跑在你的 JS 线程上；L2 往后是异步的，跑在 GPU 进程甚至驱动里。`compileShader` 只等到 L1 结束就返回。

## L1：唯一能读到全文的一层

探针 shader 就是[复现 Raymarching](/p/repro-shader-raymarching/)那篇里的核心，带 `calcNormal` 的三次差分，941 字节。抓法只有一行：

```js
const dbg = gl.getExtension('WEBGL_debug_shaders');
const text = dbg.getTranslatedShaderSource(shader);
```

但这里有个坑：**同一个 `shader` 对象，`link` 前后查到的长度不一样。**

| 查询时机 | 长度 | 内容 |
|---|---|---|
| `compileShader` 之后、`linkProgram` 之前 | 2,343 B | 只有 `INITIAL HLSL` 段 |
| `linkProgram` 成功之后 | 5,175 B | `INITIAL` + `COMPILER INPUT` |

`COMPILER INPUT HLSL` 段 2,805 字节，才是真正喂给 D3DCompiler 的最终文本。（两段之间还有几十字节的分隔注释，所以 2,297 + 2,805 不等于 5,175。）link 之后 ANGLE 才把它补全，因为资源绑定、常量缓冲布局要到链接阶段才定下来。**如果你在 compile 之后就去抓，会少看一半。**

941 → 5,175，膨胀 5.50 倍。多出来的是什么？贴一段真实的产物：

```hlsl
float f_map(in float3 _tp_3005)
{
    float _td_3006 = (length(_tp_3005) - 1.0);
    float _tpl_3007 = (_tp_3005.y + 1.0);
    (_td_3006 = min(_td_3006, _tpl_3007));
    return _td_3006;
}
```

三件事同时发生在这几行里：

1. **变量被改名。** `p` → `_tp_3005`，`d` → `_td_3006`，`pl` → `_tpl_3007`。模式是 `_t` + 原名首字母 + `_` + 全局递增编号。改名是为了避免和 HLSL 内建函数冲突（GLSL 里叫 `map` 的函数在 HLSL 里可能撞上关键字），编号则说明 ANGLE 内部有张全局符号表，编号跨 shader 递增。
2. **类型构造器被换掉。** `vec3(0.8, 0.6, 0.4)` 在 HLSL 里没有对应重载，ANGLE 生成一批 `vec3_ctor()` 转发函数兜着：`vec3_ctor(float)` / `vec3_ctor(float,float,float)` / `vec3_ctor(float2,float)`。
3. **`0.001` 变成 `0.00100000005`。** 你在源码里写的常量，从第一天起执行的就是 float32 能表示的那个近似值。

## 编译器顺手做了三件事

这三件事都不用你开优化开关，L1 阶段就发生了。

**一、常量折叠。** 一个六行的完整 shader：

```glsl
#version 300 es
precision highp float;
out vec4 fragColor;
void main() {
    float v = sin(0.5) * cos(0.5) + pow(2.0, 10.0);
    fragColor = vec4(vec3(v), 1.0);
}
```

产物的对应行是：

```hlsl
(out_fragColor = float4(1024.42078, 1024.42078,
                        1024.42078, 1.0));
```

`pow(2,10)` 是 1024，`sin(0.5)*cos(0.5)` 是 0.4207，加起来 1024.4207，编译期就算完了。同理 `normalize(vec3(0.8,0.6,0.4))` 直接变成：

```hlsl
float3(0.742781401, 0.557086051, 0.3713907)
```

**二、死代码消除。** 探针里声明了 `uniform float uTime;` 但正文没用它。链接后查：

```js
gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS)   // 1
```

只剩 `uRes` 一个。`uTime` 从 uniform 表里彻底消失——这也是[拆 WebGL 渲染管线](/p/webgl-pipeline/)那篇里"一个 uniform 是怎么静默消失的"的机制来源：不是驱动偷懒，是 ANGLE 前端在翻译阶段就把没有读者的 uniform 删了，上报的表里自然没有。

**三、循环完全不展开。** 这是最反直觉的一条。写固定次数的循环：

```glsl
#version 300 es
precision highp float;
out vec4 fragColor;
void main() {
    vec3 acc = vec3(0.0);
    for (int i = 0; i < 256; i++) {
        acc += normalize(vec3(float(i), 1.0, 2.0));
    }
    fragColor = vec4(abs(acc), 1.0);
}
```

把 `256` 换成 `4`，看看 HLSL 多长：

| 循环次数 | HLSL 产物长度 | `for` 出现次数 |
|---|---|---|
| 4 | 921 B | 1 |
| 256 | 923 B | 1 |

**差 2 个字符**，就是"4"和"256"的位数差。ANGLE 原样保留了 `for` 循环，一个都没展开。展开是 L2 的事——而 L2 不在你的线程上。

## 0.25 ms 是怎么量出来的

单次 `compileShader` 用 `performance.now()` 包住，四组不同规模全部报 0。原因不在编译快，在计时器：

```js
const vals = new Set();
for (let i = 0; i < 20000; i++) {
  vals.add(performance.now());
}
[...vals].sort((a, b) => a - b);  // 54 个值，间隔 0.1 ms
```

分辨率被钳在 **0.1 ms**（`crossOriginIsolated` 为 false）。单次编译在这个量级以下，报 0 是必然的。

换成批量摊薄——同一份源码加不同注释扰动，避免命中缓存，跑 200 次取总时长：

| 循环次数 | 200 次总耗时 | 摊到单次 |
|---|---|---|
| 1 | 58.7 ms | 0.294 ms |
| 16 | 45.1 ms | 0.226 ms |
| 64 | 49.6 ms | 0.248 ms |
| 256 | 47.0 ms | 0.235 ms |

**0.23 到 0.29 ms，和循环次数没有关系。** 结合上一条"循环不展开"就说得通了：这 0.25 ms 干的是语法解析、类型检查、常量折叠、改名这些和代码规模弱相关的事；真正的优化和代码生成压根没在这一层发生。

## 那后端到底编完没有

`KHR_parallel_shader_compile` 就是为了回答这个问题诞生的。它给一个查询键：

```js
const ext = gl.getExtension(
  'KHR_parallel_shader_compile');
gl.getShaderParameter(shader,
  ext.COMPLETION_STATUS_KHR);
```

本机 `COMPLETION_STATUS_KHR` 是 37297。`compileShader` 一返回就查，结果：

| 循环次数 | `compileShader` 调用耗时 | 立即查询 | 首次查到 true |
|---|---|---|---|
| 8 | 0 ms | **false** | 2.8 ms 后 |
| 128 | 0 ms | **false** | 1.7 ms 后 |
| 512 | 0 ms | **false** | 1.9 ms 后 |
| 2048 | 0 ms | **false** | 2.1 ms 后 |

**`compileShader` 返回时，后端还在编译。** 这四个规模全都一样（1.7 到 2.8 ms 的抖动主要是轮询间隔造成的），说明这段延迟里占大头的是跨进程往返，不是编译本身的工作量。

含义很直接：`getShaderParameter(shader, COMPILE_STATUS)` 返回 true，只证明 **L1 通过了**，不证明这个 shader 能跑。在没有这个扩展的浏览器上，你没有任何办法区分"编完了"和"前端过了、后端还在排队"——只能直接 `drawArrays` 然后接受可能的第一次卡顿。

## L2 的产物拿不到，但它的抱怨是 L1 代传的

L2 之后连符号表都看不到，但编译错误的文本你一定会遇到。注意下面块左侧的 1、2 是本站代码块的行号，别和报错里的行号混了：

```
ERROR: 0:4: '=' : dimension mismatch
ERROR: 0:4: '=' : cannot convert from
  'highp 3-component vector of float'
  to 'highp float'
```

格式是 `<file>:<line>: <token> : <message>`。`0` 不是行号，是**文件名位**——`shaderSource` 没给 shader 命名，ANGLE 用 `0` 顶上。真正有用的是后面那个 `4`，它指的是**你 GLSL 源码的第 4 行**（从 1 开始），不是 HLSL 的行号。这点很关键：翻译后膨胀了 5 倍多，但报错始终指回你的原文，因为 L1 保留了一张行号映射表。

几条真实输出，都是一行就复现的：

| 你写的 | 报的 |
|---|---|
| `vec3 a; float b = a;` | `dimension mismatch` + 完整类型名 |
| 用了没声明的变量 | `'undeclaredVar' : undeclared identifier` |
| 漏了分号 | `'}' : syntax error`（错在下一行） |
| 缺 `#version 300 es` 却用 `out` | `storage qualifier supported in GLSL ES 3.00 and above only` |

最后一条特别容易踩：GLSL 没写 `#version` 就默认 1.00，`out` 直接不认，而报错只说"3.00 以上支持"，不告诉你当前按 1.00 在解析。

## 精度限定符在这台机器上是装饰

`getShaderPrecisionFormat` 三个值：

| 限定符 | rangeMin | rangeMax | precision |
|---|---|---|---|
| highp | 127 | 127 | 23 |
| mediump | 127 | 127 | 23 |
| lowp | 127 | 127 | 23 |

**三个完全一样。** D3D11 后端只认 FP32，`mediump` / `lowp` 在 HLSL 里没有对应物，ANGLE 就统一映射成 `float`。所以在 D3D11 上写 `mediump` 既不省带宽也不省算力，纯粹是给移动端 GLES 留的可移植性标记。真要在移动 GPU 上省，得靠 Mali / Adreno 那套实现，这条路径测不出来。

## 想量 GPU 时间，`gl.finish()` 不等你

到这里只剩最后一个问题：L4 到底跑了多久。教科书答案是 `gl.finish()`，实测：

| 负载 | `gl.finish()` 中位数 | 之后 `readPixels(1×1)` |
|---|---|---|
| 256² / 64 步 | **0 ms** | 0.5 ms |
| 1024² / 256 步 | **0 ms** | 5.7 ms |
| 2048² / 512 步 | **0 ms** | 19.5 ms |
| 1024² / 1024 步 ×4 | **0 ms** | 20.2 ms |

四组负载跨了 40 倍，`finish()` 稳定报 0，`readPixels` 稳定跟着负载走。`gl.finish()` 的语义是"客户端没有待提交命令了"，不是"像素画完了"——在这个 ANGLE 后端上它根本不阻塞到光栅结束。想真等一个结果落地，只能用 `readPixels` 制造一次真同步，或者上 fence sync。

而正确的工具本该是 `EXT_disjoint_timer_query_webgl2`——它给的是 GPU 自己的时间戳，不受 CPU 排队影响。这个扩展**不在本机那 32 个里**：WARP 是软件光栅，"GPU 时间"这个概念在这里不存在。

所以在这台机器上，量 L4 只剩一条路：从外面看帧节拍。这也正是[拆解浏览器事件循环](/p/browser-event-loop/)里那个结论的另一面——`requestAnimationFrame` 的间隔里混着合成、vsync 和主线程调度，你改的是 shader，看到的却是整帧的抖动。

## 一张表收口

| 你想知道 | 该问谁 | 问得到吗 |
|---|---|---|
| 我的 GLSL 被改成了什么 | `WEBGL_debug_shaders`（**link 之后**） | 能，全文 |
| 有没有常量被折叠、变量被删 | 同上，或查 `ACTIVE_UNIFORMS` | 能 |
| 编译要多久 | 200 次批量摊薄 | 能，但只覆盖 L1 |
| 编译真的完了吗 | `COMPLETION_STATUS_KHR` | 只有 true/false |
| 后端生成了什么指令 | 没有 API | 不能 |
| 这段 shader 在 GPU 上跑多久 | `EXT_disjoint_timer_query_webgl2` | 本机不支持 |

## 怎么自己验证

四段都能一行跑完，粘到控制台即可。注意抓翻译产物必须在 link 之后：

```js
const cv = document.createElement('canvas');
const gl = cv.getContext('webgl2');
const dbg = gl.getExtension('WEBGL_debug_shaders');

const head = '#version 300 es\n';
const body = 'precision highp float;\nout vec4 c;\n';
const tail = 'void main(){ c = vec4(1.0); }';

const sh = gl.createShader(gl.FRAGMENT_SHADER);
gl.shaderSource(sh, head + body + tail);
gl.compileShader(sh);

dbg.getTranslatedShaderSource(sh).length;  // 短版

const p = gl.createProgram();
gl.attachShader(p, sh);
gl.linkProgram(p);

dbg.getTranslatedShaderSource(sh).length;  // 长版
```

计时器分辨率那一行更值得单独跑一次，因为它决定了你后面所有数字的可信度：

```js
const s = new Set();
for (let i = 0; i < 20000; i++) s.add(performance.now());
console.log(s.size, '个不同值');   // 54
```

## 结论

`compileShader` 不是"编译 shader"，是"把 GLSL 翻译成 HLSL 并交给后端"。真正的代码生成在你调完它之后还会继续一小会儿，而你没有任何同步手段知道它什么时候结束——除非有这个 KHR 扩展。

顺着这条线往回看：管线那篇拆的是"编译完之后每一段干了什么"，这篇拆的是"编译这一步本身在什么位置结束"。再往上，[不用 WebGL 的粒子效果](/p/repro-css-particles/)是另一个极端——它的成本全在合成层，压根不经过这条链；[排序可视化](/p/repro-sorting/)则卡在同一个瓶颈上：帧节拍。

---

同一条线的其他几篇：[拆 WebGL 渲染管线](/p/webgl-pipeline/) · [复现 Raymarching SDF](/p/repro-shader-raymarching/) · [拆解浏览器事件循环](/p/browser-event-loop/) · [CSS 粒子](/p/repro-css-particles/) · [排序可视化](/p/repro-sorting/)

- 上一篇：[curl 的三个假阴性：403、gzip、CDN 传播延迟](/p/curl-false-negatives/)
- 下一篇：[拆 Cloudflare Pages 的构建：一次 push 到线上可见，中间隔了什么](/p/pages-build-deploy/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
