/**
 * /wl-api/* —— Waline 同域反代（Cloudflare Pages Function）
 *
 * 为什么需要它：
 *   Waline 服务端跑在 exia-waline.meitu.workers.dev。*.workers.dev 在国内被 DNS
 *   污染（解析到 2a03:2880::/32，Meta 段），浏览器连不上，评论区对国内读者是死的。
 *   本站自己架在 blog-err.pages.dev（CF Pages，国内可解析），所以让浏览器只跟同域
 *   说话，由边缘节点出网打 workers.dev——这段回源不走国内链路，污染影响不到。
 *
 * 路由映射：
 *   浏览器   /wl-api/comment      →  worker  /api/comment
 *   浏览器   /wl-api/article      →  worker  /api/article
 *   （@waline/worker 同时挂了 /api/* 与 /*（v2 兼容）两套路由，这里显式走 /api/*）
 *
 * 客户端约束（static/waline/waline.js 实测）：
 *   - 请求路径是 `${serverURL}/comment` 这类直拼，不走 /api 前缀；
 *   - serverURL 归一化函数 `z()` 只认 `^(https?:)?//`，**相对路径会被拼成
 *     https:///wl-api**。所以 params.toml 里写 `/wl-api`，模板侧用 absURL 展开成
 *     绝对同域 URL，别指望客户端能吃相对路径。
 *   - 不做 cookie 鉴权（token 在 localStorage，走 Authorization 头），所以同域反代
 *     没有 cookie domain 的坑，但仍会把上游 Set-Cookie 的 Domain 剥掉以防万一。
 *
 * 方法覆盖：Waline 客户端部分写操作用 POST + `?method=PUT|DELETE`（绕开预检），
 * 所以 query string 必须原样透传，不能重组。
 */

const DEFAULT_UPSTREAM = "https://exia-waline.meitu.workers.dev";

/** 不该往上游带的请求头：host 会破坏 SNI/路由，cf-* 是本站边缘信息，accept-encoding
 *  统一压成 identity，避免「运行时解压了 body 但 Content-Encoding 没删」的错配。 */
const DROP_REQUEST_HEADERS = [
  "host",
  "cf-connecting-ip",
  "cf-connecting-ipv6",
  "cf-ipcountry",
  "cf-ray",
  "cf-visitor",
  "cf-worker",
  "cdn-loop",
  "x-forwarded-for",
  "x-forwarded-proto",
  "x-forwarded-host",
  "x-real-ip",
  "connection",
  "keep-alive",
  "transfer-encoding",
  "upgrade",
  "accept-encoding",
];

/** 不往浏览器带的响应头：hop-by-hop 由边缘自己管；content-length 在我们重打包 body
 *  之后可能对不上；CORS 头对同域请求无意义。 */
const DROP_RESPONSE_HEADERS = [
  "connection",
  "keep-alive",
  "transfer-encoding",
  "content-length",
  "access-control-allow-origin",
  "access-control-allow-credentials",
  "access-control-allow-methods",
  "access-control-allow-headers",
  "access-control-expose-headers",
  "access-control-max-age",
];

const jsonError = (status, errno, message) =>
  new Response(JSON.stringify({ errno, message }), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });

export async function onRequest(context) {
  const { request, env, params } = context;
  const reqUrl = new URL(request.url);

  // ---- 拼回源 URL ----------------------------------------------------------
  const seg = params.path;
  let sub = Array.isArray(seg) ? seg.join("/") : String(seg ?? "");
  // 容忍 v2 风格的 /wl-api/api/comment（上游 Location 回写就是这形状），去掉重复段
  sub = sub.replace(/^api\/?/, "").replace(/^\/+/, "");
  const upstreamBase = String(env.WALINE_UPSTREAM || DEFAULT_UPSTREAM).replace(/\/+$/, "");

  let target;
  try {
    target = new URL(`${upstreamBase}/api/${sub}`);
  } catch {
    return jsonError(500, 500, "WALINE_UPSTREAM is not a valid URL");
  }
  target.search = reqUrl.search; // ?method=PUT / ?type=count / ?path=... 原样透传

  // ---- 请求头 --------------------------------------------------------------
  const headers = new Headers(request.headers);
  for (const name of DROP_REQUEST_HEADERS) headers.delete(name);
  headers.set("accept-encoding", "identity");
  // 上游 cors() 会回显 Origin，带上真实来源比伪造更老实；同域下它等于本站 origin。
  if (!headers.has("origin")) headers.set("origin", reqUrl.origin);

  // ---- 发请求 --------------------------------------------------------------
  const method = request.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";

  let upstreamRes;
  try {
    upstreamRes = await fetch(target.toString(), {
      method,
      headers,
      body: hasBody ? await request.arrayBuffer() : undefined,
      redirect: "manual", // 自己接管 Location，避免上游把 3xx 指到被污染的域名
    });
  } catch (err) {
    return jsonError(502, 502, `waline upstream unreachable: ${err?.message || err}`);
  }

  // ---- 响应头 --------------------------------------------------------------
  const resHeaders = new Headers(upstreamRes.headers);
  for (const name of DROP_RESPONSE_HEADERS) resHeaders.delete(name);

  // 3xx：把指向上游域名的 Location 掰回同域，否则浏览器又跳进污染区
  // 上游回的路径自带 /api 前缀，拼回去之前要削掉，否则变成 /wl-api/api/xxx → 404
  const location = resHeaders.get("location");
  if (location) {
    try {
      const abs = new URL(location, target);
      if (abs.origin === new URL(upstreamBase).origin) {
        const upPath = abs.pathname.replace(/^\/api(?=\/|$)/, "");
        resHeaders.set("location", `${reqUrl.origin}/wl-api${upPath}${abs.search}`);
      }
    } catch {
      /* 保留原值 */
    }
  }

  // 上游若下发 cookie，剥掉 Domain 让它落在本站域下
  const cookies = resHeaders.getSetCookie?.() ?? [];
  if (cookies.length) {
    resHeaders.delete("set-cookie");
    for (const c of cookies) {
      resHeaders.append("set-cookie", c.replace(/;\s*domain=[^;]*/gi, ""));
    }
  }

  // 评论必须实时：除了计数查询给 30 秒边缘缓存，其余一律不缓存
  const isCount = method === "GET" && reqUrl.searchParams.get("type") === "count";
  if (!resHeaders.has("cache-control")) {
    resHeaders.set("cache-control", isCount ? "public, max-age=30" : "no-store");
  }

  return new Response(upstreamRes.body, {
    status: upstreamRes.status,
    statusText: upstreamRes.statusText,
    headers: resHeaders,
  });
}
