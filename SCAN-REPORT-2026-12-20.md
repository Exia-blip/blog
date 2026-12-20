# 全站扫描报告 · 2026-12-20

**结论**：扫了 251 个线上页面 + 本地产物 + 代码块，真问题 3 个，误报 4 类。3 个真问题已全部修复并上线（commit `d983232`）。

---

## 1. 扫描范围与工具

| 维度 | 手段 | 覆盖 |
|---|---|---|
| 线上页面 | `site-health-audit.mjs`，拆 `/zh`、`/en` 子 sitemap 各扫一遍 | 251 页（zh 125 + en 126） |
| 代码块 | `node scripts/audit-codeblocks.mjs` | OK=127，FAIL=13（误报见 §3） |
| SRI | `python ../check-sri.py` | 25 项本地资源 |
| 本地静态 | Python 逐行解析 front matter | 50 篇中文文章 + 英文配对页 |
| 构建 | `hugo --gc --minify --cleanDestinationDir` | RC=0，Pages 201/200 |

> 审计脚本只认 sitemap index 的首页，必须分别喂 `/zh/sitemap.xml` 和 `/en/sitemap.xml` 才能扫到全站。

---

## 2. 真问题（3 个，已全部修复）

| # | 问题 | 证据 | 影响 | 修复 |
|---|---|---|---|---|
| 1 | `/en/page/` 404 却被 sitemap 收录 | 英文 sitemap 126 条里唯一非 200；产物只有 `en/page/1..9/` 和 `index.xml`，没有 `index.html` | 搜索引擎抓到死链，SEO 扣分 | 新增 `layouts/sitemap.xml` 过滤以 `/page/` 结尾的虚拟分页页；新增 `static/en/page/index.html` 重定向到 `/en/` |
| 2 | 音乐播放器回滚不干净 | `params.yml` 里 `player.aplayer.enable: true`、`meting.enable: true`；线上每页加载 `APlayer.min.js`、`Meting.min.js` 并注入外域 `api.injahow.cn/meting` | 无用脚本开销 + 外域请求，播放器控制条早已回滚 | 两个 `enable` 改 `false`，模板整块不渲染（配置与本地资源保留，可随时恢复） |
| 3 | 5 个本地资源无 SRI | `check-sri.py`：25 项里 5 项空 integrity（`waline.esm.js`、`APlayer.min.js`、`Meting.min.js`、`waline.css`、`APlayer.min.css`） | 与其余 20 项不一致；同源风险低 | 按文件实际字节算 sha384 填入，25/25 一致 |

### 修复明细（commit `d983232`）

| 文件 | 改动 |
|---|---|
| `config/_default/params.yml` | `player.aplayer.enable` / `player.meting.enable` → `false`，注释说明保留配置以便恢复 |
| `layouts/sitemap.xml` | 新增。基于 `.Data.Pages` 复刻内建 sitemap 输出，过滤 `hasSuffix $p "/page/"`；hreflang 用 `.AllTranslations` + `.Language.Locale` 保留原 `zh-CN`/`en-US` 双链接 |
| `static/en/page/index.html` | 新增。meta refresh + `location.replace('/en/')` + canonical，让旧链接不再 404 |
| `data/vendor.yml` | 5 处空 `integrity` 填入 sha384 |

---

## 3. 误报（4 类，不用动）

| 项 | 表面现象 | 实际原因 |
|---|---|---|
| 代码块审计 FAIL=13 | 12 个是文章里的代码节选，顶层 `return` 在 ESM 里非法；1 个是 `comment.html` 的 `{{- if -}}` 被审计脚本替换成裸标识符 | 节选本来就不是完整模块；模板占位由 Hugo 求值，产物语法正常。OK=127，GLSL 全绿 |
| missingMeta=125 | 审计脚本报 125 页缺 description | 正则只认 `name="description"`，Hugo 压缩后输出无引号 `name=description`。实际每页都有 |
| sitemap 只扫 1 页 | 首轮报告只有首页 | 脚本不递归 sitemap index。拆成 `/zh`、`/en` 后扫到 251 页 |
| `/zh/robots.txt`、`/en/robots.txt` 404 | 两个子路径 404 | 根 `/robots.txt` 是 200，多语言子路径不需要各自的 robots，属正常 |

---

## 4. 干净的部分

251 页全部：无 404 资源、无重复 id、无混合内容、无外链脚本/样式、外链 SRI 齐全。

本地：50 篇文章中英配对齐全、front matter（title/description/date/cover）完整、封面文件全部存在、四张封面分布均衡（13/13/12/12）。

构建：Hugo RC=0，无报错。

---

## 5. 修复后验证

### 本地

```text
hugo --gc --minify --cleanDestinationDir   → RC=0，Pages 201/200
python ../check-sri.py                     → 扫描 25 ｜ 一致 25 ｜ 不一致 0 ｜ 无 SRI 0
grep -rl 'APlayer.min.js|Meting.min.js|api.injahow.cn' public --include=*.html → 空
public/en/sitemap.xml                      → 125 条（原 126），无 /en/page/
public/en/page/index.html                  → 存在，324 B
```

自定义 sitemap 与线上旧版逐条对比：**唯一差异是少了 `https://exia.pvf.cc/en/page/`，其余 125 条的 XML 内容逐字节一致**（含 `hreflang="zh-CN"` / `en-US"` 双链接）。

### 线上（部署后实测）

```text
GET /en/page/                          → 200（重定向页已生效）
GET /en/sitemap.xml                    → 125 条，0 处 /en/page/
GET /                   播放器残留匹配 → 0（APlayer / Meting / injahow / meting_api 全无）
GET /en/                播放器残留匹配 → 0
GET /                   integrity= 数量 → 2（仅 Hugo Pipes 指纹化的 site.css / stats-polish.js；主题模板对 local| 资源不输出 SRI 属性，vendor.yml 里的 integrity 是配置层校验字段）
```

CI 自动部署，未手动发版。

---

## 6. 复跑

```bash
cd /c/Users/Exia/WorkBuddy/2026-12-08-20-28-58

node site-health-audit.mjs https://exia.pvf.cc/zh site-health-zh.json
node site-health-audit.mjs https://exia.pvf.cc/en site-health-en.json

cd blog
node scripts/audit-codeblocks.mjs
python ../check-sri.py
export PATH="/c/Users/Exia/tools/hugo:/c/Users/Exia/tools/dart-sass:$PATH"
hugo --gc --minify --cleanDestinationDir
```

---

## 7. 遗留

- Algolia 搜索仍为骨架（`algolia_search.enable: false`），待提供 Application ID / Search-Only API Key / indexName 后启用。
- `api.injahow.cn` 与 `fontsapi.zeoseven.com` 仍在源码配置中出现：前者随播放器恢复重新进入产物（官方 demo 同款歌单 2265921590）；后者是官方同款字体 CSS，按此前「对齐官方 demo」的决定保留。
- **2026-12-20 晚**：老板要求「加上播放器」，`player.aplayer.enable` / `player.meting.enable` 改回 `true`。只恢复官方 demo 同款 APlayer + Meting，未加此前回滚的播放/暂停+倍速控制条。SRI 5 项填充与 sitemap 修复均保留。
