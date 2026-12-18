/* ---------------------------------------------------------------------------
 * 页脚访问统计增强（不蒜子）
 *
 * 不蒜子本地脚本只负责 JSONP 取数并 innerHTML 写进空 span，首屏必定先空一下，
 * 数字也不分组。这里补四件事：
 *   1. localStorage 缓存优先：刷新时先显示上次数，JSONP 回来再覆盖；
 *   2. 千分位格式化（80520 -> 80,520），等宽数字由 site.css 负责；
 *   3. JSONP 失败兜底：超时后显示 —，不留下刺眼的空标签；
 *   4. PJAX 换页后重新绑定（页脚会被替换，MutationObserver 会失效）。
 *
 * 不修改不蒜子脚本本身，也不接管它的请求。
 * ------------------------------------------------------------------------- */
(function () {
  "use strict";

  var PREFIX = "stats-polish:" + location.hostname + ":";
  var TIMEOUT = 6000;
  var bound = new WeakSet();

  function cacheKey(id) {
    return PREFIX + id;
  }

  function formatNumber(raw) {
    var n = parseInt(String(raw).replace(/[^\d]/g, ""), 10);
    return isFinite(n) ? n.toLocaleString("en-US") : null;
  }

  function polish(container, value, id) {
    if (bound.has(container)) return;
    bound.add(container);

    container.classList.add("bz-item");
    // 不蒜子回调会写 inline style="display:inline"，CSS 侧用 !important 覆盖。
    container.removeAttribute("style");

    var cached = localStorage.getItem(cacheKey(id));
    if (cached && !value.textContent.trim()) {
      value.textContent = formatNumber(cached);
      container.classList.add("is-ready");
    }

    var observer = new MutationObserver(function () {
      var formatted = formatNumber(value.textContent);
      if (!formatted) return;
      var previous = value.textContent;
      localStorage.setItem(cacheKey(id), formatted.replace(/,/g, ""));
      if (previous !== formatted) {
        value.textContent = formatted;
        container.classList.remove("is-bump");
        // 强制重排，让连续更新也能重新触发高亮动画
        void container.offsetWidth;
        container.classList.add("is-bump");
      }
      container.classList.add("is-ready");
      container.classList.remove("is-unavailable");
    });
    observer.observe(value, { childList: true, characterData: true, subtree: true });

    setTimeout(function () {
      if (!value.textContent.trim()) container.classList.add("is-unavailable");
    }, TIMEOUT);
  }

  function splitSeparator(parent) {
    if (bound.has(parent)) return;
    bound.add(parent);
    parent.classList.add("footer-stats");
    Array.prototype.slice.call(parent.childNodes).forEach(function (node) {
      if (node.nodeType === Node.TEXT_NODE && /^\s*\|\s*$/.test(node.nodeValue || "")) {
        var sep = document.createElement("span");
        sep.className = "bz-sep";
        sep.setAttribute("aria-hidden", "true");
        parent.replaceChild(sep, node);
      }
    });
  }

  function init() {
    var pv = document.getElementById("busuanzi_container_site_pv");
    var uv = document.getElementById("busuanzi_container_site_uv");
    if (!pv || !uv) return;

    splitSeparator(pv.parentNode);
    polish(pv, document.getElementById("busuanzi_value_site_pv"), "site_pv");
    polish(uv, document.getElementById("busuanzi_value_site_uv"), "site_uv");
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
  window.addEventListener("pjax:success", function () {
    setTimeout(init, 0);
  });
})();
