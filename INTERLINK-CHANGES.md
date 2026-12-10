# 渲染线五篇正文互链 · 变更说明

记录提交 `8c23382`（2026-12-10 22:37，已上线）里「五篇旧文正文互链」这一部分的完整改动。配图和主文《拆 fragment shader 的编译链》在 [CHANGELOG.md](CHANGELOG.md) 里另有条目，这里只讲互链。

## 为什么单独记一份

主题的「相关文章」是按 tags 自动算的，页面底部那几张卡片不算正文里的硬引用。五篇旧文虽然同属渲染/动画这条线，但正文里谁也没提谁——新读者从其中任意一篇进来，看不到这条线的全貌。

这次的动作是：**在正文里补硬链，把五篇连成环，再让每篇都指向新文。** 主题自动推荐照旧，多出来的一层是作者主动写的、有上下文的引用。

## 环的结构

```
拆 WebGL 渲染管线
  → 复现 Raymarching SDF
  → CSS 粒子
  → 排序可视化
  → 拆解浏览器事件循环
  → 回到拆 WebGL 渲染管线
```

每篇另外加一条指向《拆 fragment shader 的编译链》（`/p/glsl-compile-chain/`）。环保证任意入口都能走完五篇，新文作为「编译这一步」的补充挂在每个节点上。

## 逐篇改动

| 文件 | 正文新增的链接与上下文 | lastmod |
|---|---|---|
| `content/post/webgl-pipeline/index.md` | 把结尾一句改成指向 raymarching 旋钮 + 编译链；点明「COMPILE_STATUS 返回 true 时后端还没编完」，本篇讲编译之后、那篇讲编译收尾 | `2026-12-10T22:28:00+08:00` |
| `content/post/repro-shader-raymarching/index.md` | 加「另一种画法是不写 shader」→ CSS 粒子；并交代本篇的 941 B shader 后来当了编译链的探针样本（翻译成 5,175 B HLSL） | 同上 |
| `content/post/repro-css-particles/index.md` | 加「这条路不经过着色器编译」→ 对比编译链四层翻译；再加「同属纯 JS 动画」→ 排序可视化 | 同上 |
| `content/post/repro-sorting/index.md` | 加「每帧能画多少步取决于帧预算」→ 事件循环的 rAF 节拍；再指向编译链的度量方式 | 同上 |
| `content/post/browser-event-loop/index.md` | 加「rAF 间隔不是 shader 执行时间」→ 渲染管线七段的量法 + 编译链里 `gl.finish()` 恒返回 0 的实测 | 同上 |

五篇各 1–2 条硬链，共 7 条正文引用（环 5 条 + 指向新文 5 条中有 3 条与环内合并成一句，实际新增链接数见下）。

## 不是简单堆链接

每条引用都带一句「为什么相关」，不是把 URL 甩在结尾：

- `webgl-pipeline` → 编译链：用「编译之后 vs 编译收尾」的分工划清两篇边界
- `raymarching` → CSS 粒子：用「写 shader vs 不写 shader」做对照
- `raymarching` → 编译链：交代自己的 shader 被拿去当探针，形成数据上的因果
- `css-particles` → 编译链：指出成本位置不同（合成层 vs 翻译链）
- `css-particles` → 排序：同属纯 JS 动画，但测的东西不同
- `sorting` → 事件循环：帧预算和 rAF 是同一把尺子
- `event-loop` → 渲染管线 + 编译链：rAF 间隔混着合成、vsync、主线程调度

这样从任意一篇跳出去，都知道下一篇讲的是同一个问题的哪个侧面。

## 验证

| 项 | 结果 |
|---|---|
| 正文链逐篇核对 | 线上抓取五篇，切掉「相关文章」段后只数正文，链接全部存在 |
| 环的闭合 | 五篇首尾相接，`webgl-pipeline` 再次指回自身形成闭环 |
| `lastmod` 生效 | 五篇同步到 `2026-12-10T22:28:00+08:00`，线上「最后更新」与 `og:article:modified_time` 均出现（机制来自 `1e60def`） |
| sitemap | 76 条（原 75），新文条目 `lastmod` 为 `2026-12-10T22:20:00+08:00` |
| 代码块审计 | `OK=53 WARN=0 INFO=1 FAIL=0`（原 45，新增 8 块走 glslang 真实编译，非补桩） |
| 配额 | 主提交 `8c23382` 吃 1 次 Pages 构建；本说明走 `[CF-Pages-Skip]`，check-runs 里只有 Actions 的 `build`，未吃配额 |

> sitemap 的 76 是 `8c23382` 当次的数。之后三篇拆解延伸文上线（`522e84b`），2026-12-11 实测已是 81 条（81 loc / 81 lastmod），见下节。

## 2026-12-11 复核：环还在不在，代码块还漏不漏

工作区曾整片回退到互链之前的版本（三篇拆解延伸文、配图、本说明在本地全部消失，`git status` 显示为 `D`）。先从 HEAD 恢复，再按「不看历史结论、只认当场数据」重跑一遍。

| 项 | 当场实测 |
|---|---|
| 构建 | `hugo --gc --minify --ignoreCache` exit 0，132 页 / 214 静态文件 / 47 alias |
| 产物大小 | 三篇拆解延伸文 45,915 / 43,555 / 44,558 B，`glsl-compile-chain` 57,714 B（与 `522e84b` 当次一致，恢复无损） |
| sitemap | 81 `<loc>` / 81 `<lastmod>` |
| 环闭合（产物 HTML 里数 `href=`） | `webgl-pipeline→raymarching` 1、`raymarching→css-particles` 2、`css-particles→sorting` 2、`sorting→event-loop` 1、`event-loop→webgl-pipeline` 1 |
| 指向新文 | 五篇各 1–2 处 `href=/p/glsl-compile-chain/` |
| 三篇新文出链 | 站内链接 25 个唯一值，指向不存在的路径 0 个 |
| 代码块审计 | `OK=53 WARN=0 INFO=1 FAIL=0` |
| 配图 | 三篇 + 编译链篇，`naturalWidth=860`，四张全部加载完成 |

### 追加修正：五篇的代码块横向溢出

复核时发现环里四篇的 `pre` 有横向滚动条，不是本轮互链引入的，是原来就在：中文注释按 2 个字宽算，把 648px 的内容区顶了出去。最宽的 `css-particles` 溢出 308px，`webgl-pipeline` 129px。

修法只有一条：按 CJK 双宽折算显示宽度，把超过 ~68 字符的行在语义边界折开，注释提到行首。改动集中在 5 个代码块：

| 文件 | 折行位置 |
|---|---|
| `webgl-pipeline` | `createQuery()` 行尾中文注释提到上一行；三元表达式按 `?` 分段；`auditUniforms` 里 `getActiveUniform(...).name` 拆成两步；`console.error` 改成换行续写 |
| `repro-shader-raymarching` | `vec3 c = vec3(cos(a)…` 的参数按逗号断开 |
| `repro-css-particles` | `box-shadow`、`animation`、`60%` / `100%` 两个 keyframe 的 `translate3d` 参数各拆一行，缩进从 33 空格收到 14 |
| `browser-event-loop` | `Promise.resolve().then` 的回调换行；`// 错：永不交还主线程` 从行尾提到行首；`console.log` 里的 `performance.now()` 提成 `const gap` |

提交 `4b7592c`。四篇 `lastmod` 同步到 `2026-12-11T00:25:00+08:00`，`repro-sorting` 内容没动、保持 `22:28`。

复验（headless Chrome，逐页量 `pre.scrollWidth - pre.clientWidth`）：

```
pages-build-deploy         pre=18 溢出=0
cache-key                  pre=12 溢出=0
hugo-template-lookup       pre=24 溢出=0
webgl-pipeline             pre=12 溢出=0   ← 原 129 / 51
repro-shader-raymarching   pre=10 溢出=0   ← 原 13
repro-css-particles        pre= 6 溢出=0   ← 原 308
repro-sorting              pre= 6 溢出=0
browser-event-loop         pre=12 溢出=0   ← 原 50 / 141 / 54 / 50
glsl-compile-chain         pre=24 溢出=0
```

`body` 横向溢出全程 0，审计基线不动。这次是内容变更，`4b7592c` 会正常吃 1 次 Pages 构建配额 —— 折行必须重新渲染才上线，没法用 skip 标记绕。

---

## 回滚

```bash
git revert 8c23382
```

会同时撤掉新文、配图和五篇互链。只想撤互链、保留新文的话，按上表逐篇删掉新增的正文段，并把 `lastmod` 改回 `2026-12-10T01:12:00+08:00`。

## 附带的一处修正

[《拆 fragment shader 的编译链》](/p/glsl-compile-chain/)正文里写 5 篇旧文链接时，主题的相关文章区不算硬链，所以五篇正文都要手动加。这是第一次把「相关文章自动，不算正文引用」这条规则落实到操作上——以后做系列文互链都按这个来。
