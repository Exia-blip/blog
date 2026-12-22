// 歌单音频地址解析：/music/url?id=<songId>
// 网易云外链 music.163.com/song/media/outer/url 会 302 到 http://m*.music.126.net（明文），
// HTTPS 页面直接播会被混合内容拦截，这里服务端取出 Location 并升级为 https:// 再 302。
export async function onRequest(context) {
  const { request } = context;
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method Not Allowed", { status: 405 });
  }
  const url = new URL(request.url);
  const id = String(url.searchParams.get("id") || "").replace(/\D/g, "");
  if (!id) return new Response("missing id", { status: 400 });

  const upstream = `https://music.163.com/song/media/outer/url?id=${id}.mp3`;
  const UA =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";

  // 先直连网易外链；CF 边缘节点（非国内 IP）经常被网易回 /404，再走 Meting 解析兜底。
  const candidates = [
    upstream,
    `https://api.injahow.cn/meting/?server=netease&type=url&id=${id}`,
  ];
  for (const candidate of candidates) {
    try {
      const res = await fetch(candidate, {
        method: "GET",
        redirect: "manual",
        headers: { "User-Agent": UA, Referer: "https://music.163.com/" },
      });
      const loc = res.headers.get("location");
      if (!loc || res.status < 300 || res.status >= 400) continue;
      if (!/music\.126\.net/i.test(loc)) continue;
      const target = loc.replace(/^http:\/\//, "https://");
      return new Response(null, {
        status: 302,
        headers: {
          Location: target,
          "Cache-Control": "no-store",
        },
      });
    } catch (e) {
      // try next
    }
  }
  return new Response("unavailable", { status: 502 });
}
