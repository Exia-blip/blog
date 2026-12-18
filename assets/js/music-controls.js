/*
 * 音乐播放器扩展控制：播放/暂停 + 倍速。
 *
 * MetingJS 把 APlayer 实例挂在 <meting-js>.aplayer 上，实例 .audio 是真实
 * <audio> 元素。这里不碰 APlayer 内部状态，只用它的公开方法/元素，主题升级不丢。
 * 样式在 assets/css/site.css（.music-extra-*），不写任何内联 style。
 */
(function () {
  "use strict";

  var RATES = [1, 1.25, 1.5, 2, 0.75];
  var KEY = "reimu-music-rate";

  var ICON_PLAY =
    '<svg class="ico-play" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.2v11.6L13 8z"/></svg>';
  var ICON_PAUSE =
    '<svg class="ico-pause" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.2h3.1v11.6H4zm4.9 0H12v11.6H8.9z"/></svg>';

  function readRate() {
    try {
      var v = parseFloat(localStorage.getItem(KEY));
      return RATES.indexOf(v) >= 0 ? v : 1;
    } catch (e) {
      return 1;
    }
  }

  function saveRate(r) {
    try {
      localStorage.setItem(KEY, String(r));
    } catch (e) {
      /* 隐私模式下忽略 */
    }
  }

  function setup(meting) {
    if (meting.__musicCtlDone) return true;
    var ap = meting.aplayer;
    if (!ap || !ap.audio) return false;

    var info = meting.querySelector(".aplayer-info");
    var ctl = meting.querySelector(".aplayer-controller");
    if (!info || !ctl) return false;

    var bar = document.createElement("div");
    bar.className = "music-extra-bar";

    var toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "music-extra-btn music-extra-toggle";
    toggle.innerHTML = ICON_PLAY + ICON_PAUSE;
    toggle.title = "播放 / 暂停";

    var rateBtn = document.createElement("button");
    rateBtn.type = "button";
    rateBtn.className = "music-extra-btn music-extra-rate";
    rateBtn.setAttribute("aria-label", "播放倍速");

    bar.appendChild(toggle);
    bar.appendChild(rateBtn);
    info.insertBefore(bar, ctl);
    meting.__musicCtlDone = true;

    var audio = ap.audio;
    var rate = readRate();

    function applyRate() {
      if (audio.playbackRate !== rate) audio.playbackRate = rate;
      if (audio.defaultPlaybackRate !== rate) audio.defaultPlaybackRate = rate;
    }

    function renderRate() {
      rateBtn.textContent = rate + "x";
      rateBtn.title = "播放倍速 " + rate + "x（点击切换）";
      rateBtn.setAttribute("aria-label", "播放倍速 " + rate + "x，点击切换");
    }

    function syncPlay() {
      var playing = !audio.paused;
      toggle.classList.toggle("is-playing", playing);
      toggle.setAttribute("aria-label", playing ? "暂停" : "播放");
    }

    applyRate();
    renderRate();
    syncPlay();

    audio.addEventListener("play", function () {
      applyRate();
      syncPlay();
    });
    audio.addEventListener("pause", syncPlay);
    audio.addEventListener("loadedmetadata", applyRate);

    toggle.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      try {
        ap.toggle();
      } catch (err) {
        if (audio.paused) audio.play();
        else audio.pause();
      }
      syncPlay();
    });

    rateBtn.addEventListener("click", function (e) {
      e.preventDefault();
      e.stopPropagation();
      rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length];
      saveRate(rate);
      applyRate();
      renderRate();
    });

    return true;
  }

  function scan() {
    var all = document.querySelectorAll("meting-js");
    for (var i = 0; i < all.length; i++) setup(all[i]);
  }

  var timer = null;
  var tries = 0;

  function watch() {
    if (timer) return;
    tries = 0;
    timer = setInterval(function () {
      scan();
      if (++tries >= 60) {
        clearInterval(timer);
        timer = null;
      }
    }, 400);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", watch);
  } else {
    watch();
  }

  // 主题站内跳转走 PJAX，新页面的 <meting-js> 需要重新注入
  window.addEventListener("pjax:success", function () {
    setTimeout(scan, 0);
    watch();
  });
  window.addEventListener("pjax:complete", function () {
    setTimeout(scan, 0);
  });
})();
