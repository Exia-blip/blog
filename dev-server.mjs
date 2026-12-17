// 本地预览服务器：public/ 静态文件 + CF Pages Functions 等价反代。
//
// 为什么不能直接用 `python -m http.server`：
//   /wl-v2/* 是 Cloudflare Pages Function，静态服务器会回 404，
//   Waline 客户端拿到 404 HTML 后 json() 抛错，评论区变成「刷新」按钮。
//   这个脚本把 /wl-v2/*、/wl-api/*、/ui/* 原样打到线上（或 WALINE_UPSTREAM
//   指定的本地 wrangler dev），本地看到的评论区就和线上一致。
//
// 用法：
//   node dev-server.mjs                       # 默认 8899，评论接口走线上
//   PORT=8899 WALINE_UPSTREAM=http://127.0.0.1:8799 node dev-server.mjs
//   （后者配 `npx wrangler dev --local --port 8799` 用本地 D1，不会写线上数据）
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "public");
const PORT = Number(process.env.PORT || 8899);
const UPSTREAM = (process.env.WALINE_UPSTREAM || "https://exia-waline.meitu.workers.dev").replace(/\/$/, "");
const PROXIED = /^\/(wl-v2|wl-api|ui)(\/|$)/;

const MIME = {
  ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".xml": "application/xml; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8", ".map": "application/json; charset=utf-8",
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);

  if (PROXIED.test(url.pathname)) {
    try {
      const r = await fetch(`${UPSTREAM}${url.pathname}${url.search}`, {
        method: req.method,
        headers: { ...(req.headers.host ? {} : {}), "content-type": req.headers["content-type"] || "application/json" },
        body: ["GET", "HEAD"].includes(req.method) ? undefined : await new Promise((ok) => {
          const chunks = [];
          req.on("data", (c) => chunks.push(c));
          req.on("end", () => ok(Buffer.concat(chunks)));
        }),
      });
      const buf = Buffer.from(await r.arrayBuffer());
      res.writeHead(r.status, {
        "content-type": r.headers.get("content-type") || "application/json; charset=utf-8",
        "cache-control": "no-store",
      });
      res.end(buf);
    } catch (e) {
      res.writeHead(502, { "content-type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: String(e) }));
    }
    return;
  }

  let file = path.join(ROOT, decodeURIComponent(url.pathname));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end("forbidden"); }
  try {
    if (fs.statSync(file).isDirectory()) file = path.join(file, "index.html");
  } catch {
    // Hugo 的 pretty URL：/p/xxx → /p/xxx/index.html
    file = path.join(file, "index.html");
  }
  try {
    const buf = fs.readFileSync(file);
    res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream" });
    res.end(buf);
  } catch {
    res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    res.end("404");
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`static: ${ROOT}\npreview: http://127.0.0.1:${PORT}/\nwaline:  ${UPSTREAM}/wl-v2/*`);
});
