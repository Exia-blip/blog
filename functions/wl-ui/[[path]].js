/**
 * /wl-ui/* —— Waline 管理后台的同域反代。
 *
 * 上游 Worker 的 `/ui` 不是一个静态目录，而是 dashboard() 现场吐的一页 HTML：
 *
 *   <script>
 *     window.serverURL = null ?? new URL('/api/', location.href).href;   // ← 落在本站域上
 *   </script>
 *   <script src="https://unpkg.com/@waline/admin"></script>              // ← 国内不稳
 *
 * 直接反代能打开页面，但面板会向本站 /api/* 发请求（本站没有这路由，全 404），
 * 脚本还从 unpkg 拉。所以这里必须做两处改写：
 *
 *   1. 基址改成 /wl-api/。上游那行是**赋值**（`window.serverURL = null ?? new URL(...)`），
 *      插在前面会被覆盖，所以两处一起动：把 `new URL('/api/', location.href).href`
 *      这个字面量直接换成 "/wl-api/"，再把 admin 包脚本前插一条覆盖，双保险。
 *      结尾斜杠不能少——admin.js 是 `serverURL + "comment"` 字符串拼接，url 不带前导斜杠。
 *   2. 把 unpkg 的 admin 包地址换成本地 /waline/admin/admin.js（static/ 直出）。
 *
 * 面板本身仍然要登录（token 走 Authorization），暴露在公网域名可接受。
 */

import { normalizeSub, proxyWaline } from "../_lib/waline-proxy.js";

const API_PREFIX = "/wl-api/";
const LOCAL_ADMIN = "/waline/admin/admin.js";
const UNPKG_ADMIN = /https:\/\/unpkg\.com\/@waline\/admin[^"]*/g;
const ADMIN_TAG = `<script src="${LOCAL_ADMIN}">`;

const rewriteDashboard = (html) => {
  let out = html.replace(UNPKG_ADMIN, LOCAL_ADMIN);

  // 上游模板里的默认基址，换成同域反代前缀（赋值结果直接变成 "/wl-api/"）
  out = out.replace("new URL('/api/', location.href).href", JSON.stringify(API_PREFIX));

  // 再在 admin 包之前硬覆盖一次：万一上游模板换了写法，这条还能兜住
  if (out.includes(ADMIN_TAG)) {
    out = out.replace(
      ADMIN_TAG,
      `<script>window.serverURL=${JSON.stringify(API_PREFIX)};</script>${ADMIN_TAG}`,
    );
  }

  return out;
};

export async function onRequest(context) {
  const sub = normalizeSub(context.params.path);
  const url = new URL(context.request.url);

  // 上游 /ui 会 302 到 /ui/，那串路径经改写会变成 /wl-ui/ui/，不如本地直接兜住。
  // 只拦「无尾斜杠」的 /wl-ui，否则 /wl-ui/ 也会被自己 308 成死循环。
  if (url.pathname === "/wl-ui") {
    return new Response(null, {
      status: 308,
      headers: { location: `${url.origin}/wl-ui/${url.search}`, "cache-control": "no-store" },
    });
  }

  return proxyWaline(context, {
    path: `/ui/${sub}`,
    prefix: "/wl-ui",
    stripPrefixes: ["/ui", "/api"],
    cacheControl: "no-store",
    transformText: rewriteDashboard,
  });
}
