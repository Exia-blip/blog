// 手动版本号：只有 SW 自身逻辑或 preCache 列表变化时才 +1。
// 不要再用 time.Now.Unix 之类的构建时间戳：sw.js 每次构建字节都变，浏览器每次
// 发版都判定「有新 SW」→ skipWaiting + clients.claim + 删旧缓存 + controllerchange，
// 访客刚打开页面就会撞上 SW 换代（旧版还会直接 location.reload 自动刷新）。
// 页面与 /js/* 都是 network-first + no-store，内容新鲜度不依赖这个版本号：
// 即使 SW 不换代，部署后首次导航也能拿到新 HTML 与新 JS。
const VERSION = "2026-12-30.1";

// 注意：本站 CSS/JS 全走 Hugo Pipes 指纹文件名，固定路径 css/main.css / css/loader.css
// 根本不存在；addAll 里只要有一个 404 整个 Service Worker 安装就失败。
// 只预缓存确实存在的静态资源，样式表交给下方 fetch 策略运行时缓存。
const preCache = [
  '{{ "images/taichi.png" | relURL }}',
  '{{ "js/main.js" | relURL }}',
  "{{ .Site.Params.banner | relURL }}",
];

const cacheDomain = [
  "fonts.googleapis.com",
  "npm.webcache.cn",
  "unpkg.com",
  "fastly.jsdelivr.net",
  "cdn.jsdelivr.net",
];

// 安装时预加载必要内容，并立即跳过等待：
// 旧 SW 若一直停在 waiting，访客普通刷新永远拿不到新版页面。
self.addEventListener("install", (event: ExtendableEvent) => {
  console.log(`Service Worker ${VERSION} installing.`);
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => cache.addAll(preCache))
      .then(() =>
        (self as unknown as ServiceWorkerGlobalScope).skipWaiting(),
      ),
  );
});

async function cacheRequest(request: Request, options?: RequestInit) {
  let responseToCache: Response;
  try {
    responseToCache = await fetch(request);
  } catch (e) {
    responseToCache = await fetch(request, options);
  }
  const cache = await caches.open(VERSION);
  if (!/^https?:$/i.test(new URL(request.url).protocol)) return responseToCache;
  cache.put(request, responseToCache.clone());
  return responseToCache;
}

// 跨域 CDN 资源：原策略保留（命中缓存即返回）
async function respondRequest(request: Request, options?: RequestInit) {
  const response = await caches.match(request);
  if (response) {
    return response;
  }
  return cacheRequest(request, options);
}

// 页面导航（HTML）与固定名脚本：必须网络优先，且绕过浏览器 HTTP 缓存。
// 踩坑：CF Browser Cache TTL 会在边缘留下旧缓存（实测 /js/main.js 仍 HIT
// max-age=14400、Age 299，而带查询参数的请求是 no-store BYPASS）。
// 现在 /js/* 在 static/_headers 里已是 no-store + CDN-Cache-Control: no-store，
// CF 实测恒 BYPASS；再叠加 cache:"no-store" 与 ?swv=VERSION 查询参数，
// 与可能残留的旧无参缓存 key 隔离（VERSION 已固定，不再每构建变化）。
async function networkFirst(request: Request, cacheBust?: string) {
  try {
    const response = cacheBust
      ? await fetch(`${request.url.split("?")[0]}${cacheBust}`, {
          cache: "no-store",
          credentials: request.credentials,
          integrity: request.integrity || undefined,
        })
      : await fetch(request, { cache: "no-store" });
    if (response && response.ok) {
      const cache = await caches.open(VERSION);
      cache.put(request, response.clone());
    }
    return response;
  } catch (e) {
    const cached = await caches.match(request);
    if (cached) return cached;
    throw e;
  }
}

// 同源其他静态资源：先回缓存、后台更新。
// 带指纹的 CSS/JS 内容不可变，命中即命中；无指纹图片 / 固定名脚本下次访问拿到新版。
async function staleWhileRevalidate(request: Request) {
  const cache = await caches.open(VERSION);
  const cached = await cache.match(request);
  const update = fetch(request)
    .then((response) => {
      if (response && response.ok) {
        cache.put(request, response.clone());
      }
      return response;
    })
    .catch(() => undefined);
  if (cached) {
    update.catch(() => undefined);
    return cached;
  }
  const fresh = await update;
  if (fresh) return fresh;
  return fetch(request);
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // 检查请求的域名是否在 CacheDomain 中
  if (cacheDomain.includes(url.hostname)) {
    event.respondWith(respondRequest(event.request));
    return;
  }
  // 拒绝 POST 与带查询参数的 GET，避免错误缓存
  if (
    event.request.method === "POST" ||
    (event.request.method === "GET" && url.search)
  ) {
    event.respondWith(
      fetch(event.request).catch(() =>
        fetch(event.request, { mode: "no-cors" }),
      ),
    );
    return;
  }
  if (event.request.mode === "navigate") {
    event.respondWith(networkFirst(event.request));
    return;
  }
  // 固定名脚本（/js/main.js、/js/pjax_main.js 等）没有内容哈希，
  // CF Browser Cache TTL 会把 /js/* 的 max-age 改写成 14400s；若走 S-W-R，
  // 旧访客本次访问拿到旧 JS、后台才更新，新旧 HTML/JS 错位会让文章点击无反应，
  // 而且 Ctrl+F5 也绕不过 SW 拦截。固定名脚本改 network-first + 版本探针，
  // 同时绕开浏览器 HTTP 缓存与 CF 边缘旧缓存，断网才回落 SW 缓存。
  if (url.pathname.startsWith("/js/")) {
    event.respondWith(networkFirst(event.request, `?swv=${VERSION}`));
    return;
  }
  event.respondWith(staleWhileRevalidate(event.request));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames.map((cacheName) => {
            if (VERSION !== cacheName) {
              console.log(`Service Worker: deleting old cache ${cacheName}`);
              return caches.delete(cacheName);
            }
          }),
        ),
      )
      .then(() =>
        (self as unknown as ServiceWorkerGlobalScope).clients.claim(),
      ),
  );
  console.log(`Service Worker ${VERSION} activated.`);
});

self.addEventListener("message", (event) => {
  console.log("Service Worker: message received");
  if (event.data === "skipWaiting") {
    (self as unknown as ServiceWorkerGlobalScope).skipWaiting();
  }
});
