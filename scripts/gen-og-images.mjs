// 为每篇文章生成 1200x630 的独立 OG 分享图（中英文共用，标题/摘要一致）
// 输出：assets/og/<slug>.jpg + assets/og/site.jpg（全站默认图）
//
// 用法（在 blog/ 目录）：
//   node scripts/gen-og-images.mjs                # 全量生成
//   node scripts/gen-og-images.mjs --only=slug    # 只重生成某篇（可逗号分隔）
//   node scripts/gen-og-images.mjs --site         # 只重生成站点默认图
//   CHROME_PATH=... node scripts/gen-og-images.mjs # 指定 Chrome
//
// 依赖：本机 Chrome / Edge（headless）+ Node 22（全局 fetch / WebSocket），无 npm 依赖。
// 产物提交进仓库（assets/og/），Cloudflare Pages 构建时不需要运行本脚本；
// 新增文章或改标题/分类后重跑一次即可。head.html 按 slug 找 assets/og/<slug>.jpg，
// 找不到时回退 assets/og/site.jpg。

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "assets", "og");
const POSTS_DIR = path.join(ROOT, "content", "post");
const STATIC_DIR = path.join(ROOT, "static");
const AVATAR = path.join(STATIC_DIR, "avatar", "avatar-demo.webp");
const SITE_COVER = path.join(STATIC_DIR, "images", "00243.b3a10692.webp");

const CHROME =
  process.env.CHROME_PATH ||
  [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  ].find((p) => fs.existsSync(p));

if (!CHROME) {
  console.error("找不到 Chrome/Edge，请设置 CHROME_PATH 后重试");
  process.exit(1);
}

const W = 1200;
const H = 630;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

/* ---------- front matter 解析（只取用到的标量/列表，够用即可） ---------- */
function parseFrontMatter(md) {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return {};
  const body = m[1];
  const data = {};
  let key = null;
  for (const line of body.split(/\r?\n/)) {
    const top = line.match(/^([A-Za-z_][\w-]*):(?:\s*(.*))?$/);
    if (top) {
      key = top[1];
      let v = (top[2] ?? "").trim();
      if (v.startsWith("[") && v.endsWith("]")) {
        v = v
          .slice(1, -1)
          .split(",")
          .map((x) => x.trim().replace(/^["']|["']$/g, ""))
          .filter(Boolean);
      } else if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      data[key] = v;
      continue;
    }
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item && key) {
      if (!Array.isArray(data[key])) data[key] = [];
      data[key].push(item[1].trim().replace(/^["']|["']$/g, ""));
    }
  }
  return data;
}

function imageDataUri(file, mime) {
  return `data:${mime};base64,${fs.readFileSync(file).toString("base64")}`;
}

/* ---------- 页面模板 ---------- */
const BASE_CSS = `
*{box-sizing:border-box}
html,body{margin:0;padding:0}
.og{position:relative;width:${W}px;height:${H}px;overflow:hidden;background:#fdf8f8;
  font-family:"Noto Sans SC","Microsoft YaHei","PingFang SC","Segoe UI",sans-serif;color:#1a1d22}
.og::before{content:"";position:absolute;right:-170px;top:-210px;width:640px;height:640px;border-radius:50%;
  background:radial-gradient(circle at 35% 35%,#e0212f,#b40b18 72%);opacity:.11}
.og::after{content:"";position:absolute;left:-150px;bottom:-260px;width:560px;height:560px;border-radius:50%;
  border:2px solid rgba(190,13,27,.12)}
.og .stripe{position:absolute;left:0;top:0;width:10px;height:100%;background:linear-gradient(180deg,#e0212f 0%,#be0d1b 55%,#8f0712 100%)}
.topbar{position:absolute;left:64px;right:64px;top:44px;display:flex;align-items:center;justify-content:space-between}
.brand{display:flex;align-items:center;gap:14px}
.brand .avatar{width:54px;height:54px;border-radius:15px;object-fit:cover;box-shadow:0 8px 18px rgba(190,13,27,.28)}
.brand .name{font-size:26px;font-weight:800;letter-spacing:.5px;color:#1a1d22}
.host{font-size:22px;font-weight:800;color:#be0d1b;letter-spacing:.4px}
.main{position:absolute;left:64px;top:142px;width:584px}
.meta{display:flex;align-items:center;gap:14px}
.chip{display:inline-flex;align-items:center;height:34px;padding:0 17px;border-radius:999px;background:#be0d1b;
  color:#fff;font-size:18px;font-weight:700;letter-spacing:.6px}
.chip.soft{background:#ffecec;color:#be0d1b;border:1px solid #f5dbdd}
.date{font-size:19px;font-weight:600;color:#7a7f87;font-variant-numeric:tabular-nums}
.title{margin-top:22px;font-weight:800;color:#14181d;line-height:1.28;letter-spacing:.3px;
  display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;text-wrap:balance}
.desc{margin-top:18px;font-size:21px;line-height:1.62;color:#5f6670;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.foot{position:absolute;left:64px;right:64px;bottom:40px;display:flex;align-items:center;gap:10px;
  font-size:18px;color:#8a8f98}
.foot .tags{display:flex;gap:10px;min-width:0}
.foot .tag{color:#be0d1b;background:#ffecec;border:1px solid #f5dbdd;border-radius:999px;padding:3px 13px;
  font-size:16px;font-weight:600;white-space:nowrap}
.art{position:absolute;right:64px;top:50%;transform:translateY(-47%);width:460px;height:270px;border-radius:18px;
  overflow:hidden;background:#0d1117;display:flex;align-items:center;justify-content:center;
  box-shadow:0 20px 44px -18px rgba(20,24,32,.42),0 0 0 1px rgba(190,13,27,.14)}
.art img{display:block;max-width:100%;max-height:100%}
.art.cover img{width:100%;height:100%;object-fit:cover;object-position:center 32%}
.art::after{content:"";position:absolute;inset:0;pointer-events:none;
  background:linear-gradient(180deg,rgba(16,16,20,.10) 0%,rgba(16,16,20,0) 40%,rgba(16,16,20,.26) 100%)}
`;

function articleHtml(a) {
  const avatar = imageDataUri(AVATAR, "image/webp");
  let art;
  if (a.svgFile) {
    art = `<div class="art"><img src="${imageDataUri(a.svgFile, "image/svg+xml")}" alt=""></div>`;
  } else {
    art = `<div class="art cover"><img src="${imageDataUri(a.coverFile, "image/webp")}" alt=""></div>`;
  }
  const tags = (a.tags || [])
    .slice(0, 2)
    .map((t) => `<span class="tag">#${esc(t)}</span>`)
    .join("");
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${BASE_CSS}</style></head><body>
<div class="og">
  <div class="stripe"></div>
  <div class="topbar">
    <div class="brand"><img class="avatar" src="${avatar}" alt=""><span class="name">Exia 的博客</span></div>
    <span class="host">exia.loc.cc</span>
  </div>
  <div class="main">
    <div class="meta">
      ${a.category ? `<span class="chip">${esc(a.category)}</span>` : ""}
      <span class="date">${esc(a.date)}</span>
    </div>
    <div class="title" id="title">${esc(a.title)}</div>
    ${a.desc ? `<div class="desc">${esc(a.desc)}</div>` : ""}
  </div>
  <div class="foot">
    <div class="tags">${tags}</div>
  </div>
  ${art}
</div>
<script>
  (function () {
    var el = document.getElementById("title");
    var n = [...el.textContent].length;
    el.style.fontSize =
      (n <= 10 ? 70 : n <= 14 ? 63 : n <= 18 ? 57 : n <= 24 ? 51 : n <= 30 ? 46 : 42) + "px";
  })();
</script>
</body></html>`;
}

function siteHtml() {
  const avatar = imageDataUri(AVATAR, "image/webp");
  const cover = imageDataUri(SITE_COVER, "image/webp");
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>${BASE_CSS}</style></head><body>
<div class="og">
  <div class="stripe"></div>
  <div class="topbar">
    <div class="brand"><img class="avatar" src="${avatar}" alt=""><span class="name">Exia 的博客</span></div>
    <span class="host">exia.loc.cc</span>
  </div>
  <div class="main">
    <div class="meta">
      <span class="chip soft">Hugo · Reimu · Cloudflare Pages</span>
    </div>
    <div class="title" style="font-size:72px;margin-top:26px">Exia 的博客</div>
    <div class="desc" style="margin-top:22px;font-size:26px;color:#4b515a">记录、拆解、复现。</div>
  </div>
  <div class="foot">
    <div class="tags"><span class="tag">#逆向分析</span><span class="tag">#Cloudflare</span><span class="tag">#前端折腾</span></div>
  </div>
  <div class="art cover"><img src="${cover}" alt=""></div>
</div>
</body></html>`;
}

/* ---------- 收集文章 ---------- */
function collectArticles() {
  const list = [];
  for (const dir of fs.readdirSync(POSTS_DIR, { withFileTypes: true })) {
    if (!dir.isDirectory() || dir.name.startsWith("_")) continue;
    const mdPath = path.join(POSTS_DIR, dir.name, "index.md");
    if (!fs.existsSync(mdPath)) continue;
    const md = fs.readFileSync(mdPath, "utf-8");
    const fm = parseFrontMatter(md);
    const body = md.replace(/^---\r?\n[\s\S]*?\r?\n---/, "");
    const svgMatch = body.match(/\/img\/([a-z0-9-]+\.svg)/);
    const svgFile = svgMatch && fs.existsSync(path.join(STATIC_DIR, "img", svgMatch[1]))
      ? path.join(STATIC_DIR, "img", svgMatch[1])
      : null;
    const coverRel = typeof fm.cover === "string" && !fm.cover.startsWith("rgb") ? fm.cover : "/images/00243.b3a10692.webp";
    const coverFile = path.join(STATIC_DIR, coverRel.replace(/^\//, ""));
    list.push({
      slug: dir.name,
      title: String(fm.title ?? dir.name),
      desc: String(fm.description ?? ""),
      date: String(fm.date ?? "").slice(0, 10),
      category: Array.isArray(fm.categories) ? fm.categories[0] : "",
      tags: Array.isArray(fm.tags) ? fm.tags : [],
      svgFile,
      coverFile: fs.existsSync(coverFile) ? coverFile : SITE_COVER,
    });
  }
  return list.sort((a, b) => a.slug.localeCompare(b.slug));
}

/* ---------- CDP 渲染 ---------- */
async function launchChrome(port) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "cdp-og-"));
  const proc = spawn(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      `--window-size=${W},${H}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  let wsUrl;
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === "page");
      if (page) {
        wsUrl = page.webSocketDebuggerUrl;
        break;
      }
    } catch {}
    await sleep(250);
  }
  if (!wsUrl) throw new Error("Chrome CDP 未就绪");
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => {
    ws.addEventListener("open", res, { once: true });
    ws.addEventListener("error", rej, { once: true });
  });
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) rej(new Error(m.error.message));
      else res(m.result);
    }
  });
  const send = (method, params = {}) =>
    new Promise((res, rej) => {
      const mid = ++id;
      pending.set(mid, { res, rej });
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width: W,
    height: H,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const { frameTree } = await send("Page.getFrameTree");
  const frameId = frameTree.frame.id;
  const render = async (html, outFile) => {
    await send("Page.setDocumentContent", { frameId, html });
    await send("Runtime.evaluate", {
      awaitPromise: true,
      expression: `Promise.all([
        document.fonts.ready,
        Promise.all([...document.images].map((img) => img.complete ? 0 : new Promise((r) => { img.onload = img.onerror = r; }))),
      ]).then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))`,
    });
    const shot = await send("Page.captureScreenshot", {
      format: "jpeg",
      quality: 88,
      captureBeyondViewport: false,
      clip: { x: 0, y: 0, width: W, height: H, scale: 1 },
    });
    fs.writeFileSync(outFile, Buffer.from(shot.data, "base64"));
    return fs.statSync(outFile).size;
  };
  return { render, close: () => { try { ws.close(); } catch {} proc.kill(); } };
}

async function main() {
  const args = process.argv.slice(2);
  const onlyArg = args.find((a) => a.startsWith("--only="));
  const only = onlyArg ? onlyArg.slice(7).split(",").filter(Boolean) : null;
  const siteOnly = args.includes("--site");

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const articles = collectArticles();
  const targets = siteOnly
    ? []
    : only
      ? articles.filter((a) => only.includes(a.slug))
      : articles;

  if (siteOnly) {
    // 只生成站点默认图时也走同一渲染流程
  } else if (!targets.length) {
    console.error("没有匹配的文章：", only);
    process.exit(1);
  }

  const port = 9410 + Math.floor(Math.random() * 60);
  const chrome = await launchChrome(port);
  try {
    if (!only || siteOnly) {
      const size = await chrome.render(siteHtml(), path.join(OUT_DIR, "site.jpg"));
      console.log(`site.jpg  ${(size / 1024).toFixed(1)} KB`);
    }
    let total = 0;
    for (const a of targets) {
      const out = path.join(OUT_DIR, `${a.slug}.jpg`);
      const size = await chrome.render(articleHtml(a), out);
      total += size;
      console.log(
        `${a.slug.padEnd(34)} ${String(Math.round(size / 1024)).padStart(4)} KB  ${a.svgFile ? "svg" : "cover"}`,
      );
    }
    if (targets.length) {
      console.log(
        `\n生成 ${targets.length} 张文章 OG 图，共 ${(total / 1024 / 1024).toFixed(2)} MB → ${path.relative(ROOT, OUT_DIR)}`,
      );
    }
  } finally {
    chrome.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
