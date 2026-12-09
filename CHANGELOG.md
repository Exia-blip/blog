# 变更说明

记录会影响站点输出（页面 / sitemap / RSS / OG）的改动。纯内容更新不记。

本项目没有语义化版本号，按日期归档；每条注明提交哈希，可直接 `git show <hash>` 查看完整 diff。

---

## 2026-12-10 — lastmod 解析链改为 front matter 优先

**提交**：`1e60def` · **类型**：修复（静默故障）· **影响面**：全站 68 个 URL

### 问题

线上 sitemap 68 条 `<lastmod>` 里 64 条是同一个时间 `2026-12-10T00:48:49+08:00`，即 Cloudflare Pages 构建时刻。所有文章页底部「最后更新」都显示这个时间，包括 2026-11-24 发布、之后从未改动的 `hello-world`。

每次部署这个值都会整体刷新，搜索引擎会认为全站内容天天全变，`lastmod` 作为抓取调度信号失效。

本地构建正常（11 个不同值），故障只在线上，不报错、不 5xx、XML 语法合法。

### 根因

Hugo 默认的 lastmod 解析链是 `[":git", "lastmod", "modified"]`，`:git` 排第一，压过 front matter 手写值。Cloudflare Pages 用 `git clone --depth=1` 浅克隆，仓库里只有一个提交对象，因此每篇文件的「最后一次提交」都等于那次构建提交。`enableGitInfo` 在这种环境里不报错、不降级，直接返回一个技术上合法、语义上错误的时间。

完整取证见 `LASTMOD-DIAGNOSIS.md`。

### 变更内容

| 文件 | 改动 |
|---|---|
| `config/_default/hugo.toml` | 新增 `[frontmatter] lastmod = ["lastmod", "date"]`，摘掉 `:git`；`enableGitInfo` 的注释重写，说明它不再参与 lastmod |
| `layouts/sitemap.xml` | 仅注释：lastmod 来源与解析链指向 |
| `config/_default/params.toml` | 仅注释：「最后更新」触发条件 |
| `README.md` | 修正「线上能拿到真实提交时间」这条已被证伪的结论，加「不要把 `:git` 放回链里」警告；修补一处断句 |

`enableGitInfo = true` 保留 —— 它仍控制 `.GitInfo`（提交哈希等）元数据，只是不再影响 `lastmod`。`layouts/sitemap.xml` 的模板逻辑零改动。

### 行为变化

| 输出 | 改前 | 改后 |
|---|---|---|
| sitemap `<lastmod>` | 64/68 条 = 构建时刻 | 68 条各取自身 `date`（26 个唯一值），0 条 = 构建时刻 |
| RSS `<lastBuildDate>` | 每次构建刷新 | 稳定为最新文章的 `date` |
| 文章页「最后更新」 | 全站显示同一个假时间 | 仅当 front matter 手写 `lastmod` 时显示 |
| `og:article:modified_time` | 构建时刻 | 等于 `date` 或手写 `lastmod` |
| 页脚「最近更新」 | 构建时刻 | 全站最大 lastmod = 最新文章发布时间 |

### 验证

本地 `hugo --gc --minify` exit 0；sitemap 68 url / 68 lastmod / 26 唯一值，无构建时刻残留。

探针页（`date: 12-01`、`lastmod: 12-10T00:45`）验证四条出口全部认手写值：sitemap `<lastmod>`、footer「最后更新」、`og:article:modified_time`、RSS `<lastBuildDate>`。验完删页重建。

线上（推送后约 30–60 秒生效）：与本地 `public/sitemap.xml` 逐条比对，`loc` 68=68 一致、`lastmod` 68=68 一致；`hello-world` 页面 `article:modified_time` 回到 `2026-11-24T10:00:00+08:00`，「最后更新」出现 0 次；RSS 24 条 `pubDate` 全合 RFC 822，68 条 `lastmod` 全合 W3C Datetime。

### 使用上的变化

要给某篇文章标「改过」，在它的 front matter 加一行：

```yaml
lastmod: 2026-12-11T10:00:00+08:00
```

页面「最后更新」、`og:article:modified_time`、sitemap `<lastmod>`、RSS `<lastBuildDate>` 四条链路自动跟进，无需其他操作。

没写 `lastmod` 的文章，`Lastmod == Date`，不渲染「最后更新」行 —— 这是主题的既定行为（`ne .Lastmod .Date`），不是回归。

### 回滚

```bash
git revert 1e60def
```

回滚后 `lastmod` 重新依赖 git 提交时间，在 Cloudflare Pages 的浅克隆环境下会**立刻恢复成全站同一个构建时刻**。除回滚外没有中间态：要么信 front matter，要么信 `:git`。

### 注意

- 本次改动不影响排序。`params.toml` 的 `SortBy = "default"`，首页与分类页按 `date` 排，主题的 `ByLastmod` 分支不触发。
- 24 篇文章目前均未手写 `lastmod`，全站「最后更新」行整体不渲染。属预期结果。
- 本次改动消耗一次 Cloudflare Pages 构建配额（git 集成，500 次/月）。改配置类提交不能本地验证线上行为时，值得攒批再推 —— 但 `lastmod` 这种依赖构建环境的字段没法本地等效验证，只能推上去看。
