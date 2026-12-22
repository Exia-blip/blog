---
title: "一次代码块审计跑了四轮：我漏掉的比抓到的多"
description: "从「11 个 JS 块全过」到「29 块全部编译级校验」，中间补了内联脚本、GLSL 着色器、补桩片段。四轮里我自己的误判和漏项，比抓到的伪代码更值得记。"
date: 2026-12-09T23:20:00+08:00
cover: "/images/00241.0a3fa808.webp"
categories:
    - 记录
tags:
    - 审计
    - 代码质量
    - Hugo
image: ""
keywords:
    - 审计
    - 代码块
    - 伪代码
    - glslang
pitfalls:
    - "第一轮只扫了文章的 ```js 块，完全没意识到 layouts/ 里的内联 `<script>` 也会进产物。11 这个数字看起来完整，其实漏了 7 个。"
    - "GLSL 被「非 JS 类型」一句话排除掉，等于没验——而它恰恰是本站最容易藏伪代码的语种。排除项必须写清楚理由，不能只写排除。"
    - "「无遗留 TODO/FIXME」的初判太宽：把 LQIP 占位、搜索 placeholder 当正常用法一笔带过，没打开文件看。这属于「看起来排除了，实际没读」。"
    - "静态括号配平会漏掉语法错误：`vec3 c = /* 注释 */;` 的括号是配平的，只有真编译才报 `unexpected SEMICOLON`。"
    - "审计脚本放在会话临时目录等于一次性动作。挪进仓库 scripts/ 并写进 README，才叫可复跑。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

这篇不写技术方案，写过程。一次自己对自己代码的审计，跑了四轮，每轮都是被问出来的。

记下来是因为：**我漏掉的比抓到的多**。这个比例比结论本身更有参考价值。

## 起因：一句「全部修完了」

前一轮我把三处伪代码修完，说「已全部清除」。对方回了三点质疑，每条都成立：

1. 证据不可复核——commit 哈希、线上 200、11 块全过，全是我的自述，对方无法独立验证。
2. 内联脚本没查。`head/custom.html` 这类模板里的 JS 不在「文章代码块」范围，但同样进产物、同样会出错。
3. 「无遗留 TODO」判定太宽，LQIP 占位、搜索 placeholder 被一句话带过。

第 2 点是硬伤。第一轮的结论是「11 个 JS 块全过」——听着完整，实际只扫了 `content/` 里 ```js 标记的块。

![四轮审计的覆盖演进：11 → 18 → 29](/img/audit-log.svg)

## 第二轮：11 → 18

补上 `layouts/` 全部模板和 `static/demo/` 四个 demo 的内联 `<script>`，总数从 11 变成 18。漏掉的 7 个分布：

```
layouts/_partials/head/custom.html        统计埋点
layouts/_partials/header/custom.html      公告条关闭逻辑
layouts/_partials/comments/provider/waline.html  Waline 初始化
static/demo/css-particles.html            粒子 demo
static/demo/shader-raymarching.html       着色器 demo
static/demo/sort-visualizer.html          排序 demo
static/demo/webgl-pipeline.html           管线探针
```

这 7 个都不是「文章示例」，是真的会在线上跑的代码。第一轮把它们排除在外，理由只是「不是 ```js 块」——这个理由站不住。

同轮还纠正了一处定性错误：顶层 `await` 片段，我最初判「假阳性」，因为片段本来就在 async 函数体里。但读者是直接抄代码跑的，补了 `async function` 签名就说明我实际也认了这点。**定性摇摆会让审计记录失去参考价值**，该写成「可复制性缺陷，已修」。

## 第三轮：GLSL 不是「非 JS」就能排掉

对方指出：两个 FAIL 是 `type="x-shader/x-fragment"` 的着色器，被我按「非 JS」排掉了。但审计目标是「看起来能跑、实际跑不了的代码」，GLSL 恰恰是本站最容易藏伪代码的地方。

那时候本机没有 glslangValidator、naga、glslc，只能做括号配平 + uniform 声明与 JS 侧 `getUniformLocation` 双向比对。静态配平能抓括号缺失，抓不到语法错误。

装 glslang 之后（16.7.0，官方 release 解压，没改 PATH），5 个完整 shader 直接送真编译。第一版比对逻辑还写错了——拿单 shader 的声明集合去套 JS，VS 缺 FS 的 uniform 全报 FAIL。改成按「文件 + program」聚合声明，5 个 FAIL 归零。

## 第四轮：片段补桩

剩下 6 个文章片段没有 `#version`，是完整 shader 的切片，静态配平覆盖不了。补最小桩——`#version 300 es` + `precision highp float;` + 缺失的 `map`/`sdSphere`/`sdPlane` 函数桩 + `uBalls`/`uSteps`/`uTime`/`uRes` uniform 桩 + 裸循环包进 `main()`——再送编译。

补桩只提供外部依赖，**不动片段本身**。所以片段里的伪代码照样炸。

炸出来的第一处：

```glsl
// @audit-skip 反面教材：注释占位留下空初始化，编译必然失败
vec3 c = /* 随时间运动的球心 */;
```

注释占位留下空初始化，真编译报 `syntax error, unexpected SEMICOLON`。括号是配平的，静态配平看不出来。已换成与 demo 一致的真实球心公式。

这是第四处伪代码。前三处是：timer query 未判空、一致性哈希 remove 只有一行、快排顶层 await。

## 四轮下来，方法论沉淀了什么

**1. 证据要能被别人复核，不是自己说「过了」。**

- commit 哈希要能被 `cat-file` 查出来
- 线上状态要贴 `curl -I` 的原始响应头，不能用被拦的请求推
- 校验结果要给逐块的清单和基数，不能只报一个「全过」

第一轮这三条全踩了。对方在 workspace 根目录跑 `git rev-parse` 拿到 fatal（仓库在 `blog/` 子目录），拿三个页面全 403（沙盒出口拦截，不是站点状态）——两个「失败」其实都是环境问题，但我没提供可复核的证据，才让对方只能当成自述。

**2. 排除项必须写理由，不能只写排除。**

「GLSL 排除」和「GLSL 因为没工具链暂时静态配平」是两回事。前者看起来像故意跳过，后者是明确的边界。README 里现在写的是后者。

**3. 校验脚本要能证明自己有用。**

光跑出「全 OK」不能说明脚本在工作——可能它根本没检测到东西。所以做了变异测试：

| 注入 | 期望 | 实测 |
|---|---|---|
| `uRes` → `uResTypo` | uniform FAIL | `JS 取了 "uRes" 但 program 内无 shader 声明` |
| 删 FS 右花括号 | GLSL FAIL | `括号未闭合: {(` |
| `gl_Position = vec5(...)` | glslang FAIL | `'vec5' : no matching overloaded function found` |

三个注入都被抓到，脚本才可信。

**4. 一次性动作要固化成可复跑。**

审计脚本最初写在会话临时目录，换机器就没了。挪进 `scripts/audit-codeblocks.mjs`，README 写一行用法，才算闭环。现在的基线是 29 块、`OK=29 WARN=0 INFO=1 FAIL=0`，任何改动跑一遍就知道有没有回归。

## 最后一条：边界要留在记录里

现在能说的是「29 块全部通过校验」，能补充的是：

- 11 个 GLSL 里，5 个是完整 shader 直接编译，6 个是补桩片段编译——后者验证的是「片段补上下文后能否编译」，等价于「读者抄进完整 shader 会不会炸」，和 demo 里整段 shader 的编译仍是两个层次。
- JS 的 `node --check` 只查语法，不查运行时。类型错误、未定义变量、逻辑 bug 都不在覆盖范围。
- 那 6 个补桩片段用 `#line` 让错误行号对应原文，但桩本身是脚本生成的，不是读者看到的代码。

这些边界不写，下一轮的人（或者下一轮的我）会把「29 块全过」理解成「代码全部正确」。那是过度承诺。

- 上一篇：[拆 WebGL 渲染管线：一个 drawArrays 怎么变成屏幕上的像素](/p/webgl-pipeline/)
- 下一篇：[Cloudflare Pages 免费额度实测：一天 37 次部署，离上限还有多远](/p/cf-pages-quota/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
