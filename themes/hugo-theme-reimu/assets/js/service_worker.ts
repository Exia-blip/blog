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
      // 新版 SW 在 install 阶段自行 skipWaiting，activate 后自动接管并刷新，
      // 不再弹「点击更新」通知，避免与自动刷新冲突。
      registration.onupdatefound = () => {
        console.log("Service Worker 更新中...");
      };
    })
    .catch((error) => {
      console.log("Service Worker 注册失败: ", error);
    });

  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing || !hadController) {
      return;
    }
    refreshing = true;
    window.location.reload();
  });
}
