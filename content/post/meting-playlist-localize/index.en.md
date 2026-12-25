---
title: "把最后一首外部请求拆掉：152 首歌单搬进站内，外加混合内容与 CF 回 404 两个坑"
description: "字体、Live2D、封面图、搜索和 301 都收掉后，首页加载期的外部请求从 17 条降到 5 条。剩下 5 条里唯一还能动的是 Meting 歌单接口（playlist + 歌词 + 网易云封面）。这一轮把 152 首歌单抓成站内 static/music/playlist.json，132 张封面转成 130×130 WebP，152 份歌词落成 txt，页面加载期彻底不再碰 api.injahow.cn 和 p3.music.126.net。过程中踩了两个坑：网易外链 302 到 http 明文被 HTTPS 页面按混合内容拦住；Cloudflare 边缘直连网易被回 302 https://music.163.com/404。最终靠一个 /music/url 函数收口。"
date: 2026-12-23T00:00:00+08:00
cover: "/images/00247.82ea3f60.webp"
categories:
    - 拆解
tags:
    - Hugo
    - 性能
    - Meting
    - Cloudflare
    - 收尾
image: ""
keywords:
    - Meting 歌单本地化
    - 混合内容
    - Cloudflare Workers 302
    - SRI 校验
    - 外域清零
pitfalls:
    - "MetingJS 只认一个 JSON 数组，字段是 name / artist / url / pic / lrc；APlayer 加载时做的是 cover = cover || pic，所以保留 pic 字段就能直接用。theme 的 meting_api 模板不需要保留 :server/:type/:id 占位符，String.replace 对不存在的占位符是空操作，直接写 /music/playlist.json 即可；静态文件会忽略查询串，别把模板当动态接口理解。"
    - "网易外链 music.163.com/song/media/outer/url 的 302 Location 是 http://m*.music.126.net 明文地址。HTTPS 页面把这种地址放进 audio.src 会被浏览器混合内容策略直接拦截，表现是点播放后连续跳歌、console 两条 Uncaught (in promise)、currentSrc 为空。在客户端或函数里把 Location 的 http 升级成 https 后实测可 206 返回 audio/mpeg，别把原始外链直接写进歌单。"
    - "Cloudflare Workers 的出口 IP 直连网易外链会拿到 302 https://music.163.com/404，Location 不是音源，函数必须校验 Location 域名包含 music.126.net，不能拿到 3xx 就原样转发。直连失败时兜底走 Meting 的 type=url 解析再升级 https；api.injahow.cn 只留在点播放时的解析链里，页面加载期不再请求。"
    - "改过 static/live2d/js/live2d-autoload.js（本地化 apiPath、内联图标）后忘了同步 data/vendor.yml 的 integrity，check-sri 立刻报 24/25。local| 条目运行时不会输出 SRI 属性所以页面没坏，但配置层校验已经漂了；修完重跑 SRI 与内链才算闭环。"
    - "封面按 picid 去重后是 132 张而不是 152 张（同专辑共用封面）。第一遍并发下载有 2 张没拿到 302 Location，换成 curl 跟上重定向补下；写 playlist.json 前先逐条校验 pic/lrc 文件都存在，避免上线后才发现缺资源。音频本体 152 首约 1.5GB，不搬，靠 preload=none 保证加载期零音频请求，点播放才流式拉。"
---

> This site offers a bilingual interface; article text is in Chinese (original).


![把 152 首歌单搬进站内：本地歌单、封面、歌词与音频解析](/img/meting-playlist-localize.svg)

前面把字体子集、Live2D、封面图、本地搜索、旧域名 301 和 41 篇文末导航都收掉以后，首页加载期的外部请求从 17 条降到了 5 条、45.2 KiB。剩下 5 条里，两条是统计（Cloudflare Insights 与 busuanzi），剩下三条里有两条来自 Meting 歌单——`api.injahow.cn` 的 playlist/歌词，以及 `p3.music.126.net` 的当前曲目封面。这一轮把它们搬进站内，加载期外域降到 2 条。

## 1. 剩下 5 条外域，哪条还能动

| 外域 | 用途 | 加载期体积 | 能否本地化 |
|---|---|---|---|
| `static.cloudflareinsights.com` | CF Web Analytics | 10.2 KiB | 仓库管不到，CF 面板可关 |
| `busuanzi.ibruce.info` | 访问统计 | 0.3 KiB | 统计本体，保留 |
| `api.injahow.cn` | Meting 歌单接口 + 歌词 | 8 KiB | **本轮目标** |
| `p3.music.126.net` | 当前曲目封面 | 26.7 KiB | **本轮目标** |
| `music.163.com` / `m*.music.126.net` | 音频解析 + 音频流 | 点播放才发生 | 152 首音频不搬，只做解析层 |

音频本体（152 首约 1.5GB）不进仓库和静态产物，`preload: none` 已经保证加载期不下载任何 MP3；这轮只想让**加载期**不再依赖第三方歌单接口、封面 CDN。

## 2. 歌单不是"下载一个 JSON"就完了

MetingJS 的 `_parse()` 逻辑很短：把 `api` 里的占位符替换掉，`fetch` 后 `.json()`，把数组交给 `_loadPlayer()`。数组条目只认这几个字段：

```json
{
  "name": "Taoism",
  "artist": "38BEETS",
  "url": "/music/url?id=873787",
  "pic": "/music/pic/898300999893246.webp",
  "lrc": "/music/lrc/873787.txt"
}
```

两个细节：APlayer 初始化时做 `cover = cover || pic`，所以字段名继续用 `pic` 就行，不用改 APlayer；`meting_api` 里没有 `:server` / `:id` 占位符也是合法的，`replace` 对不存在的子串是空操作，直接写本地路径：

```yaml
meting:
  enable: true
  meting_api: "/music/playlist.json"
  options:
    id: 2265921590
    server: netease
    type: playlist
```

CF Pages 是静态托管，查询串会被忽略，`fetch('/music/playlist.json')` 直接命中文件。同样把 `_headers` 补上：`/music/pic/*`、`/music/lrc/*` 7 天，`/music/playlist.json` 1 小时。

## 3. 152 首：歌单 24.8KB、封面 685KiB、歌词 12KiB

- **歌单**：抓 `api.injahow.cn/meting/?server=netease&type=playlist&id=2265921590`，152 首、46,250 字节；重新序列化并改写 `url` 为 `/music/url?id=<songId>` 后 **24.8KB**。
- **封面**：按 `picid` 去重后是 **132 张**（不是 152，同专辑共用封面）。每张先解析出 `p3.music.126.net` 地址，按 `?param=130y130` 取图，Pillow 转 WebP q80；132 张合计 **685.4KiB**，平均每张 5.2KiB。第一遍并发下载有 2 张没拿到 302 Location，换 `curl -L` 补齐。
- **歌词**：152 份 `.txt`，合计 **12KiB**，最短 32 字节（纯音乐），最长 3.4KiB。
- **音频地址**：不写死网易 CDN 的签名 URL——带时间戳与 `vuutv`，会过期；统一写成 `/music/url?id=<songId>`，由站点自己解析。

## 4. 坑一：外链 302 到 http，HTTPS 页面直接拦

一开始图省事，把 `https://music.163.com/song/media/outer/url?id=<id>.mp3` 直接写进歌单。CDP 点播放后发现：

- 时间停在 `00:00`，`playing` 为 false，`audio.currentSrc` 为空
- 网络里连续出现 3 首歌的请求，console 两条 `Uncaught (in promise)`

原因在 `curl -sI` 的响应里：它 302 到的是 **`http://m10.music.126.net/...`** 明文地址，HTTPS 页面加载会被浏览器按混合内容拦截。把 Location 的 `http://` 换成 `https://` 测试，`curl -r 0-2047` 返回 `206 audio/mpeg`，说明 CDN 支持 HTTPS，缺的只是中间一层转换。

于是新增 `functions/music/url.js`，路由 `/music/url?id=<songId>`：

```js
const upstream = `https://music.163.com/song/media/outer/url?id=${id}.mp3`;
const res = await fetch(upstream, {
  method: "GET",
  redirect: "manual",
  headers: { "User-Agent": UA, Referer: "https://music.163.com/" },
});
const loc = res.headers.get("location");
if (!loc || !/music\.126\.net/i.test(loc)) { /* 走兜底 */ }
return new Response(null, {
  status: 302,
  headers: { Location: loc.replace(/^http:\/\//, "https://"), "Cache-Control": "no-store" },
});
```

## 5. 坑二：CF 边缘直连网易被回 404

函数上线后 `curl -sI https://exia.pvf.cc/music/url?id=873787` 拿到的不是音源，而是：

```text
302  https://music.163.com/404
```

同一套逻辑在本地 Node 里跑得通，区别只在出口 IP：Cloudflare Workers 的边缘节点不是国内地址，网易外链直接回 `/404`。这意味着**不能拿到 3xx 就原样转发**——必须校验 `Location` 命中 `music.126.net`，再把 `api.injahow.cn/meting/?server=netease&type=url&id=<id>` 加为兜底候选：

```js
const candidates = [
  `https://music.163.com/song/media/outer/url?id=${id}.mp3`,
  `https://api.injahow.cn/meting/?server=netease&type=url&id=${id}`,
];
for (const candidate of candidates) {
  const res = await fetch(candidate, { redirect: "manual", headers });
  const loc = res.headers.get("location");
  if (!loc || res.status < 300 || res.status >= 400) continue;
  if (!/music\.126\.net/i.test(loc)) continue;
  return new Response(null, { status: 302, headers: { Location: loc.replace(/^http:\/\//, "https://") } });
}
return new Response("unavailable", { status: 502 });
```

注意边界：`api.injahow.cn` 只留在**点播放时**的解析兜底链里，页面加载期不再请求它；直达网易失败才落到这里，两个候选都失败返回 502。

## 6. 线上验证

- **外域请求**：首页加载期 5 条 / 45.2KiB → **2 条 / 10.5KiB**（CF Insights 10.2KiB + busuanzi 0.3KiB），`api.injahow.cn`、`p3.music.126.net` 加载期归零。
- **播放器**：CDP 打开首页，歌单 152 首、封面 `/music/pic/109951170708351531.webp` 为本地路径；点播放后时间 `00:01` → `00:07` 正常推进，网络请求只有 `/music/url`（206 边播边载），console error 0。
- **接口**：`/music/url?id=873787` → `302 https://m7.music.126.net/...`；`/music/playlist.json` 200（152 首）、封面 WebP 200、歌词 txt 200。
- **构建与校验**：Hugo RC=0；514 页 / 50,994 条站内引用 / 断链 0；SRI 25/25（顺手修了上轮改 `live2d-autoload.js` 未同步的 `data/vendor.yml` 哈希，`check-sri` 从 24/25 回到 25/25）。
- **提交**：`24d86d6`（歌单/封面/歌词本地化）、`4774755`（`/music/url` 升 https）、`f69fc24`（边缘 404 兜底）。

## 7. 这几轮的外域清零账

| 阶段 | 加载期外域 | 关键动作 |
|---|---|---|
| 基线 | 17 条 | — |
| Live2D 本地化 | 5 条 / 45.2 KiB | 模型 82.9KiB + WebP 贴图 73.9KiB + 图标内联 |
| 歌单本地化（本轮） | **2 条 / 10.5 KiB** | 歌单、封面、歌词自托管，音频解析函数收口 |

剩下的两条：Cloudflare Insights（CF 面板可关）、busuanzi（统计本体）。播放时才碰网易 CDN 与解析兜底，点击 Live2D 聊天工具才发一言。

本篇的站内跳转：

- 下一篇：[把 975 行 README 压到 107 行：一份仓库文档是怎么和站点脱节的](/p/readme-drift/)
- 上一篇：[加一条友链，为什么改了两个文件：两套数据模型、双语同步和断掉的文末导航](/p/friend-link-and-navigation/)
- 上一篇回顾：[一次全站扫描揪出三个真问题：251 页、13 个 FAIL 和 4 类误报](/p/site-scan-three-fixes/) · [开关全打开不等于功能上线：10 条 403 依赖、一个空 src、一个必失败的 SW 预缓存](/p/theme-features-unlock/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)

## 8. 一句话

把**接口**搬进站内不等于把**音频**搬进站内——分清加载期和点播期，152 首歌也能做到加载期零歌单外域。两个坑（http 混合内容、CF 出口被网易回 404）都收在同一个 `/music/url` 小函数里，边界写清、Location 校验住，播放器就只认本地歌单了。
