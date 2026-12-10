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

## 回滚

```bash
git revert 8c23382
```

会同时撤掉新文、配图和五篇互链。只想撤互链、保留新文的话，按上表逐篇删掉新增的正文段，并把 `lastmod` 改回 `2026-12-10T01:12:00+08:00`。

## 附带的一处修正

[《拆 fragment shader 的编译链》](/p/glsl-compile-chain/)正文里写 5 篇旧文链接时，主题的相关文章区不算硬链，所以五篇正文都要手动加。这是第一次把「相关文章自动，不算正文引用」这条规则落实到操作上——以后做系列文互链都按这个来。
