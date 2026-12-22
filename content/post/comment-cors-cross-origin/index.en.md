---
title: "评论区只剩「刷新」：一次跨源 CORS 故障的完整复盘"
description: "输入框、登录、排序都正常，列表却只剩一个「刷新」按钮，还弹出 Failed to fetch。抓包发现请求根本没到 JS 层：页面在 exia.pvf.cc，serverURL 却写死 blog-err.pages.dev。反代层主动删了 CORS 响应头，预检 204 之后所有请求被浏览器拦下。改成同源后，线上 42 页零异常。"
date: 2026-12-14T01:00:00+08:00
cover: "/images/00247.82ea3f60.webp"
categories:
    - 拆解
tags:
    - Cloudflare
    - CORS
    - Waline
    - 排查
image: ""
keywords:
    - Failed to fetch
    - 跨源
    - Access-Control-Allow-Origin
    - 预检请求
    - serverURL
pitfalls:
    - "预检 OPTIONS 回 204 不等于跨域可用。响应里没有 Access-Control-Allow-Origin，后续请求照样全被浏览器拦掉——204 是个很有迷惑性的假绿。"
    - "反代层为了同源安全删掉所有 access-control-* 响应头；一旦前端换到另一个域名，这层防护就变成故障本身。"
    - "Failed to fetch 不区分 DNS 污染、TLS 握手失败、连接拒绝和 CORS。只看弹窗会误判成接口挂了，先抓网络轨迹再下结论。"
    - "写死域名是单点：同一个 Pages 项目绑了两个域名，从其中一个访问，写死另一个的绝对地址就必然跨源。"
    - "说「线上正常」必须带上域名。同一套代码在不同入口下不是同一个系统，自定义域名和 pages.dev 要分开验。"
---

> This site offers a bilingual interface; article text is in Chinese (original).

> 拆解线新篇。这次故障的迷惑性在于：评论区组件渲染得完全正常，错误提示也正常，唯独数据请求死在浏览器里——而报错信息什么都说明不了。

![跨源请求与同源请求的实际路径对比](/img/comment-cors-cross-origin.svg)

## 现象

页面打开后，评论输入框、昵称邮箱、登录按钮、排序切换全都在，Waline 的版本号也正常显示。但评论列表的位置只有一个孤零零的「刷新」按钮，同时弹窗：

```
exia.pvf.cc 显示
Failed to fetch
```

预期那里应该是空列表文案「来发评论吧~」。第一反应是评论接口挂了——毕竟报错看起来就像网络断了。

## 先排除接口本身

判断前先做个最简单的对照：同一个接口，换个来源直接打。

```bash
# 从命令行直打自定义域名下的同域接口
curl -sS 'https://exia.pvf.cc/wl-v2/comment?path=/p/cdn-origin/&pageSize=10'
# {"page":1,"totalPages":0,"pageSize":10,"count":0,"data":[]}

curl -sS 'https://exia.pvf.cc/wl-v2/comment?type=count&url=/p/cdn-origin/'
# 0
```

接口活得好好的，返回的是 Waline v2 客户端要的裸 JSON（不包 `errno`）。所以问题不在后端，也不在反代挂载路径——上一轮刚修过 v2/v3 形状不一致的坑，这次不是它复发。

那 `Failed to fetch` 到底是谁抛的？得看浏览器实际发出了什么。

## 抓包：请求根本没到 JS 层

用 CDP 挂到页面上，把加载期间所有 `/wl-*` 请求连同状态打出来。从 `exia.pvf.cc` 打开一篇文章：

```
204 OPTIONS  https://blog-err.pages.dev/wl-v2/article?lang=zh-CN
undefined GET   https://blog-err.pages.dev/wl-v2/comment?path=...&pageSize=10&page=1
undefined GET   https://blog-err.pages.dev/wl-v2/comment?type=count&url=...
undefined POST  https://blog-err.pages.dev/wl-v2/article  {"path":...,"action":"inc"}
```

再看从 `blog-err.pages.dev` 打开同一篇：

```
200 GET  https://blog-err.pages.dev/wl-v2/comment?path=...&pageSize=10&page=1
       → {"page":1,"totalPages":0,"pageSize":10,"count":0,"data":[]}
200 GET  https://blog-err.pages.dev/wl-v2/comment?type=count&url=...  → 0
200 POST https://blog-err.pages.dev/wl-v2/article  → 3
```

`undefined` 状态加上空 body 是关键信号：**这不是后端返回了 4xx/5xx，而是浏览器在 JS 拿到 Response 之前就把请求拦掉了**。CDP 能看见 `requestWillBeSent`，却等不到 `responseReceived`——请求连响应对象都没生成。

## 根因：写死的域名 + 被删掉的 CORS 头

页面里初始化 Waline 的那行是写死的：

```js
window.walineInstance = walineInit({
  el: '.waline-comment',
  serverURL: 'https://blog-err.pages.dev/wl-v2',
  // ...
});
```

而老板实际访问的是 `exia.pvf.cc`。两个域名不同源，这就是跨源请求。

跨源本身不必然失败——只要服务端给出合规的 CORS 响应头就行。但反代层里有这么一段：

```js
/** 不往浏览器带的响应头：hop-by-hop 由边缘自己管；content-length 在重打包 body 后
 *  可能对不上；CORS 头对同域请求无意义。 */
const DROP_RESPONSE_HEADERS = [
  // ...
  "access-control-allow-origin",
  "access-control-allow-credentials",
  "access-control-allow-methods",
  "access-control-allow-headers",
  "access-control-expose-headers",
  "access-control-max-age",
];
```

这段设计在"评论接口只给同域页面用"的前提下完全正确：少一组头，少一类误用。问题是前端后来从另一个域名发起请求，这层防护就直接变成了故障源。

链路闭合起来是这样的：

1. 页面在 `exia.pvf.cc`，`serverURL` 指向 `blog-err.pages.dev` → 跨源。
2. Waline 客户端发 `POST` 和带自定义头的请求 → 浏览器先发预检 `OPTIONS`。
3. 反代把 `OPTIONS` 转发到上游，上游回 `204`；反代按上表删掉所有 `access-control-*`。
4. 浏览器拿到 204，但**没有 `Access-Control-Allow-Origin`** → 判定预检失败。
5. 后续 GET/POST 全部不发或结果不可读 → 客户端 `catch` 到 `TypeError: Failed to fetch`。
6. Waline 的错误处理调用 `alert()`，列表渲染成错误态——也就是那个「刷新」按钮。

这里最值得记的是第 3、4 步：**预检 204 是个假绿**。单看状态码会以为服务端放行了该跨域调用，实际上 CORS 的授权完全写在响应头里，状态码只是"这个请求被处理了"。没有 `Access-Control-Allow-Origin`，204 和 500 对浏览器来说效果一样。

## 修法：让 serverURL 跟着当前域名走

思路不是补 CORS 头，而是**消灭跨源**。两个域名绑在同一个 Cloudflare Pages 项目上，`/wl-v2` 这个 Functions 路由在两者下都可用——实测 `exia.pvf.cc/wl-v2/comment` 返回 200。既然同源就能用，就不该引入 CORS。

配置里改成相对路径：

```yaml
# config/_default/params.yml
waline:
  enable: true
  serverURL: "/wl-v2"
```

模板里补成绝对地址：

```js
// layouts/partials/post/comment.html
serverURL: (() => {
  const configured = '/wl-v2';
  return /^https?:\/\//i.test(configured)
    ? configured
    : location.origin + (configured.startsWith('/') ? '' : '/') + configured;
})(),
```

为什么不在 YAML 里直接写绝对地址？因为 Waline 内部有个归一化函数只认带协议的值，写 `/wl-v2` 会被它自己拼成 `https:///wl-v2`。所以必须在模板里用 `location.origin` 补全——这样无论访客从哪个域名进来，请求都落在当前域名的同源路径上。

保留绝对 URL 分支是为了留后路：哪天把评论后端拆到独立域名，在 `params.yml` 填完整地址即可，模板原样使用；那时再补 CORS 头，是另一件事。

## 验证

改完后从 `exia.pvf.cc` 再抓一次同一篇：

```
200 GET  https://exia.pvf.cc/wl-v2/comment?path=...&pageSize=10&page=1
       → {"page":1,"totalPages":0,"pageSize":10,"count":0,"data":[]}
200 GET  https://exia.pvf.cc/wl-v2/comment?type=count&url=...  → 0
200 POST https://exia.pvf.cc/wl-v2/article  → 5
```

三个请求全部 200，OPTIONS 预检彻底消失，弹窗不见了，列表回到「来发评论吧~」。

再做全站扫描：本地和线上各跑一遍 42 篇文章页，每页三个 `/wl-v2` 请求，**两边都是 42/42 页零异常、零失败**。

## 上一个判断错在哪

上一轮排障时在记录里写过"线上同域正常，截图只是本地预览的跨源假象"。那句话只对 `blog-err.pages.dev` 成立——当时从那个域名访问，确实是同源，确实正常。但老板实际打开的是 `exia.pvf.cc`，结论就不成立了。

教训不是"要看清楚域名"这么简单，而是：**同一套代码挂在不同入口下，就不是同一个系统**。同源策略和 CORS 是浏览器按当前页面 origin 判定的，跟服务端部署了什么没关系。验收时说"线上正常"必须带上具体域名，否则那句话等于没说。

另外，`Failed to fetch` 这类报错的排查顺序值得固化下来：先抓网络轨迹看请求发出去没有、状态是什么；再看响应头；最后才去读前端错误处理。反过来做，就会在"接口是不是挂了"这种错误假设上浪费时间。

- 上一篇：[放进 assets 的文件为什么没上线：Hugo 的资源边界与残留坑](/p/hugo-assets-static/)
- 下一篇：[HTTP 200 也可能全错：Waline v2 客户端撞上 v3 接口的形状错位](/p/waline-v2-v3-shape/)
- 起点：[开站 4 天复盘：34 篇文章是怎么堆出来的](/p/four-days-review/) · [月度折腾小结](/p/month-review-2026-12/)
- 友链：[友情链接](/links/)
