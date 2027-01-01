/* a11y 注入：导航触发器键盘可达 + 搜索弹层初始焦点
 *
 * 背景（2027-01-02 扫描结论）：
 * 1. #nav-search-btn / .dark-mode-btn / #main-nav-toggle 均为 <a> 无 href/tabindex，
 *    键盘不可达（Tab 50 次不可命中）；.dark-mode-btn 由 main.ts 运行时动态创建。
 * 2. 主题 openPopup 虽有 trap 与 setTimeout(focus,100)，实测初始焦点未生效
 *    （activeElement 停留 BODY），焦点陷阱因焦点从未入弹层而不触发。
 *
 * 设计：一次性全局挂载（window.__reimuA11yPatch 幂等守卫）；
 * MutationObserver 兜底 .dark-mode-btn 的动态创建与 pjax 换页后的新触发器；
 * Enter/Space 激活走 document 级事件委托；弹层焦点用 click capture + 有界重试。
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

  // skip-link 跳转目标 #main 需要 tabindex=-1，锚点导航后焦点才落进正文
  function ensureMain() {
    var main = document.getElementById("main");
    if (main && !main.hasAttribute("data-a11y-main")) {
      main.setAttribute("tabindex", "-1");
      main.setAttribute("data-a11y-main", "");
    }
  }
  ensureMain();
  // 初始补丁 + 动态兜底（dark-mode-btn 由 main.ts 创建；aplayer/Meting 运行时创建；pjax 换 nav 亦覆盖）
  // 装饰图 .reimu-bg：主题 baseof 在常规页输出无 alt 的弹层背景图（纯装饰，弹层仅 JS 可开），
  // 运行时补 alt="" 而非整份覆盖 baseof
  patchAll(document);
  document.querySelectorAll(".reimu-bg").forEach(function (img) {
    img.setAttribute("alt", "");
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
  // 原生 <button class="aplayer-icon aplayer-icon-XXX"> 只有图标无文本 → 补 aria-label；
  // .aplayer-play / .aplayer-pause 是可点击 div → 补 role/tabindex/aria-label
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
    ".aplayer-icon, .aplayer-play, .aplayer-pause, .aplayer-list-li .aplayer-list-cur";

  // 初始 aplayer 补丁（选择器已就绪后再执行）
  patchAplayers(document);

  function patchAplayerEl(el) {
    if (!el || el.hasAttribute("data-a11y-player")) return;
    var cls = el.className || "";
    // 播放/暂停 div → 可聚焦按钮
    if (/aplayer-play/.test(cls) || /aplayer-pause/.test(cls)) {
      el.setAttribute("role", "button");
      el.setAttribute("tabindex", "0");
    }
    var icon = cls.match(/aplayer-icon-([a-z-]+)/);
    var label = icon && APLAYER_LABELS["aplayer-icon-" + icon[1]];
    if (!label) label = /aplayer-play/.test(cls) ? "播放"
      : /aplayer-pause/.test(cls) ? "暂停" : "播放器控制按钮";
    el.setAttribute("aria-label", label);
    el.setAttribute("data-a11y-player", "");
  }

  function patchAplayers(root) {
    if (!root || (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11)) return;
    if (root.matches && root.matches(APLAYER_SELECTOR)) patchAplayerEl(root);
    if (root.querySelectorAll) root.querySelectorAll(APLAYER_SELECTOR).forEach(patchAplayerEl);
  }

  // Enter / Space 激活触发器（<a> 无 href 不响应键盘激活）
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var t = e.target;
    if (!(t instanceof Element)) return;
    if (t.matches(TRIGGERS) || t.matches(".aplayer-play, .aplayer-pause")) {
      e.preventDefault();
      t.click();
    }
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
