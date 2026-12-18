const VERSION = "{{ time.Now.Unix }}";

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

// 安装时预加载必要内容
self.addEventListener("install", (event: ExtendableEvent) => {
  console.log(`Service Worker ${VERSION} installing.`);
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(preCache)));
});

async function cacheRequest(request, options?) {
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

async function respondRequest(request, options?) {
  const response = await caches.match(request);
  if (response) {
    return response;
  }
  return cacheRequest(request, options);
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // 检查请求的域名是否在 CacheDomain 中
  if (cacheDomain.includes(url.hostname)) {
    event.respondWith(respondRequest(event.request));
  } else {
    // 检查请求是否为 POST 或带有查询参数的 GET 这样可避免错误缓存
    if (
      event.request.method === "POST" ||
      (event.request.method === "GET" && url.search)
    ) {
      try {
        event.respondWith(fetch(event.request));
      } catch (e) {
        event.respondWith(fetch(event.request, { mode: "no-cors" }));
      }
    } else {
      event.respondWith(respondRequest(event.request, { mode: "no-cors" }));
    }
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (VERSION !== cacheName) {
            console.log(`Service Worker: deleting old cache ${cacheName}`);
            return caches.delete(cacheName);
          }
        }),
      );
    }),
  );
  console.log(`Service Worker ${VERSION} activated.`);
});

self.addEventListener("message", (event) => {
  console.log("Service Worker: message received");
  if (event.data === "skipWaiting") {
    (self as unknown as ServiceWorkerGlobalScope).skipWaiting();
  }
});
