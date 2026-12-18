/* ---------------------------------------------------------------------------
 * 官方原版皮肤切换（official / zhusha）
 *
 * 状态：html[data-skin="official"]，记忆在 localStorage['reimu-skin']。
 * 首屏无闪烁由 layouts/partials/head.html 的引导脚本负责（在 CSS 之前设置 attribute）。
 * 本脚本负责：往 #sub-nav 注入切换按钮、点击切换、按需挂载 LXGW WenKai 字体 CSS。
 * 菜单同款图标按钮，颜色/大小跟主题 .nav-icon 一致。
 * ------------------------------------------------------------------------- */
(function () {
  var KEY = "reimu-skin-v2";
  var FONT_ID = "skin-official-font-css";
  var FONT_URL = "https://fontsapi.zeoseven.com/292/main/result.css";

  function isOfficial() {
    return document.documentElement.getAttribute("data-skin") === "official";
  }

  function ensureFont() {
    if (document.getElementById(FONT_ID)) return;
    var l = document.createElement("link");
    l.id = FONT_ID;
    l.rel = "stylesheet";
    l.href = FONT_URL;
    document.head.appendChild(l);
  }

  function dropFont() {
    var l = document.getElementById(FONT_ID);
    if (l && l.parentNode) l.parentNode.removeChild(l);
  }

  function apply(skin, save) {
    var official = skin === "official";
    if (official) {
      document.documentElement.setAttribute("data-skin", "official");
      ensureFont();
    } else {
      document.documentElement.removeAttribute("data-skin");
      dropFont();
    }
    if (save !== false) {
      try {
        localStorage.setItem(KEY, official ? "official" : "zhusha");
      } catch (e) {}
    }
    updateBtn();
  }

  function updateBtn() {
    var btn = document.getElementById("skin-toggle-btn");
    if (!btn) return;
    var official = isOfficial();
    btn.title = official
      ? "皮肤：官方原版（点击切到朱砂）"
      : "皮肤：朱砂（点击切到官方原版）";
    btn.setAttribute("aria-label", btn.title);
  }

  function mount() {
    var sub = document.getElementById("sub-nav");
    if (!sub || document.getElementById("skin-toggle-btn")) return;
    var btn = document.createElement("a");
    btn.id = "skin-toggle-btn";
    btn.className = "nav-icon";
    btn.setAttribute("role", "button");
    btn.setAttribute("href", "#");
    btn.innerHTML =
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18 2 2 0 0 0 0-4 2 2 0 0 1 0-4h3a5 5 0 0 0 5-5 5.5 5.5 0 0 0-8-5Z"/><circle cx="7.5" cy="10.5" r="1" fill="currentColor" stroke="none"/><circle cx="12" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="16.5" cy="10.5" r="1" fill="currentColor" stroke="none"/></svg>';
    btn.style.display = "inline-flex";
    btn.style.alignItems = "center";
    btn.addEventListener("click", function (e) {
      e.preventDefault();
      apply(isOfficial() ? "zhusha" : "official", true);
    });
    sub.appendChild(btn);
    updateBtn();
  }

  // URL 预览：?skin=official 或 ?skin=zhusha；落盘后把参数从地址栏清掉
  try {
    var q = new URLSearchParams(location.search).get("skin");
    if (q === "official" || q === "zhusha") {
      apply(q, true);
      history.replaceState(null, "", location.pathname + location.hash);
    }
  } catch (e) {}

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      mount();
      if (isOfficial()) ensureFont();
    });
  } else {
    mount();
    if (isOfficial()) ensureFont();
  }
})();
