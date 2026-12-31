/**
 * Pages 根中间件：旧域名 blog-err.pages.dev、exia.pvf.cc 与 logr.loc.cc
 * 永久 301 到当前可用域 exia.loc.cc。
 *
 * 背景：blog-err.pages.dev 不是独立项目，而是同一个 `blog` Pages 项目的
 * 默认域名（和 exia.loc.cc / logr.loc.cc 挂在同一项目下），
 * 所以它直接返回 200 同源内容。CF Pages 面板不能单独关掉默认 pages.dev 域名，
 * 也做不到按 Host 重定向（_redirects 只按路径匹配），只能在中间件里按 Host 判断。
 * logr.loc.cc 同理是同项目的旧绑定域，此前靠 head 的 canonical 兜底防重复收录，
 * 现在直接 301，让搜索引擎与旧链接一次性收敛到主域。
 *
 * exia.pvf.cc 在 freedns 上已 NXDOMAIN（Status=3，无 A/AAAA/CNAME 记录）；
 * 若将来恢复解析，也统一 301 到 exia.loc.cc，避免站点绝对链接继续指向死域。
 * 预览部署（*.blog.pages.dev）和其他绑定域一律放行。
 */
const CANONICAL_HOST = "exia.loc.cc";
const REDIRECT_HOSTS = new Set(["blog-err.pages.dev", "exia.pvf.cc", "logr.loc.cc"]);
// Service Worker 已关闭：新构建不再产出 /sw.js 与 /sw-register.js，
// 但 CF Pages 仍在给这两个旧路径返回旧版 200 文件（旧资产残留）。
// 这里直接 404，避免老访客的浏览器再按旧 URL 拉到旧脚本。
const RETIRED_SW_PATHS = new Set(["/sw.js", "/sw-register.js"]);
// Mermaid 已整体下线（全站 0 篇文章使用 `mermaid: true`）：删掉本地
// 3.40 MiB 脚本、LICENSE、两层 vendor 条目与模板分支后，CF 边缘仍可能
// 对已缓存对象软保留 200，这里按精确路径挡掉，不再对外提供旧资产。
const RETIRED_ASSET_PATHS = new Set([
  "/vendor/mermaid.min.js",
  "/mermaid/LICENSE",
  // favicon-512x512.png（357 KB，无 manifest / PWA 消费方，192 已覆盖）与
  // 从未声明的 favicon-48x48.png（6.8 KB，ICO 自带 48 层）已下线；
  // 同样按精确路径挡掉 CF 边缘对旧资产的软保留。
  "/favicon/favicon-512x512.png",
  "/favicon/favicon-48x48.png",
]);

export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (REDIRECT_HOSTS.has(url.hostname)) {
    return Response.redirect(
      `https://${CANONICAL_HOST}${url.pathname}${url.search}`,
      301,
    );
  }
  if (
    RETIRED_SW_PATHS.has(url.pathname) ||
    RETIRED_ASSET_PATHS.has(url.pathname)
  ) {
    return new Response("Not Found", {
      status: 404,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      },
    });
  }
  // /vendor/* 旧缓存对象治理：2026-12-29 之前 /vendor/* 曾配 30 天缓存，
  // _headers 改 no-store 后「新规则不覆盖已缓存对象」——边缘对 12-21 前后
  // 缓存的 10 个旧对象继续返回 HIT，并沿用旧的 max-age=2592000 响应头
  // （内容经 sha256 全量比对与仓库一致，对象约 2027-01-20 自然过期）。
  // 这里把 /vendor/* 响应的 Cache-Control 统一改写为 no-store，让浏览器
  // 不再按 30 天缓存这批文件；已带 no-store 的响应原样放行，不重复流转
  // body。旧对象全部过期后本改写与 _headers 规则重合，成为零开销直通。
  //
  // 注意：Pages 自动生成的 _routes.json 会把已存在的静态资源排除在
  // Functions 之外（中间件对 HIT 的静态文件根本不执行，首版改写因此失效）。
  // 根目录 static/_routes.json 覆盖了这一行为：include "/*" 并只排除
  // 重资产目录（/css/ /js/ /og/ /fonts/ 等指纹产物，保持直通免费额度），
  // /vendor/* 与 HTML 页面保留中间件调用。
  // 部署可观测性标记：排查 _routes.json 生效状态用。
  // HTML 页面与函数路由必经中间件，看响应里有没有这个头即可判断
  // 「当前线上跑的是哪一版中间件」。
  const res = await context.next();
  const headers0 = new Headers(res.headers);
  headers0.set("X-MW-Ver", "2027-01-01-vendor-cache");
  if (
    url.pathname.startsWith("/vendor/") &&
    !res.headers.get("Cache-Control")?.includes("no-store")
  ) {
    headers0.set("Cache-Control", "no-store");
    headers0.set("CDN-Cache-Control", "no-store");
    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers: headers0,
    });
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers: headers0,
  });
}
