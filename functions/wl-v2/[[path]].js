/**
 * /wl-v2/* —— 给**站内评论客户端（Waline client v2.15.8）**用的同域反代。
 *
 * 为什么不能复用 /wl-api：
 *   自建后端是 `@waline/worker@0.1.0`（v3 内核），同一套 handler 挂了两个前缀：
 *
 *     addRoutes("/api", false);   // v3：响应包一层 { errno, data }
 *     addRoutes("",     true);    // v2 兼容：run(handler, deprecated=true) 里的
 *                                 // raw=true 让 success() 直接 context.json(data)，
 *                                 // 也就是**不包 errno，直接吐 payload**
 *
 *   主题（reimu v0.16.1）钉死的是 `@waline/client@2.15.8`，它的解包函数只判 errno、
 *   原样返回 body，然后直接读 `body.data / body.count / body.totalPages`。打 /api
 *   （v3 形状）会得到 `data = {page,totalPages,...,data:[...]}`，于是
 *   `list.push(...t.data)` 抛 `Spread syntax requires ...iterable`，
 *   评论列表永远空白，阅读量显示 "[object Object]"。
 *
 *   实测三种请求的形状差异：
 *     /api/comment?path=...   → {"errno":0,"data":{"page":1,"totalPages":0,"pageSize":10,"count":0,"data":[]}}
 *     /api/comment?type=count → {"errno":0,"data":[0]}
 *     /comment?type=count     → raw 挂载，返回的就是 [0]
 *
 *   所以这里**回源到根挂载**（路径不带 /api 前缀），形状正好是 v2 客户端要的。
 *   管理后台（/ui）仍走 /wl-api（v3 形状），两套互不影响。
 *
 * 顺带：根挂载会带 `deprecation: true` 响应头，无害，保留原样。
 */

import { normalizeSub, proxyWaline } from "../_lib/waline-proxy.js";

export async function onRequest(context) {
  const sub = normalizeSub(context.params.path);
  const isCount =
    context.request.method === "GET" &&
    new URL(context.request.url).searchParams.get("type") === "count";

  return proxyWaline(context, {
    // 关键：不带 /api 前缀 = 走 deprecated 的 raw 挂载，响应不包 errno
    path: `/${sub}`,
    prefix: "/wl-v2",
    // 上游这边没有 /api 前缀要削，Location 回写只保留 /wl-v2
    stripPrefixes: [],
    // /ui/* 后台路径同源放行，不套成 /wl-v2/ui/*（那种野生路径会吐未改写的
    // dashboard，serverURL 落回 /api/，点登录就撞 404）
    uiPassthrough: true,
    cacheControl: isCount ? "public, max-age=30" : "no-store",
  });
}
