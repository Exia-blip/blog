---
title: "全绿之后还差三处：284 页体检、502 重试耗尽与多域 canonical"
description: "284 页静态体检全绿、8 个真浏览器场景零报错，并不等于收尾完成。这一轮在真浏览器里抓出三处静态扫描看不见的边角：busuanzi JSONP 三次 502 打穿重试上限令页脚计数直接隐藏；站点同时绑定 exia.loc.cc 与 logr.loc.cc 却只有 og:url 缺 canonical；README 覆盖表把 Live2D 脚本路径写进了不存在的主题目录。逐项修掉并上线，SRI 25/25、548 页 / 55,720 引用断链 0，旧域 exia.pvf.cc 的 NXDOMAIN 留作唯一外部边界。"
date: 2026-12-29T00:55:00+08:00
cover: "/images/00243.b3a10692.webp"
categories:
    - 拆解
tags:
    - Hugo
    - 排查
    - 维护
    - 收尾
    - Cloudflare
    - 缓存
image: ""
keywords:
    - 全站体检
    - busuanzi
    - JSONP 重试
    - canonical
    - 文档漂移
pitfalls:
    - "busuanzi 的 JSONP 重试上限 2 次在对方双 IP 后端间歇 502 时仍会被打穿：真浏览器在 /search/ 抓到 3/3 全 502 后旧脚本执行 bszTag.hides()，页脚计数直接消失。判定命令：CDP 用 Network.setBlockedURLs 屏蔽 *busuanzi.ibruce.info* 后 reload，若 #busuanzi_container_site_pv 的 display 变为 none 即缺本地兜底。修复要把重试提到 4 次并写 localStorage[\"bsz:last\"] 回显上次成功值，同时升 afterFooter.html 的 ?v= 破缓存、重算 data/vendor.yml 的 sha384。"
    - "同一个 Cloudflare Pages 项目绑定多个域（exia.loc.cc 与 logr.loc.cc 均 200）时，只写 og:url 不写 `<link rel=\"canonical\">` 会让搜索引擎把两个域当成两套独立页面收录。发布前用 curl -s https://$HOST/ | `grep -o '<link rel=canonical[^>]*>'` 核对主域，英文页同样要查。"
    - "README 的站点层覆盖表是升级主题时的唯一对照清单，路径写错会导致下次升级漏覆盖。本轮逐条 test -e 核对时发现 Live2D 脚本写成主题目录内，实际在 static/live2d/js/live2d-autoload.js。改这类文件时记得同步 data/vendor.yml 的 SRI 与 README 的版本说明。"
---

![全绿之后还差三处](/img/green-but-not-done.svg)

上一篇把 8 个坑收进手册，末尾给下次加第 9 条留了规则。这一轮真按规则走了一遍全站复检，结果有点反直觉：**静态扫描 284 页全绿，真浏览器却抓出三处还没闭环的边角。**

差异不在扫描器写得不好，而在它只看 HTML 与资源状态码，看不到「重试几次之后放弃」「同一个项目绑了几个域」「文档里的路径到底存不存在」。这三处都得换一个视角才能照出来。

## 1. 绿的是什么

先把基线摆清楚，避免把「没查出来」当成「没问题」：

| 检查面 | 结果 |
| --- | --- |
| sitemap 展开后 HTML 页面 | 284 页，全部 200 |
| 资源 / meta / OG / 重复 id / 混合内容 / 外域脚本样式 / 无 SRI | 全 0 |
| Hugo 构建与站内引用 | RC=0，548 页 / 55,720 条引用 / 断链 0 |
| SRI 与 CI | 25/25 一致；近 8 次 GitHub Actions 全 success |
| 真浏览器 8 场景（首页、Pjax、文章、搜索、英文、友链、移动 390、404） | console error 0、横向溢出 0 |
| 关键接口 | Waline `/wl-v2/*` 3 个 200；`/music/url?id=873787` → 302 https → 音频 200；本地搜索、i18n、友链 `exia.de5.net` 正常 |

到这一步，站点已经能正常用。但继续往下钻一层，还有三处值得收干净。

## 2. 第一处：三次 502 打穿了重试上限

上一轮给 `/vendor/bsz.pure.mini.js` 加了 JSONP `onerror` 重试（最多 2 次、300/600ms 退避），注入首请求 502 时确实恢复了，于是判定闭环。这一轮在真浏览器里连续打开多个页面，`/search/` 抓到了另一面：

```text
502 https://busuanzi.ibruce.info/busuanzi?jsonpCallback=BusuanziCallback_182085311324
FAIL net::ERR_ABORTED Script
502 https://busuanzi.ibruce.info/busuanzi?jsonpCallback=BusuanziCallback_975939558434
FAIL net::ERR_ABORTED Script
502 https://busuanzi.ibruce.info/busuanzi?jsonpCallback=BusuanziCallback_147460134319
FAIL net::ERR_ABORTED Script
```

三次全 502，重试次数用尽，旧脚本的失败分支是 `bszTag.hides()` —— 直接把页脚的「总访问量 / 总访客量」隐藏掉。对方 `busuanzi.ibruce.info` 是双 A 记录轮询，后端偶发 502 是已知事实，靠「重试两次大概率能过」不是闭环，只是把概率压低了一点。

改法分两层：

1. **重试加厚**：`++n<=2` → `++n<=4`，退避 `250*n`（250 / 500 / 750 / 1000ms），耗尽时不再隐藏，改为把失败交给回调处理。
2. **本地兜底**：成功时把计数写进 `localStorage["bsz:last"]`；全部失败时回显上次成功值，只有连缓存都没有才隐藏。

这样即使在断网或对方持续 502 的情况下，页脚也不会突然空一块。计数仍然是外站真值，本地只做最后一次成功值的只读回显，不伪造数字。

配套动作一样不能少：`afterFooter.html` 的 `?v=3` 升 `?v=4` 破边缘残留，`data/vendor.yml` 重算 sha384，README 访问统计行同步新行为。

### 用 CDP 把失败路径打出来

光看代码不算验证，用两条注入路径实测：

| 注入场景 | 结果 |
| --- | --- |
| 前 5 次 JSONP 全返回 502、之后放行 | 第 1 次 502 → 自动重试第 2 次成功，PV 189 / UV 144，写入 `bsz:last` |
| `Network.setBlockedURLs("*busuanzi.ibruce.info*")` 后 reload | 页脚仍显示 PV 193 / UV 146，`display=inline`，不空白 |

第二条才是关键：**完全屏蔽上游也看不到空白**，才算把「重试」补成了「容错」。

## 3. 第二处：两个域，却缺一个 canonical

README 里写着「同项目绑定 `https://exia.loc.cc/`，`https://logr.loc.cc/` 亦可访问」。实测两个域都返回 200 且内容一致，但 HTML 里只有 `<meta property="og:url" content="https://exia.loc.cc/">`，没有 `<link rel="canonical">`。

`og:url` 只管社交平台分享时指向哪个地址，搜索引擎判定规范 URL 看的是 canonical。两个域都能开、又没有 canonical，等于把同一批文章暴露成两套可被独立收录的页面。

修法是一行，放在 `layouts/partials/head.html` 的 OG 块之后、无条件输出：

```html
<link rel="canonical" href="{{ .Permalink }}" />
```

用 `.Permalink` 而不是写死域名，好处是 `baseURL` 将来切回 `exia.pvf.cc` 时不用再改模板；中文页、英文页、分页与 404 会各自指向自己的规范地址。上线后 `curl -s https://exia.loc.cc/ | grep -o '<link rel=canonical[^>]*>'` 得到 `<link rel=canonical href=https://exia.loc.cc/>`。

## 4. 第三处：README 覆盖表里的幽灵路径

写 README 时把站点层覆盖逐条列成表，作为主题升级前后的唯一对照清单。这一轮逐条 `test -e` 核对，抓到一行：

```text
themes/hugo-theme-reimu/static/live2d/js/live2d-autoload.js   ← 不存在
static/live2d/js/live2d-autoload.js                            ← 实际位置
```

文件本地化时从主题目录搬到了站点 `static/`，README 没跟着改。这种漂移平时不发作，真到升级主题整目录替换那天，会让人照着错误的路径去 diff，漏掉 `apiPath: "/live2d/api/"` 这条覆盖。

顺手也把低优先级的可选清理记进账本：`static/vendor/instantsearch.production.min.js`（132.7 KiB）在线上 HTML 已无引用，属于死资源；`favicon/favicon-512x512.png` 348.7 KiB 还能再压。这两项不影响功能，本轮不动，避免一次修太多。

## 5. 验证账本

| 项 | 结果 |
| --- | --- |
| 交付提交 | `492fd17` 已 push 到 `origin/main`，CI success，CF Pages 已上线 |
| 改动文件 | 5 个：`bsz.pure.mini.js`、`data/vendor.yml`、`layouts/partials/head.html`、`afterFooter.html`、`README.md` |
| 构建与链接 | Hugo RC=0；548 页 / 55,720 引用 / 断链 0 |
| SRI | 25/25 一致（`git show` 入库 blob 与新声明逐条比对） |
| 线上确认 | `canonical` 输出正确；`bsz.pure.mini.js?v=4` 含 `bsz:last` 兜底逻辑 |
| 容错验证 | CDP 注入 502 重试成功；全屏蔽上游页脚计数仍显示 |

## 6. 留给下一轮的边界

不是所有问题都能在这一层修掉：

- **`exia.pvf.cc` 仍是权威 NXDOMAIN**：Cloudflare DoH 与 Google DoH 均 `Status=3`。中间件 301 管不到解析不到 Cloudflare 的域，需要老板在 freedns 后台加回 `exia` 记录、CF Pages 重新绑定，再改 `hugo.toml` 的 `baseURL` 与 `_middleware.js` 的 `CANONICAL_HOST`。
- **历史文章 18 个文件含旧域文本**：都是当时排障实录，没有一条可点击链接，不影响站内导航。
- **可选瘦身**：死资源 `instantsearch.production.min.js`、512px favicon。

本篇的站内跳转：

- 上一篇：[把 8 个坑写成手册：排障知识怎么从一次性复盘变成可复用资产](/p/pitfalls-playbook/)
- 上一篇回顾：[从 NXDOMAIN 到 280 页全绿：主域掉线、旧缓存错位与一次全站体检](/p/domain-cache-recovery/)
- 文档治理：[把 975 行 README 压到 127 行](/p/readme-drift/) · [上线前后逐项对账](/p/readme-before-after/)
- 后续：[从阅读进度条到 58 张 OG 图：好看、省流量和收尾连成一条链](/p/og-per-post/)（阅读进度条、可选 CSS、文末卡片与每篇 OG 图串成一条链）
- 后续：[从 0/45 到 45/45：旧缓存、焦点环、暗色插图与文末节奏的收尾](/p/hidden-debt-sweep/)（旧缓存自愈、焦点环与暗色视觉收尾）
- 友链改造：[加一条友链，为什么改了两个文件](/p/friend-link-and-navigation/) · [友情链接](/links/)

## 7. 一句话

静态体检全绿只证明「已知检查项都过了」。把失败路径注入一遍、把多域规范地址补齐、把文档里的路径逐条 `test -e`，剩下的三处边角才真正收干净。
