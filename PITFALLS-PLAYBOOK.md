# 排障坑位手册（8 条实录）· 2026-12-27

> 来源：`/p/domain-cache-recovery/` 的 `pitfalls` 字段，对应 `5ef1b99` → `c8afe1a` 一次真实发布故障。
> 适用栈：Hugo 0.171.2 + `hugo-theme-reimu` + Cloudflare Pages / Workers / Service Worker。
> 用法：按症状查速查表 → 复制判定命令 → 按修复动作落地 → 跑防复发检查。

## 速查表

| # | 症状 | 一句话判定 | 主命令 |
| --- | --- | --- | --- |
| 1 | 某个域名全站打不开、只剩一页能开 | 权威 DNS `Status=3` 才是 NXDOMAIN，别信单次 curl | DoH 查 A/AAAA/CNAME/NS/SOA |
| 2 | 首页新了，点文章没反应、强刷无效 | 固定名 JS 被 CF 边缘 + 浏览器 HTTP 缓存两层锁住 | `curl -sSI` 看 `cf-cache-status` / `Age` |
| 3 | 自动化点击后几篇「点不动」 | 视口外元素未 `scrollIntoView`，命中链为空 | `document.elementFromPoint` |
| 4 | 批量校验文章页全报 308 | CF Pages 无尾斜杠规范跳转，不是断链 | `curl -sSL` |
| 5 | 体检只扫到 1 页、meta 全是 missing | sitemapindex 未展开；minify 去掉了属性引号 | 展开 `<loc>` + 无引号 meta 正则 |
| 6 | 浏览器报一堆坏图，curl 却全 200 | lazysizes 占位 `src="" data-src="..."` | 按 `data-src` + 网络 4xx 二次核对 |
| 7 | 本地改完 push 被拒 | 远端有手改提交，需 rebase 而非 force push | `git stash` → `git rebase origin/main` |
| 8 | 文章页没生成，断链检查却报 1 条 | Hugo 默认跳过未来 `date` | 核对 `date` 与当前时刻 |

---

## 1. 权威 DNS 判定必须看 Status 码

**触发**：`exia.pvf.cc` 上「全站只有一篇能打开」，本机 curl 对主域报 CONNECT 502，容易误判成代理故障。

**根因**：出网代理对失效域的 CONNECT 直接回 502；父域 `pvf.cc` 仍解析正常，只有 `exia` 子域记录在 freedns 上消失。本地 DNS / 浏览器缓存还留旧 IP，请求能打到 CF 边缘，边缘只对曾缓存过的那一篇留有旧 HTML 副本，其余路径回源时因域名无绑定而失败。

**判定命令**：

```bash
for t in A AAAA CNAME NS SOA; do
  printf "%-6s " "$t"
  curl -sS -H 'accept: application/dns-json' \
    "https://cloudflare-dns.com/dns-query?name=exia.pvf.cc&type=$t" \
    | python -c "import json,sys; d=json.load(sys.stdin); print('status=', d.get('Status'), [a.get('data') for a in d.get('Answer',[])])"
done
# 交叉验证
curl -sS -H 'accept: application/dns-json' "https://dns.google/resolve?name=exia.pvf.cc&type=A"
```

**修复**：切到已绑定且解析正常的域（`baseURL` + `_middleware.js` 的 `CANONICAL_HOST`），或回域名注册商恢复子域记录并在 CF Pages 重新绑定。

**防复发**：域名续费/解析变更纳入发布前检查；`_middleware.js` 的 301 目标不得指向未验证解析的域名。

---

## 2. network-first 只解决一半：固定名脚本的两层旧缓存

**触发**：首页已显示新文章，点击文章无反应；`Ctrl+F5` 无效。

**根因**：`/js/main.js`、`/js/pjax_main.js` 无内容哈希。CF Browser Cache TTL 把 `/js/*` 改写成 `Cache-Control: public, max-age=14400`，边缘残留 `HIT / Age 299` 的旧 JS；`sw.ts` 从 `staleWhileRevalidate` 改成 `networkFirst` 后，`fetch(request)` 仍会命中浏览器 HTTP 缓存里的旧脚本。旧 Pjax 配新 HTML，点击事件被吞。Service Worker 拦截请求，强刷绕不过。

**判定命令**：

```bash
curl -sSI "https://$HOST/js/main.js" | grep -iE '^HTTP/|cache-control|cdn-cache-control|cf-cache-status|age'
curl -sSI "https://$HOST/js/main.js?v=$(date +%s)" | grep -iE 'cache-control|cf-cache-status'
```

**修复**：
1. `static/_headers` 对 `/js/*` 设 `Cache-Control: no-store` + `CDN-Cache-Control: no-store`（精确到 `/js/*`，避免给 `/*` 加缓存压住 `/css/*` 的 `immutable`）。
2. `sw.ts` 的 `networkFirst` 用 `fetch(request, { cache: "no-store" })`。
3. `/js/*` 分支加 `?swv=${VERSION}` 探针，与可能残留的旧无参缓存 key 隔离；响应仍以原始无参数 `request` 为 key 存入 SW cache 供断网回落。`VERSION` 已从「部署时间戳」改为手动固定值（`2026-12-30.1`）——时间戳会让 `sw.js` 每次构建都变，逼迫所有访客每次发版都装新 SW（`skipWaiting` / `clients.claim` / 删旧缓存 / `controllerchange`，旧版还会直接 `location.reload`）。`/js/*` 已实测 `no-store` 恒 BYPASS，新鲜度不靠这个版本号。
4. `service_worker.ts` 删除 `controllerchange` 自动 `location.reload()`，只置 `__swUpdated` 标记让 Pjax 点击退化为整页导航。

**防复发**：发版后复查 `/js/main.js` 缓存头应为 `no-store` / `cf-cache-status: BYPASS`；`sw.js` 里的 `VERSION` 不得使用构建时间戳，只有 SW 逻辑或 `preCache` 列表变化时才手工 +1。

---

## 3. 点击回归先查命中链，别先改业务代码

**触发**：自动化真浏览器点击，前两篇成功、后四篇「点不动」。

**根因**：测试脚本用 `getBoundingClientRect()` 取视口坐标却没先 `scrollIntoView`，后四篇元素 y 超过 1000 px 视口，`document.elementFromPoint` 返回 `null`，鼠标点到了空白处。

**判定代码**（DevTools / Puppeteer / CDP 通用）：

```js
const a = [...document.querySelectorAll('.post-link')]
  .find(x => x.getAttribute('href') === href);
a.scrollIntoView({ block: 'center' });
const r = a.getBoundingClientRect();
const pt = [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)];
const el = document.elementFromPoint(pt[0], pt[1]);
const chain = [];
for (let c = el; c && chain.length < 4; c = c.parentElement)
  chain.push(c.tagName + '.' + (c.className || '').toString().slice(0, 40));
// 期望 chain[0] 为 A.post-link 或其子元素；无遮挡层
```

**修复**：测试脚本加 `scrollIntoView`。业务代码不动。

**防复发**：点击类回归失败先输出 `elementFromPoint` 命中链 + `scrollY` + `sw` 状态，再判断是否真是前端故障。

---

## 4. 无尾斜杠 308 是规范跳转，不是断链

**触发**：`curl` 批量校验 55 篇文章页全部报 308。

**根因**：CF Pages 对 `/p/slug` 自动 308 到 `/p/slug/`，属于规范 URL 跳转。

**判定命令**：

```bash
curl -sSL -o /dev/null -w "%{http_code} %{url_effective}\n" "https://$HOST/p/slug"
```

**修复**：无需改站点；批量校验脚本统一加 `-L`。

**防复发**：写死 `curl -sSL`；`check-internal-links.py` 按 CF Pages 的 308 规则归一化后再判断链。

---

## 5. 体检脚本的两个静默盲区

**触发**：`site-health-audit.mjs` 只扫到 1 页，同时报 280 条 `missingMeta`。

**根因**：
1. Hugo 生成的 `sitemap.xml` 是 `<sitemapindex>`，不展开子文件 `<loc>` 就只读到索引本身。
2. `hugo --minify` 把 `<meta name="description">` 压成 `<meta name=description>`，只匹配带引号属性的正则必然误报。

**判定命令**：

```bash
curl -sS "https://$HOST/sitemap.xml" | head -c 300
curl -sS "https://$HOST/" | grep -o '<meta[^>]*description[^>]*>' | head -3
```

**修复**：
- 递归展开 `sitemapindex` 中所有子 sitemap 的 `<loc>` 再逐页扫描。
- meta 正则兼容无引号属性，例如 `/<meta[^>]+name=["']?description["']?/i`。
- 单行压缩 sitemap 统计条数用 `grep -o '<loc>' | wc -l`，不要用 `grep -c '<loc>'`（后者只数行）。

**防复发**：审计脚本自身纳入变更清单；盲区用「已知页面总数 vs 实际扫描页数」交叉验证。

---

## 6. lazysizes 占位不是坏图

**触发**：浏览器体检统计 `imgBroken > 0`，但静态资源请求 404 = 0。

**根因**：lazysizes 懒加载图片初始为 `src=""` + `data-src="/images/..."`，页面未滚动时 `complete=true && naturalWidth=0`，被当成坏图。

**判定代码**：

```js
[...document.images]
  .filter(i => i.complete && i.naturalWidth === 0)
  .map(i => ({ src: i.getAttribute('src'), dataSrc: i.getAttribute('data-src'), loading: i.loading }));
```

**修复**：审计统计排除 `data-src` 非空且未进入视口的懒加载占位；只把「`data-src` 也为空」或「网络 4xx/5xx」计入坏图。

**防复发**：报告里把「占位」与「真实 404」分列，避免误导修复方向。

---

## 7. 远端手改提交需 rebase，不能 force push

**触发**：本地改完文档直接 `git push` 被拒（non-fast-forward）。

**根因**：远端多出老板手改的 `1d491ea`（README 主域行）。

**修复**：

```bash
git stash push -m "local-fix"
git fetch origin main -q
git rebase origin/main
git stash pop
# 解决冲突标记后
git add <files> && git commit -m "..." && git push origin HEAD:main
```

**防复发**：动手前先 `git fetch origin main` 看 `git ls-remote origin refs/heads/main`；每次 `git status` 与 `git log --oneline -3` 对照本地和远端；push 前 `grep -nE '^<<<<<<<|^=======|^>>>>>>>'` 检查冲突标记。

---

## 8. Hugo 默认跳过未来 date

**触发**：新文章已 commit，本地产物里找不到文章页，但上一篇补的「下一篇」链接存在，断链检查报出 1 条 `/p/<slug>/`。

**根因**：Hugo 默认不发布 `date` 晚于构建时刻的内容。初稿 `date: 2026-12-27T00:40:00+08:00` 比构建时刻晚 3 分钟。

**修复**：把 `date` 调到当前时刻之前（本次改 `00:30`），重新 `hugo --gc --minify --cleanDestinationDir`。

**防复发**：写文章时 `date` 取当前时刻或更早；发布前核对 `public/p/<slug>/index.html`、`public/algolia.json`、`public/en/algolia.json`、中英 sitemap 四处命中，再跑 `python check-internal-links.py`。

---

## 附录：发布故障标准排障顺序

```bash
HOST=exia.loc.cc

# 1. 权威 DNS（Status=0 且 A/CNAME 存在）
curl -sS -H 'accept: application/dns-json' \
  "https://cloudflare-dns.com/dns-query?name=$HOST&type=A"

# 2. 首页与固定名脚本缓存头
for p in "/" "/sw.js" "/sw-register.js" "/js/main.js" "/js/pjax_main.js"; do
  printf "%-24s " "$p"
  curl -sSI "https://$HOST$p" | grep -i '^cache-control:' | tr -d '\r'
done

# 3. 线上 SW 版本与策略
curl -sS "https://$HOST/sw.js" | grep -o 'swv=\${[^}]*}' | head -1

# 4. 本地产物与站内引用
export PATH="/c/Users/Exia/tools/hugo:/c/Users/Exia/tools/dart-sass:$PATH"
hugo --gc --minify --cleanDestinationDir && python check-internal-links.py && python ../check-sri.py

# 5. 真浏览器点击：先 scrollIntoView，再看 elementFromPoint 命中链
```

**判据**：DNS 坏 → 修域名与 301；边缘/HTTP 缓存旧 → 版本探针 + no-store；命中链空 → 先修测试脚本；产物与引用都正常 → 清旧 SW 或等自动刷新，不要改业务代码。
