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
 * 把上游 3xx 的 Location 掰回本站。除了常规的「上游路径 → 本站前缀」映射，
 * 还要处理 OAuth 这个特例：上游 /api/oauth 返回的 Location 会把**回调地址埋在
 * redirect 查询参数里**，形如
 *   https://oauth.lithub.cc/github?redirect=https%3A%2F%2F<上游>%2Fapi%2Foauth%3F...
 * URL 构造器只解析最外层 host，碰不到埋在参数里的回调域名。若不放宽，GitHub 授权
 * 完成后浏览器会直连被污染的 workers.dev 回调，国内必然失败。
 *
 * 做法（纯字符串，按编码层数从深到浅，避免互相误伤）：
 *   1. 上游 origin 的 raw / 单层编码 / 双层编码 → 本站 origin；
 *   2. 野生后台路径 /wl-v2/ui、/wl-api/ui、/api/ui（raw + 编码）→ 正路 /ui；
 *   3. 再按常规规则解析、strip、加本站前缀。
 *
 * @param {string} location 上游 Location 原值
 * @param {object} o
 * @param {URL}    o.target 回源 URL（相对 Location 的解析基准）
 * @param {string} o.siteOrigin 本站 origin
 * @param {string} o.upstreamOrigin 上游 origin
 * @param {string} o.prefix 本站路由前缀（/wl-api、/wl-v2、/api…）
 * @param {string[]} [o.stripPrefixes] 回写前要削掉的上游前缀
 * @param {boolean} [o.uiPassthrough] 后台页面路径 /ui/* 直接同源放行、不套 API 前缀
 */
export function rewriteLocation(location, o) {
  if (!location) return location;
  const {
    target, siteOrigin, upstreamOrigin, prefix,
    stripPrefixes = ["/api"], uiPassthrough = false,
  } = o;

  // 1) origin 替换：双层编码 → 单层编码 → raw
  let out = location;
  for (const [from, to] of [
    [encodeURIComponent(encodeURIComponent(upstreamOrigin)), encodeURIComponent(encodeURIComponent(siteOrigin))],
    [encodeURIComponent(upstreamOrigin), encodeURIComponent(siteOrigin)],
    [upstreamOrigin, siteOrigin],
  ]) {
    out = out.split(from).join(to);
  }

  // 2) 野生后台路径归一：任何 <前缀>/ui 都掰回正路 /ui
  for (const bad of ["/wl-v2/ui", "/wl-api/ui", "/api/ui"]) {
    for (const [from, to] of [
      [encodeURIComponent(encodeURIComponent(bad)), encodeURIComponent(encodeURIComponent("/ui"))],
      [encodeURIComponent(bad), encodeURIComponent("/ui")],
      [bad, "/ui"],
    ]) {
      out = out.split(from).join(to);
    }
  }

  // 3) 常规解析 + 前缀映射
  let abs;
  try { abs = new URL(out, target); } catch { return out; }

  // 真正的跨站跳转（如 oauth.lithub.cc 本身）保持原样，上面只换了埋进去的回调地址
  if (abs.origin !== siteOrigin && abs.origin !== upstreamOrigin) return out;

  const path = abs.pathname;
  // 后台页面路径：直接同源放行，不套 /api /wl-v2 等前缀
  if (uiPassthrough && /^\/ui(?=\/|$)/.test(path)) {
    return `${siteOrigin}${path}${abs.search}${abs.hash}`;
  }

  let upPath = path;
  for (const p of stripPrefixes) {
    upPath = upPath.replace(new RegExp(`^${p}(?=/|$)`), "");
  }
  // 削完只剩空串但原路径是目录（结尾带 /）时，把斜杠还回去
  if (upPath === "" && path.endsWith("/")) upPath = "/";
  return `${siteOrigin}${prefix}${upPath}${abs.search}${abs.hash}`;
}

/**
 * @param {object} ctx                Pages Function 的 context
 * @param {object} opts
 * @param {string} opts.path          回源路径，如 "/api/comment"、"/ui/"
 * @param {string} [opts.prefix]      本站前缀，用于回写 Location，如 "/wl-api"
 * @param {string[]} [opts.stripPrefixes] 回写 Location 时要削掉的上游前缀，默认 ["/api"]
 * @param {string} [opts.cacheControl] 兜底缓存策略
 * @param {(text:string, res:Response)=>(string|Promise<string>)} [opts.transformText]
 *        文本响应改写钩子（admin 面板要换 serverURL 与脚本地址）
 * @param {boolean} [opts.uiPassthrough] Location 里的 /ui/* 后台路径同源放行、不套 API 前缀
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

  // 3xx：Location 掰回本站。常规路径映射 + OAuth 埋在 redirect 参数里的回调域名替换。
  const location = resHeaders.get("location");
  if (location) {
    resHeaders.set("location", rewriteLocation(location, {
      target,
      siteOrigin: reqUrl.origin,
      upstreamOrigin: new URL(base).origin,
      prefix,
      stripPrefixes: opts.stripPrefixes ?? ["/api"],
      uiPassthrough: opts.uiPassthrough === true,
    }));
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
