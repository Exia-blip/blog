/**
 * /api/* —— 兼容路由，兜底「上游路径形状」的直连请求。
 *
 * 为什么需要：Waline 管理后台 dashboard 的原生 HTML 会把
 *   window.serverURL = new URL('/api/', location.href).href
 * 注入面板。正路 /ui/* 反代里有 rewriteDashboard 把它改写成 /wl-api/，但如果用户
 * 落在野生后台路径（历史链接 / 浏览器缓存 / 从 /wl-v2/ui 之类透出来的旧页面），
 * 面板会按 /api/oauth、/api/comment 这种形状发请求——本站原本只有 /wl-api 与
 * /wl-v2，没有 /api，于是点 GitHub 登录就撞 404。
 *
 * 这里补一条 /api/* → 上游 /api/* 的同源反代（上游本身就是 /api 前缀，回源路径
 * 直接用 sub，不削前缀）。它不是常规入口，只是兜底：
 *   - 404 的直接原因（/api/oauth 无路由）在这里消失；
 *   - 配合 _lib/waline-proxy.js 的 rewriteLocation，OAuth 302 里埋着的
 *     workers.dev 回调地址会被换成本站，国内可达。
 *
 * 后台页面路径 /ui/* 走 uiPassthrough 同源放行，不套 /api 前缀。
 */

import { normalizeSub, proxyWaline } from "../_lib/waline-proxy.js";

export async function onRequest(context) {
  const sub = normalizeSub(context.params.path);

  return proxyWaline(context, {
    // 回源上游 /api/*；Location 回写时削掉上游的 /api 再加本站 /api，
    // 否则 /api/oauth 会被拼成 /api/api/oauth（双前缀 404）
    path: `/api/${sub}`,
    prefix: "/api",
    stripPrefixes: ["/api"],
    uiPassthrough: true,
    cacheControl: "no-store",
  });
}
