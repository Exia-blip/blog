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

  // 新 SW 接管后不再自动 reload：VERSION 每次部署都会变，
  // 自动刷新会让「每次发版后打开页面都自己刷一次」，打断阅读。
  // 新 SW 的 navigation 与 /js/* 都是 network-first + 带版本探针，
  // 旧 SW 不会返回旧内容；当前页已加载的旧 JS 实例只在 Pjax 点击时
  // 可能处理新 HTML，所以这里只打标记，由 pjax.ts 退化为整页导航。
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (hadController) {
      (window as unknown as { __swUpdated?: boolean }).__swUpdated = true;
    }
  });
}
