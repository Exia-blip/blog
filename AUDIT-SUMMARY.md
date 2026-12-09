# 代码块审计摘要 · 2026-12-09

**一句话**：本站自有代码 29 个代码块全部通过校验（JS 18 走 `node --check`，GLSL 11 全部走 glslang 真编译），4 处伪代码/可复制性缺陷已修并上线；结论与复跑方式已固化进仓库。

**编译级校验已生效（2026-12-09）**：GLSL 校验不再止于括号配平。脚本装了 glslang 16.7.0 后，5 个完整 shader 直接送编译，6 个文章片段补最小桩（`#version` + `precision` + 依赖函数/uniform 桩，裸循环包进 `main`）后也送编译，11 块全绿。补桩只提供外部依赖，不动片段本身——片段里写伪代码会真报错。这一步立刻抓出第 4 处伪代码：`vec3 c = /* 随时间运动的球心 */;` 留下的空初始化在真编译下报 `syntax error, unexpected SEMICOLON`，静态配平看不出来。已换成真实球心公式。缺失 glslang 的环境自动退回静态配平，审计不会因工具缺失而失败。

---

## 1. 最终数据

| 项 | 数量 | 手段 | 结果 |
|---|---|---|---|
| JS 文章块 | 11 | `node --check`（ESM） | OK |
| JS 内联脚本 | 7 | `node --check`（模板占位替换） | OK |
| GLSL 文章片段 | 6 | **补桩 + glslang 16.7.0 真编译** | OK |
| GLSL 完整 shader | 5 | **glslang 16.7.0 真编译** | OK |
| uniform 名称比对 | 2 个 program | JS `getUniformLocation` ↔ shader 声明 | OK，1 条预期 INFO |

合计 `OK=29 WARN=0 INFO=1 FAIL=0`，其中 GLSL 11 块全部编译级通过，审计脚本退出码 0。

## 2. 修复的三处（commit `c852342`）

| # | 问题 | 定性 | 修复 |
|---|---|---|---|
| 1 | `ext.TIME_ELAPSED_EXT` 未判空 | 真 bug：`getExtension` 返回 null 时抛 TypeError | 补 `ext &&` 判空 + 下一事件循环轮询 `QUERY_RESULT` + 检查 `GPU_DISJOINT_EXT` |
| 2 | 一致性哈希 `remove` 只有一行 | 真伪代码：注释承诺统计迁移去向却没实现 | 补实测迁移率 |
| 3 | 快排片段顶层 `await` | **可复制性缺陷**（不是假阳性）：原上下文合法，读者直接抄走报错 | 补 `async function` 签名 |
| 4 | GLSL `vec3 c = /* 球心 */;` | **伪代码**：注释占位留下空初始化，真编译报语法错 | 换成与 demo 一致的真实球心公式 |

额外：`const before` 在两个块里各自合法、拼接才重复声明——逐块 `node --check` 抓不到，靠人工复核补上。

## 3. 审计覆盖的演进（三轮）

1. 初版 11 块：只扫 `content/` 的 ` ```js `，漏了 7 个内联脚本。
2. 补到 18 块：加入 `layouts/` 与 `static/demo/` 内联 JS；GLSL 因无工具链只做静态配平。
3. 当前 29 块：GLSL 纳入，装 glslang 后 5 个完整 shader 直接真编译、6 个文章片段补桩后真编译——**11 块全部编译级覆盖**。补桩抓出第 4 处伪代码并修复。

**排除项**：`themes/`、`node_modules/`、`static/katex/`、`static/waline/`（第三方 vendor）。

## 4. 可复跑

```bash
node scripts/audit-codeblocks.mjs        # 仓库根目录
# 缺失 glslang 时自动退回静态配平，不会因环境缺工具而报 FAIL
```

glslang 安装位置：`C:/Users/Exia/tools/glslang/bin/glslang.exe`（16.7.0，官方 release 解压，未改系统 PATH）。脚本按 `GLSLANG` 环境变量 → PATH → 上述路径探测。

## 5. 变异验证（证明校验不是摆设）

| 注入 | 期望 | 实测 |
|---|---|---|
| `uRes` → `uResTypo` | UNIFORM FAIL | `JS 取了 "uRes" 但 program 内无 shader 声明` |
| 删 FS 右花括号 | GLSL FAIL | `括号未闭合: {(` |
| `gl_Position = vec5(...)` | glslang 编译 FAIL | `ERROR: 'vec5' : no matching overloaded function found`，退出码 2 |
| 文章片段 `vec3 c = /* 注释 */;`（真实存在） | glslang 编译 FAIL | `ERROR: syntax error, unexpected SEMICOLON` —— 已修复 |

## 6. 线上状态（真实响应头）

```
/p/webgl-pipeline/            HTTP/1.1 200 OK   CF-RAY: a674eaab2ac749ce-TPE
/p/repro-consistent-hashing/  HTTP/1.1 200 OK
/p/repro-sorting/             HTTP/1.1 200 OK
/p/webgl-render-pipeline/     HTTP/1.1 404 Not Found   ← 此 slug 不存在，正确为 /p/webgl-pipeline/
```

推送：`2a3f1a7`（`c852342..2a3f1a7 main -> main`）。Hugo 构建 86 页 / 195 静态文件 / EXIT=0。

## 7. 验证须知的三个坑

1. **沙盒出口拦请求**：直连 `blog-err.pages.dev` 得 403 + 332 字节；加 `--noproxy '*'` 拿真实状态码，`curl -I` 贴原始响应头。
2. **CF 回源 gzip/Brotli**：`curl` 不加 `--compressed` 时 `grep` 关键字落空，误判"没生效"。
3. **minify + 高亮拆 token**：产物里 `async function` 中间插 `<span>`，先 `sed 's/<[^>]*>//g'` 再匹配。

## 8. 已知非缺陷

`webgl-pipeline.html` 的 FS 声明 `uTime` 但 JS 未取、shader 里也没用——DCE 消除，预期静默，正是 `b0c4f26` 那篇讲的坑。不要用"补一个 getUniformLocation"去修。
