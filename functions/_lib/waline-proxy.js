/**
 * Waline 同域反代内核 —— 被 functions/wl-api 与 functions/wl-ui 共用。
 *
 * 目录名以 `_` 开头，Cloudflare Pages 不会把它当路由挂出去，只供 import。
 *
 * 背景：上游 exia-waline.meitu.workers.dev 在境内被 DNS 污染（1.1.1.1 直查回
 * 2a03:2880::/32，Meta 段），浏览器握手即失败。所以让浏览器只跟本站说话，由 CF
 * 边缘出网回源——出网不走国内链路，污染影响不到。
 */

export const DEFAULT_UPSTREAM = "https://exia-waline.meitu.workers.dev";

/** 不该往上游带的请求头：host 会破坏 SNI/路由，cf-* 是本站边缘信息，
 *  accept-encoding 统一压成 identity，避免「运行时解压了 body 但头没删」的错配。 */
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

/** 不往浏览器带的响应头：hop-by-hop 由边缘自己管；content-length 在重打包 body 后
 *  可能对不上；CORS 头对同域请求无意义。 */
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

export function upstreamBase(env) {
  return String(env?.WALINE_UPSTREAM || DEFAULT_UPSTREAM).replace(/\/+$/, "");
}

/** Pages 的 params.path 可能是数组；顺带容忍 v2 风格的重复 /api 段 */
export function normalizeSub(raw) {
  const joined = Array.isArray(raw) ? raw.join("/") : String(raw ?? "");
  return joined.replace(/^api\/?/, "").replace(/^\/+/, "");
}

const jsonError = (status, errno, message) =>
  new Response(JSON.stringify({ errno, message }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });

/**
 * @param {object} ctx                Pages Function 的 context
 * @param {object} opts
 * @param {string} opts.path          回源路径，如 "/api/comment"、"/ui/"
 * @param {string} [opts.prefix]      本站前缀，用于回写 Location，如 "/wl-api"
 * @param {string[]} [opts.stripPrefixes] 回写 Location 时要削掉的上游前缀，默认 ["/api"]
 * @param {string} [opts.cacheControl] 兜底缓存策略
 * @param {(text:string, res:Response)=>(string|Promise<string>)} [opts.transformText]
 *        文本响应改写钩子（admin 面板要换 serverURL 与脚本地址）
 */
export async function proxyWaline(ctx, opts) {
  const { request, env } = ctx;
  const reqUrl = new URL(request.url);
  const base = upstreamBase(env);
  const prefix = opts.prefix ?? "";

  let target;
  try {
    target = new URL(`${base}${opts.path}`);
  } catch {
    return jsonError(500, 500, "WALINE_UPSTREAM is not a valid URL");
  }
  target.search = reqUrl.search; // ?method=PUT / ?type=count / ?path=... 原样透传

  const headers = new Headers(request.headers);
  for (const name of DROP_REQUEST_HEADERS) headers.delete(name);
  headers.set("accept-encoding", "identity");
  if (!headers.has("origin")) headers.set("origin", reqUrl.origin);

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

  const resHeaders = new Headers(upstreamRes.headers);
  for (const name of DROP_RESPONSE_HEADERS) resHeaders.delete(name);

  // 3xx：同源 Location 掰回本站前缀。上游路径自带 /api（或 /ui）前缀，拼回前要削掉，
  // 否则 /wl-api/api/xxx 再进来会被拼成 /api/api/xxx 404。
  const location = resHeaders.get("location");
  if (location && prefix) {
    try {
      const abs = new URL(location, target);
      if (abs.origin === new URL(base).origin) {
        let upPath = abs.pathname;
        for (const p of opts.stripPrefixes ?? ["/api"]) {
          upPath = upPath.replace(new RegExp(`^${p}(?=/|$)`), "");
        }
        // 削完只剩空串但原路径是目录（结尾带 /）时，把斜杠还回去，
        // 否则 /ui/ 会被写成 /ui，少一级目录
        if (upPath === "" && abs.pathname.endsWith("/")) upPath = "/";
        resHeaders.set("location", `${reqUrl.origin}${prefix}${upPath}${abs.search}`);
      }
    } catch {
      /* 保留原值 */
    }
  }

  // 上游若下发 cookie，剥掉 Domain 让它落在本站域下
  const cookies = resHeaders.getSetCookie?.() ?? [];
  if (cookies.length) {
    resHeaders.delete("set-cookie");
    for (const c of cookies) resHeaders.append("set-cookie", c.replace(/;\s*domain=[^;]*/gi, ""));
  }

  if (!resHeaders.has("cache-control")) resHeaders.set("cache-control", opts.cacheControl ?? "no-store");

  // 文本响应改写（只处理 HTML，避免动二进制）
  const ctype = resHeaders.get("content-type") ?? "";
  if (opts.transformText && ctype.includes("text/html")) {
    const rewritten = await opts.transformText(await upstreamRes.text(), upstreamRes);
    return new Response(rewritten, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: resHeaders,
    });
  }

  return new Response(upstreamRes.body, {
    status: upstreamRes.status,
    statusText: upstreamRes.statusText,
    headers: resHeaders,
  });
}
