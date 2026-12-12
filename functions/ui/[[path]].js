/**
 * /ui/* —— Waline 管理后台的同域反代。
 *
 * 路径为什么必须是 /ui 而不是 /wl-ui：
 *   面板的 react-router 路由是**硬编码**的 `/ui`、`/ui/login`、`/ui/user`，
 *   而且 Access 组件在未登录时直接 `location.href = `${basename}/ui/login?redirect=...``。
 *   挂在别的路径下（比如 /wl-ui/）任何路由都匹配不到，React 会渲染出一个空 DOM
 *   ——页面能打开、接口也通，就是一片白。所以这里沿用上游的路径形状。
 *
 * 上游 `/ui` 不是静态目录，是 dashboard() 现场吐的一页 HTML：
 *
 *   <script>
 *     window.serverURL = null ?? new URL('/api/', location.href).href;   // ← 会落到本站域
 *   </script><script src="https://unpkg.com/@waline/admin"></script>     // ← 国内不稳
 *
 * 直接反代会得到「能打开、但请求打本站 /api/* 全 404、脚本还从 unpkg 拉」的面板，
 * 所以做两处改写（见 rewriteDashboard）。
 *
 * 面板仍需登录（token 走 Authorization），暴露在公网域名可接受。
 */

import { normalizeSub, proxyWaline } from "../_lib/waline-proxy.js";

const API_PREFIX = "/wl-api/";
const LOCAL_ADMIN = "/waline/admin/admin.js";
const UNPKG_ADMIN = /https:\/\/unpkg\.com\/@waline\/admin[^"]*/g;
const ADMIN_TAG = `<script src="${LOCAL_ADMIN}">`;

const rewriteDashboard = (html) => {
  let out = html.replace(UNPKG_ADMIN, LOCAL_ADMIN);

  // 上游那行是**赋值**（`window.serverURL = null ?? …`），插在前面的覆盖会被整行覆盖，
  // 所以把默认基址的字面量直接换掉，赋值结果就变成 "/wl-api/"。
  out = out.replace("new URL('/api/', location.href).href", JSON.stringify(API_PREFIX));

  // 再在 admin 包之前硬覆盖一次：万一上游模板换了写法，这条还能兜住
  if (out.includes(ADMIN_TAG)) {
    out = out.replace(
      ADMIN_TAG,
      `<script>window.serverURL=${JSON.stringify(API_PREFIX)};</script>${ADMIN_TAG}`,
    );
  }

  // 面板内部有 `location.href = `${basename}/ui/login?redirect=…`` 这类硬跳转，
  // basename 为空时路径就是 /ui/login，与本站路径形状一致，无需再改写。
  return out;
};

export async function onRequest(context) {
  const sub = normalizeSub(context.params.path);
  const url = new URL(context.request.url);

  // 上游 /ui 会 302 到 /ui/，本地直接兜掉省一次回源
  if (url.pathname === "/ui") {
    return new Response(null, {
      status: 308,
      headers: { location: `${url.origin}/ui/${url.search}`, "cache-control": "no-store" },
    });
  }

  return proxyWaline(context, {
    path: `/ui/${sub}`,
    prefix: "/ui",
    stripPrefixes: ["/ui", "/api"],
    cacheControl: "no-store",
    transformText: rewriteDashboard,
  });
}
