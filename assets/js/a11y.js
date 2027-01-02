/* a11y 注入：导航触发器键盘可达 + 搜索弹层初始焦点 + K8 pjax 焦点 + K10 APlayer 键盘可达
 *
 * 背景（2027-01-02 扫描结论）：
 * 1. #nav-search-btn / .dark-mode-btn / #main-nav-toggle 均为 <a> 无 href/tabindex，
 *    键盘不可达（Tab 50 次不可命中）；.dark-mode-btn 由 main.ts 运行时动态创建。
 * 2. 主题 openPopup 虽有 trap 与 setTimeout(focus,100)，实测初始焦点未生效
 *    （activeElement 停留 BODY），焦点陷阱因焦点从未入弹层而不触发。
 * 3. K8：pjax:success 早于 MutationObserver 补 #main tabindex，切页后焦点停留 BODY。
 * 4. K10：APlayer 的 skipBack/skipForward/skipPlay/miniSwitcher 绑在 <span>/<div> 上，
 *    非原生按钮且只监听 click，键盘不可达；另有 .loading-taichi svg 裸装饰图。
 * 5. P3：主题 baseof 常规页 .reimu-bg 无 alt，运行时补 alt=""。
 *
 * 设计：一次性全局挂载（window.__reimuA11yPatch 幂等守卫）；
 * MutationObserver 兜底 .dark-mode-btn / APlayer 动态创建与 pjax 换页后的新节点；
 * Enter/Space 激活走 document 级事件委托；弹层焦点用 click capture + 有界重试；
 * pjax:success 中 ensureMain(true) 当场补 tabindex 并落焦 #main，另有有界重试防焦点被抢回 BODY。
 */
(function () {
  if (window.__reimuA11yPatch) return;
  window.__reimuA11yPatch = true;

  var TRIGGERS = "#nav-search-btn, #main-nav-toggle, .dark-mode-btn";

  function patchTrigger(el) {
    if (!el || el.hasAttribute("data-a11y-patch")) return;
    el.setAttribute("data-a11y-patch", "");
    el.setAttribute("role", "button");
    el.setAttribute("tabindex", "0");
    if (!el.getAttribute("aria-label")) {
      el.setAttribute("aria-label",
        el.id === "main-nav-toggle" ? "切换导航菜单"
          : el.id === "nav-search-btn" ? "搜索"
            : "切换明暗模式");
    }
  }

  function patchAll(root) {
    // 放行 element(1) / document(9) / fragment(11)：初始 patchAll(document) 走 9
    if (!root || (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11)) return;
    if (root.matches && root.matches(TRIGGERS)) patchTrigger(root);
    if (root.querySelectorAll) root.querySelectorAll(TRIGGERS).forEach(patchTrigger);
  }

  // #main 是 skip-link 锚点、Tab 直达与 K8 pjax 切页的共同焦点落点：
  // 全站统一 tabindex=0（常规页 <section id=main> 与 404 页 <main id=main> 一致），
  // Tab 可直达正文、skip-link 回车与 pjax 落焦后按回车不丢焦点；
  // shouldFocus=true 时当场落焦（不滚屏）
  function ensureMain(shouldFocus) {
    var main = document.getElementById("main") || document.querySelector("main");
    if (!main) return null;
    if (main.getAttribute("tabindex") !== "0") main.setAttribute("tabindex", "0");
    main.setAttribute("data-a11y-main", "");
    if (shouldFocus) main.focus({ preventScroll: true });
    return main;
  }
  ensureMain();
  // 初始补丁 + 动态兜底（dark-mode-btn 由 main.ts 创建；aplayer/Meting 运行时创建；pjax 换 nav 亦覆盖）
  // 装饰图 .reimu-bg：主题 baseof 在常规页输出无 alt 的弹层背景图（纯装饰，弹层仅 JS 可开），
  // 运行时补 alt="" 而非整份覆盖 baseof
  patchAll(document);
  document.querySelectorAll(".reimu-bg").forEach(function (img) {
    img.setAttribute("alt", "");
  });
  // 主题加载动画太极 SVG：纯装饰，补 aria-hidden 避免屏幕阅读器播报
  document.querySelectorAll(".loading-taichi svg").forEach(function (svg) {
    svg.setAttribute("aria-hidden", "true");
  });
  new MutationObserver(function (muts) {
    muts.forEach(function (m) {
      for (var i = 0; i < m.addedNodes.length; i++) {
        patchAll(m.addedNodes[i]);
        patchAplayers(m.addedNodes[i]);
        var node = m.addedNodes[i];
        if (node.nodeType === 1 && node.matches && node.matches(".reimu-bg")) node.setAttribute("alt", "");
        else if (node.nodeType === 1 && node.querySelectorAll) node.querySelectorAll(".reimu-bg").forEach(function (img) { img.setAttribute("alt", ""); });
      }
    });
    ensureMain();
  }).observe(document.body, { childList: true, subtree: true });

  // aplayer 图标控件（第三方，运行时由 Meting/APlayer 创建）：
  // APlayer 把 skipBack/skipForward/skipPlay/miniSwitcher 绑在 <span>/<div> 上（非原生按钮），
  // 键盘不可达；<button class="aplayer-icon"> 是原生按钮，仅需补 aria-label
  var APLAYER_LABELS = {
    "aplayer-icon-back": "上一曲",
    "aplayer-icon-forward": "下一曲",
    "aplayer-icon-play": "播放",
    "aplayer-icon-pause": "暂停",
    "aplayer-icon-loop": "单曲循环",
    "aplayer-icon-order": "列表循环",
    "aplayer-icon-lrc": "歌词",
    "aplayer-icon-menu": "播放列表",
    "aplayer-icon-volume-down": "静音",
    "aplayer-icon-volume-up": "恢复音量",
  };
  var APLAYER_SELECTOR =
    ".aplayer-icon, .aplayer-play, .aplayer-pause, .aplayer-miniswitcher, .aplayer-list-li .aplayer-list-cur";
  var APLAYER_KEYBOARD =
    ".aplayer-play, .aplayer-pause, .aplayer-miniswitcher, .aplayer-icon:not(button)";

  // 初始 aplayer 补丁（选择器已就绪后再执行）
  patchAplayers(document);

  function patchAplayerEl(el) {
    if (!el || el.hasAttribute("data-a11y-player")) return;
    var cls = el.className || "";
    var isMini = /aplayer-miniswitcher/.test(cls);
    // 可点击的 div/span → 可聚焦按钮（原生 <button> 不动 tabindex/role）
    if (isMini || /aplayer-play/.test(cls) || /aplayer-pause/.test(cls) ||
        (el.tagName === "SPAN" && /aplayer-icon/.test(cls))) {
      el.setAttribute("role", "button");
      el.setAttribute("tabindex", "0");
    }
    var icon = cls.match(/aplayer-icon-([a-z-]+)/);
    var label = isMini ? "切换迷你播放器"
      : (icon && APLAYER_LABELS["aplayer-icon-" + icon[1]]) ||
        (/aplayer-play/.test(cls) ? "播放" : /aplayer-pause/.test(cls) ? "暂停" : "播放器控制按钮");
    el.setAttribute("aria-label", label);
    el.setAttribute("data-a11y-player", "");
    // 迷你切换器外层 div 才是 APlayer 的点击目标，内层装饰 button 退出 Tab 序列
    if (isMini) {
      var inner = el.querySelector("button");
      if (inner) {
        inner.setAttribute("tabindex", "-1");
        inner.setAttribute("aria-hidden", "true");
      }
    }
  }

  function patchAplayers(root) {
    if (!root || (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11)) return;
    if (root.matches && root.matches(APLAYER_SELECTOR)) patchAplayerEl(root);
    if (root.querySelectorAll) root.querySelectorAll(APLAYER_SELECTOR).forEach(patchAplayerEl);
  }

  // Enter / Space 激活触发器（<a> 无 href 与 aplayer 的 div/span 均不响应键盘激活）
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var t = e.target;
    if (!(t instanceof Element)) return;
    if (t.matches(TRIGGERS) || t.matches(APLAYER_KEYBOARD)) {
      e.preventDefault();
      t.click();
    }
  });

  // K8：pjax:success 早于 MutationObserver 补 tabindex，当场 ensureMain(true) 落焦；
  // 后续 loadScripts / aosInit 等脚本可能把焦点抢回 BODY，1.2s 有界窗口内只在焦点丢失时恢复
  window.addEventListener("pjax:success", function () {
    ensureMain(true);
    var tries = 0;
    var guard = setInterval(function () {
      var active = document.activeElement;
      if (!active || active === document.body || active === document.documentElement) {
        ensureMain(true);
      }
      if (++tries >= 12) clearInterval(guard);
    }, 100);
  });

  // 搜索弹层打开时把焦点移入输入框（有界重试，焦点到位即停）
  var focusTimer = 0;
  document.addEventListener("click", function (e) {
    var t = e.target instanceof Element ? e.target.closest("#nav-search-btn") : null;
    if (!t) return;
    clearInterval(focusTimer);
    var tries = 0;
    focusTimer = setInterval(function () {
      var popup = document.querySelector(".site-search .popup.show");
      var input = popup && popup.querySelector("#reimu-search-input input");
      if (input) {
        input.focus();
        if (document.activeElement === input) clearInterval(focusTimer);
      }
      if (++tries >= 20) clearInterval(focusTimer);
    }, 100);
  }, true); // capture：先于主题处理器启动重试，两者焦点结果幂等
})();
