if ("serviceWorker" in navigator && window.siteConfig.swPath) {
  // 首次访问时还没有 controller，clients.claim() 触发的 controllerchange
  // 不应该让页面无意义地刷新一次；只有此前已被旧 SW 接管时才刷新到新版本。
  const hadController = !!navigator.serviceWorker.controller;

  _$("#notification-update-btn").onclick = () => {
    try {
      navigator.serviceWorker.getRegistration().then((reg) => {
        reg.waiting.postMessage("skipWaiting");
      });
    } catch (e) {
      window.location.reload();
    }
  };

  _$("#notification-close-btn").onclick = () => {
    _$(".notification-wrapper").classList.remove("show");
  };

  navigator.serviceWorker
    .register(siteConfig.swPath)
    .then((registration) => {
      console.log("Service Worker 注册成功: ", registration);
      // 主动向服务器要一次新脚本，不依赖浏览器下一次导航时的被动检查。
      registration.update().catch(() => {});
      // 若已有旧 SW 停在 waiting，直接让它跳过等待接管，避免访客一直吃旧缓存。
      if (registration.waiting) {
        registration.waiting.postMessage("skipWaiting");
      }
      // 新版 SW 在 install 阶段自行 skipWaiting，activate 后自动接管并刷新，
      // 不再弹「点击更新」通知，避免与自动刷新冲突。
      registration.onupdatefound = () => {
        console.log("Service Worker 更新中...");
        const installingWorker = registration.installing;
        if (!installingWorker) {
          return;
        }
        installingWorker.onstatechange = () => {
          if (
            installingWorker.state === "installed" &&
            navigator.serviceWorker.controller
          ) {
            // 兜底：万一安装的是没有自动 skipWaiting 的旧脚本，也主动踢它接管
            installingWorker.postMessage("skipWaiting");
          }
        };
      };
    })
    .catch((error) => {
      console.log("Service Worker 注册失败: ", error);
    });

  // 日更站每次部署都会换 VERSION 并触发 controllerchange。若每次都立即 reload，
  // 读者正在看文章时会被连续打断。这里加两层节流：
  //   1. 后台标签页（document.hidden）不刷新；
  //   2. 同一浏览器 30 分钟内只自动刷新一次，其余部署静默接管。
  // 跳过的刷新不影响正确性：HTML 走 network-first，下次导航自然拿到新版本。
  const AUTO_RELOAD_KEY = "reimu-sw-auto-reload-at";
  const AUTO_RELOAD_INTERVAL = 30 * 60 * 1000;

  function shouldAutoReload(): boolean {
    if (!hadController || document.hidden) return false;
    const now = Date.now();
    let last = 0;
    try {
      last = Number(localStorage.getItem(AUTO_RELOAD_KEY) || 0);
    } catch (_) {
      // 隐私模式下 localStorage 不可用，按未刷新过处理
    }
    if (now - last < AUTO_RELOAD_INTERVAL) return false;
    try {
      localStorage.setItem(AUTO_RELOAD_KEY, String(now));
    } catch (_) {
      // 写不进去也要放行这次刷新，避免永久卡住
    }
    return true;
  }

  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing || !shouldAutoReload()) {
      return;
    }
    refreshing = true;
    window.location.reload();
  });
}
