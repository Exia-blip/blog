# lastmod 全站塌成一个时间：排查、修复与复用手册

> 2026-12-10 · 提交 `1e60def` · 影响面：sitemap / RSS / 页面「最后更新」/ OG
>
> 这份文档解决两件事：一次具体故障的完整取证，以及**如何发现「本地对、线上不对」这类静默错误**的通用流程。以后遇到同类症状，直接从第 6 节开始套。

---

## 1. 结论（先看这段）

站点所有页面的 `lastmod` 被 Cloudflare Pages 的浅克隆污染，68 条 sitemap `<lastmod>` 里 64 条变成同一个构建时刻。

根因不是 Hugo 的 bug，是一条被低估的默认值：

```toml
# Hugo 默认（用 hugo config 可看到）
[frontmatter]
  lastmod = [":git", "lastmod", "modified"]
```

`":git"` 排在第一位 —— **git 提交时间压过 front matter 手写的 lastmod**。而 Cloudflare Pages 构建时执行 `git clone --depth=1`，仓库里只有一个提交对象，于是每篇文件的「最后一次提交」都等于那次构建提交。

修法是把 `:git` 从链里摘掉，回落为「手写 lastmod → date」两段，不再接受第三个不可控输入：

```toml
[frontmatter]
    lastmod = ["lastmod", "date"]
```

---

## 2. 症状

线上 `https://blog-err.pages.dev/` 有两个反常：

1. 所有文章页底部都显示「最后更新 2026年12月10日 00:48」，包括 11-24 发布的 `hello-world` —— 一篇没改过的文章不可能有 12-10 的更新时间。
2. sitemap 里 `<lastmod>` 大量重复，而且那个时间在每次部署后都整体刷新。

第二条最致命：搜索引擎拿到的是「全站每次构建都全变」，`lastmod` 作为抓取调度信号直接失效，等于这个字段白写。

**为什么容易漏**：本地构建完全正常。`public/sitemap.xml` 里有 11 个不同的 `lastmod`，每篇各是各的。错误只存在于线上，且不报错、不 5xx、页面能打开、XML 语法合法。

---

## 3. 取证

### 3.1 确认线上真实值（不是本地）

```bash
TS=$(date +%s)
curl -sS --noproxy '*' --compressed -H "Cache-Control: no-cache" \
  "https://blog-err.pages.dev/sitemap.xml?t=$TS" -o sm.xml

grep -o '<url>' sm.xml | wc -l              # 68
grep -o '<lastmod>' sm.xml | wc -l          # 68
grep -o '<lastmod>[^<]*' sm.xml | sed 's/<lastmod>//' | sort -u | wc -l   # 改前：2
```

改前输出：

```
url=68  lastmod=68  uniq=2
2026-12-08T00:00:00+08:00     ← 4 条：分类/标签索引页
2026-12-10T00:48:49+08:00     ← 64 条：全部文章，同一个时刻
```

那个 `00:48:49` 是构建时刻，不是任何一篇文章的发布时间。

### 3.2 确认本地是正常的

```bash
hugo --gc --minify
grep -o '<lastmod>[^<]*' public/sitemap.xml | sed 's/<lastmod>//' | sort -u | wc -l   # 11
```

**11 vs 2** —— 本地正确、线上错误。差异只可能来自两处：构建环境，或数据源。这一步把排查范围直接砍掉一半。

### 3.3 定位到 git

```bash
cd blog
git log --oneline -1                       # 本地仓库有 53 个提交（成文时）
test -f .git/shallow && echo "浅克隆" || echo "完整历史"
git log -1 --format=%cI -- content/post/hello-world/index.md
```

本地 `hello-world` 最后一次提交是 `2026-12-08T23:28:11+08:00`（批量修复那次），线上却是 `2026-12-10T00:48:49` —— **线上拿到的提交时间和本地任何一个提交都对不上**，只能解释为「仓库里只有一个提交」。

Cloudflare Pages 的 Git 集成固定用 `git clone --depth=1`，`--depth=1` 只取最新一个提交。`.git` 目录存在（所以 `enableGitInfo` 不报错、不报警），但 `git log` 只有一条记录，所有文件的「最后修改」自然全是那一条。

### 3.4 验证默认值

```bash
hugo config | grep -A3 '^\[frontmatter\]'
```

输出里 `lastmod` 是 `[':git', 'lastmod', 'modified']`。`:git` 在首位，手写值根本轮不到。

---

## 4. 根因链

```
Cloudflare Pages: git clone --depth=1
        ↓
仓库内只有 1 个提交对象
        ↓
enableGitInfo = true  →  Hugo 为每个文件调 git log 取最后一次提交时间
        ↓
所有文件 → 同一个提交 → 同一个时间戳（= 构建时刻）
        ↓
Hugo 默认 [frontmatter] lastmod 链里 ":git" 排第一位，压过手写 lastmod
        ↓
.Lastmod 全站归一 → sitemap / RSS / 页面「最后更新」/ og:modified 全部污染
```

三个条件缺一不可：浅克隆 + `enableGitInfo` + 默认解析链。任何一环断开，故障消失。

顺带一条教训：`enableGitInfo` 在浅克隆下**不会报错也不会降级**，它拿到的是一份「技术上正确、语义上错误」的数据。这类故障最难查，因为它通过了所有「能跑就行」的检查。

---

## 5. 取舍：三条路

| 方案 | 做法 | 换来什么 | 代价 | 结论 |
|---|---|---|---|---|
| A 仓库侧（采用） | `[frontmatter] lastmod = ["lastmod", "date"]` | 结果与构建环境无关，完整克隆/浅克隆/Direct Upload 完全一致 | 改内容不会自动更新 lastmod，要手写 | ✅ |
| B 构建侧 | CF 控制台 build command 改 `git fetch --unshallow && hugo ...` | 保留 git 时间语义，不用手写 | 依赖后台配置，随时可能被平台改回；每次构建多拉一次全history，失败即构建失败 | ❌ 不采用 |
| C 全量手写 | 给 24 篇都补 `lastmod:` | 精确 | 24 篇都是刚发的，`date` 就是真实时间，硬编等于造假数据 | ❌ 现阶段无意义 |

选 A 的核心理由：**发布链路不应该依赖一个自己控制不了的环境细节**。B 方案把正确性押在「平台永远用深度克隆」上，而这恰好是这次出问题的原因。

A 的代价可以接受：博客不是高频改写的内容站，需要标注「改过」时手写一行 `lastmod:`，成本远低于让 68 个页面天天骗搜索引擎。

---

## 6. 修复

三个文件，两处实质改动 + 两处注释校准。

### `config/_default/hugo.toml`

```toml
# .GitInfo 元数据（提交哈希 / 作者 / 提交时间），供模板按需取用。
# 注意：它不参与 .Lastmod 计算 —— 解析链见下方 [frontmatter]。
enableGitInfo = true

[frontmatter]
    lastmod = ["lastmod", "date"]
```

`enableGitInfo` 保留 —— 它是 `.GitInfo`（提交哈希等）的开关，模板可能要用；只是不再让 `:git` 参与 `lastmod`。这两件事被 Hugo 放在同一个开关边上，是这次踩坑的诱因之一。

### `layouts/sitemap.xml` / `config/_default/params.toml`

只改注释，说明 `lastmod` 来源与「最后更新」触发条件，避免下一个人（或下一轮自己）照着旧注释再把 `:git` 放回去。模板逻辑零改动。

### 同步校准 `README.md`

README 原文写着「实测 Cloudflare Pages 构建环境带 `.git`，线上能拿到真实提交时间」—— 这条结论是错的，已重写，并加了「不要再把 `:git` 放回链里」的显式警告。

**这一步不能省**。错误结论留在 README 里，下次排查会先信它，等于给自己埋雷。

---

## 7. 验证

### 7.1 本地

```bash
hugo --gc --minify
grep -o '<lastmod>[^<]*' public/sitemap.xml | sed 's/<lastmod>//' | sort -u | wc -l   # 26
```

### 7.2 手写 lastmod 是否真的穿透全链路

配置改完，验证不能只看「值变了」，要确认四条出口都认手写值。用一个临时探针页（`date: 12-01` / `lastmod: 12-10T00:45`），构建后逐条查，查完删页重建：

```
sitemap  <lastmod>2026-12-10T00:45:00+08:00
footer   最后更新 2026年12月10日 00:45          ← 主题 ne .Lastmod .Date 判定通过
og       article:modified_time content='2026-12-10T00:45:00+08:00'
RSS      <lastBuildDate>Thu, 10 Dec 2026 00:45:00 +0800
```

四条全中。**只验证 sitemap 一条是不够的** —— 页面 footer 和 RSS 走的是不同模板路径。

### 7.3 线上

推送后不要立刻抓，Wrangler Pages 需要时间。用「lastmod 唯一值」当判据轮询，比猜时间可靠：

```bash
for i in $(seq 1 8); do
  TS=$(date +%s)
  N=$(curl -sS --noproxy '*' --compressed -H "Cache-Control: no-cache" \
      "https://blog-err.pages.dev/sitemap.xml?t=$TS" \
      | grep -o '<lastmod>[^<]*' | sed 's/<lastmod>//' | sort -u | wc -l)
  echo "[$i] $(date +%H:%M:%S) uniq=$N"
  [ "$N" -gt 2 ] && break
  sleep 25
done
```

实测 `[1] 01:02:03 uniq=2 → [2] 01:02:29 uniq=26`，即推送后约 30–60 秒生效。

最终线上数据：

```
url=68  lastmod=68  uniq=26
最早 2026-11-24T10:00:00+08:00     ← hello-world，与发布日期一致
最晚 2026-12-10T00:12:00+08:00     ← cf-pages-quota，最新一篇
grep -c "2026-12-10T00:48:49" → 0  ← 旧的构建时刻一条不剩
```

### 7.4 逐条比对，不看总数

数量相同不代表内容相同 —— 68 条对 68 条可能全错位。所以本地 `public/sitemap.xml` 与线上抓下来的文件做集合比对：

```python
loc     本地/线上: 68 68  -> 一致
lastmod 本地/线上: 68 68  -> 一致
```

### 7.5 抽查一篇老文章

`hello-world`（2026-11-24 发布，之后没改过内容）：

```
article:published_time' content='2026-11-24T10:00:00+08:00'
article:modified_time'  content='2026-11-24T10:00:00+08:00'   ← 改前是构建时刻
「最后更新」出现次数: 0                                        ← 改前有，且是假日期
<time class=article-time--published datetime=2026-11-24T10:00:00+08:00>2026年11月24日</time>
```

「最后更新」消失是**预期结果不是回归**：`Lastmod == Date`，主题 `ne` 判假，不渲染。文章的发布日期显示正常。

---

## 8. 复用清单：本地对、线上不对

这类故障的通用排查顺序，按能砍掉最多分支的顺序排：

1. **先确认线上真实值。** 加 `?t=$(date +%s)` 破缓存，带 `--noproxy '*'`（本机代理会拦），带 `--compressed`（不加会拿到压缩流 grep 不到）。用 `curl -I` 看 `cf-cache-status` / `age`。
2. **再确认本地值。** 两者相同 → 问题在构建环境之外（DNS/CDN/缓存）；两者不同 → 问题在构建环境或数据源。
3. **问「线上这个值是怎么算出来的」。** 追到具体字段的来源，不要停在「显示不对」。
4. **列出所有输入源。** 这次是 `[":git", "lastmod", "modified"]` 三个，其中 `:git` 不可控。
5. **验证每个输入在线上环境的实际值。** 不是「理论上应该有」，是跑命令看。`git log` 在浅克隆里只有一条，这是可以一条命令看出来的。
6. **改，然后逐条比对，不只看总数。**
7. **回写文档，把错误结论删掉。** 旧结论不删，下次一定先信它。

补充三条通用判断：

- **平台托管构建 ≠ 本地构建。** 构建环境是黑盒时，不要假设它和本地一致。能本地验证的只在本地有效。
- **字段值「看起来合理」不等于正确。** 那个 `2026-12-10T00:48:49` 是合法 RFC3339、是真实存在的时间戳，唯一的问题是它跟内容无关。
- **静默降级比报错危险。** `enableGitInfo` 拿不到完整历史时既不报错也不警告，直接给你一份错的数据。凡是有「拿不到就回退」逻辑的配置项，都要问一句：回退路径拿到的值对不对？

---

## 9. 坑位表

| 坑 | 后果 | 正确做法 |
|---|---|---|
| `grep -c '<loc>'` 数行 | minify 后整个 XML 在一行，返回 `1` | `grep -o '<loc>' \| wc -l` |
| 本地 `--noproxy` 之外还忘了 `--compressed` | grep 到二进制，匹配 0 条 | 两个都带 |
| 抓完立刻比对 | CF 还在构建，拿到上一版 | 用唯一值数量当判据轮询 |
| Git Bash 的 `/tmp` 与 Windows Python 的 `/tmp` 不是同一个目录 | `FileNotFoundError` | `cygpath -w /tmp/sm.xml` 取真实路径 |
| 直接 `printf 'lastmod: ...' >> index.md` | 追加到文件末尾，不在 front matter 里，Hugo 读不到 | 用探针页，或插在头部 `---` 之间 |
| `sed 's/<[^>]*>//g'` 去标签 | 连 `<a href=...>` 一起删掉，「最后更新」上下文丢失 | 先定位再截上下文（`python` 取 `find` + 切片） |
| `git config core.autocrlf=true` 导致每次 add 都有 CRLF warning | 不是错误，索引一直是 LF | 忽略，别批量转换行尾 |
| 只看 `sitemap` 就宣布修好 | footer / RSS 是另外两条模板路径，可能没跟上 | 四条出口逐个验 |

---

## 10. 遗留与后续

- **24 篇文章目前都没有手写 `lastmod`**，全站「最后更新」行整体不渲染。这是设计结果，不是缺失 —— 它们都是刚发的，`date` 就是真实时间。等哪篇发布隔天又改了内容，加一行 `lastmod:` 它就自己出现。
- **页脚「最近更新」**取 `.Site.Lastmod`（全站最大 lastmod），现在等于最新一篇文章的发布时间。语义正确，随新文章发布自然前移。
- **`enableGitInfo = true` 保留着**。如果确认没有任何模板用 `.GitInfo`，可以关掉省一点构建时的 `git` 调用；留着也不影响 `lastmod`，因为 `:git` 已不在链里。
- **同类风险点**：任何依赖「文件系统时间 / git 元数据 / 排序随机性」的字段，在托管构建环境里都可能和本地不一致。当前站点已无此类字段。
