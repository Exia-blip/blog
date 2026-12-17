/**
 * /wl-api/* —— Waline 数据接口的同域反代。
 *
 * 浏览器  /wl-api/comment      →  worker  /api/comment
 * 浏览器  /wl-api/article      →  worker  /api/article
 *
 * 内核在 ../_lib/waline-proxy.js（含污染背景、头处理、Location/cookie 回写规则）。
 *
 * 客户端约束（static/waline/waline.js 实测）：
 *   - 请求路径是 `${serverURL}/comment` 这类直拼；
 *   - serverURL 归一化函数 `z()` 只认 `^(https?:)?//`，相对路径会被拼成
 *     https:///wl-api。所以 params.toml 写 `/wl-api`，模板侧用 absURL 展开成绝对
 *     同域 URL。
 *   - 不做 cookie 鉴权（token 在 localStorage，走 Authorization 头）。
 *
 * 方法覆盖：客户端部分写操作用 POST + `?method=PUT|DELETE` 绕预检，所以 query
 * string 必须原样透传，不能重组。
 */

import { normalizeSub, proxyWaline } from "../_lib/waline-proxy.js";

export async function onRequest(context) {
  const sub = normalizeSub(context.params.path);
  const isCount =
    context.request.method === "GET" &&
    new URL(context.request.url).searchParams.get("type") === "count";

  return proxyWaline(context, {
    path: `/api/${sub}`,
    prefix: "/wl-api",
    // /ui/* 后台路径同源放行，与 /wl-v2、/api 两条路由保持一致：
    // 否则上游吐出的 /ui/login 会被拼成 /wl-api/ui/login 野生路径，
    // 落到未改写的 dashboard（serverURL 回到 /api/），点登录撞 404。
    uiPassthrough: true,
    // 评论必须实时：计数查询给 30 秒边缘缓存，其余不缓存
    cacheControl: isCount ? "public, max-age=30" : "no-store",
  });
}
