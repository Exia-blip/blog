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

  // 初始补丁 + 动态兜底（dark-mode-btn 由 main.ts 创建；pjax 换 nav 亦覆盖）
  patchAll(document);

  // skip-link 跳转目标 #main 需要 tabindex=-1，锚点导航后焦点才落进正文
  function ensureMain() {
    var main = document.getElementById("main");
    if (main && !main.hasAttribute("data-a11y-main")) {
      main.setAttribute("tabindex", "-1");
      main.setAttribute("data-a11y-main", "");
    }
  }
  ensureMain();
  new MutationObserver(function (muts) {
    muts.forEach(function (m) {
      for (var i = 0; i < m.addedNodes.length; i++) patchAll(m.addedNodes[i]);
    });
    ensureMain();
  }).observe(document.body, { childList: true, subtree: true });

  // Enter / Space 激活触发器（<a> 无 href 不响应键盘激活）
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    var t = e.target;
    if (!(t instanceof Element) || !t.matches(TRIGGERS)) return;
    e.preventDefault();
    t.click();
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
