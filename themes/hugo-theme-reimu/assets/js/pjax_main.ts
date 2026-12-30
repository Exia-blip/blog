var getRealPath = (pathname = window.location.pathname, desc = false) => {
  const names = pathname.split("/").filter((name) => {
    name = name.trim();
    return name.length > 0 && name !== "/" && name !== "index.html";
  });
  if (desc) {
    return names[0] || "/";
  } else {
    return names[names.length - 1] || "/";
  }
};

var scrollIntoViewAndWait = (element: HTMLElement) => {
  return new Promise<void>((resolve) => {
    if ("onscrollend" in window) {
      document.addEventListener("scrollend", resolve as any, { once: true });
      element.scrollIntoView({
        behavior: "smooth",
        block: "center",
        inline: "center",
      });
    } else {
      element.scrollIntoView({ block: "center", inline: "center" });
      resolve();
    }
  });
};

var scrollToHashTarget = (hash = window.location.hash) => {
  if (!hash || hash === "#") return;

  let targetId = hash.slice(1);
  try {
    targetId = decodeURIComponent(targetId);
  } catch (error) {
    console.warn(`[anchor] invalid hash "${hash}"`, error);
  }

  if (!targetId) return;

  const target = document.getElementById(targetId);
  if (!target) return;

  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  target.scrollIntoView({
    behavior: reduceMotion ? "auto" : "smooth",
    block: "center",
  });
};

requestAnimationFrame(() => {
  scrollToHashTarget();
});

// anchor
_$$(
  ".article-entry h1>a.header-anchor, .article-entry h2>a.header-anchor, .article-entry h3>a.header-anchor, .article-entry h4>a.header-anchor, .article-entry h5>a.header-anchor, .article-entry h6>a.header-anchor",
).forEach((element) => {
  if (window.siteConfig.icon_font) {
    element.innerHTML = window.siteConfig.anchor_icon
      ? `&#x${window.siteConfig.anchor_icon};`
      : window.siteConfig.anchor_icon === false
        ? ""
        : "&#xe635;";
  } else {
    element.innerHTML = window.siteConfig.anchor_icon
      ? `&#x${window.siteConfig.anchor_icon};`
      : window.siteConfig.anchor_icon === false
        ? ""
        : "&#xf292;";
  }
});

// lightbox
(_$$(".article-entry img") as unknown as HTMLImageElement[]).forEach(
  (element) => {
    if (
      element.parentElement?.classList.contains("friend-icon") ||
      element.parentElement?.tagName === "A" ||
      element.classList.contains("no-lightbox")
    )
      return;
    const a = document.createElement("a");
    a.href ? (a.href = element.src) : a.setAttribute("href", element.src);
    a.dataset.pswpWidth = element.naturalWidth as any;
    a.dataset.pswpHeight = element.naturalHeight as any;
    a.target = "_blank";
    a.classList.add("article-gallery-item");
    element.parentNode?.insertBefore(a, element);
    element.parentNode?.removeChild(element);
    a.appendChild(element);
  },
);

// table wrap
_$$(".article-entry table").forEach((element) => {
  if (element.closest("div.highlight")) return;
  const wrapper = document.createElement("div");
  wrapper.classList.add("table-wrapper");
  element.parentNode?.insertBefore(wrapper, element);
  element.parentNode?.removeChild(element);
  wrapper.appendChild(element);
});

// Mobile nav
var isMobileNavAnim = false;

_$("#main-nav-toggle")
  ?.off("click")
  .on("click", () => {
    if (isMobileNavAnim) return;
    isMobileNavAnim = true;
    document.body.classList.toggle("mobile-nav-on");
    _$("#mask").classList.remove("hide");
    setTimeout(() => {
      isMobileNavAnim = false;
    }, 300);
  });

_$("#mask")
  ?.off("click")
  .on("click", () => {
    if (isMobileNavAnim || !document.body.classList.contains("mobile-nav-on"))
      return;
    document.body.classList.remove("mobile-nav-on");
    _$("#mask").classList.add("hide");
  });

_$$(".sidebar-toc-btn").forEach((element) => {
  element.off("click").on("click", function () {
    if (this.classList.contains("current")) return;
    _$$(".sidebar-toc-btn").forEach((element) =>
      element.classList.add("current"),
    );
    _$$(".sidebar-common-btn").forEach((element) =>
      element.classList.remove("current"),
    );
    _$$(".sidebar-toc-sidebar").forEach((element) =>
      element.classList.remove("hidden"),
    );
    _$$(".sidebar-common-sidebar").forEach((element) =>
      element.classList.add("hidden"),
    );
  });
});

_$$(".sidebar-common-btn").forEach((element) => {
  element.off("click").on("click", function () {
    if (this.classList.contains("current")) return;
    _$$(".sidebar-common-btn").forEach((element) =>
      element.classList.add("current"),
    );
    _$$(".sidebar-toc-btn").forEach((element) =>
      element.classList.remove("current"),
    );
    _$$(".sidebar-common-sidebar").forEach((element) =>
      element.classList.remove("hidden"),
    );
    _$$(".sidebar-toc-sidebar").forEach((element) =>
      element.classList.add("hidden"),
    );
  });
});

(() => {
  const rootRealPath = getRealPath(window.location.pathname);
  _$$(".sidebar-menu-link-wrap").forEach((link) => {
    let linkPath = link.querySelector("a")?.getAttribute("href");
    if (linkPath && getRealPath(linkPath) === rootRealPath) {
      link.classList.add("link-active");
    }
  });
})();

// lazyload
(_$$(".article-entry img") as unknown as HTMLImageElement[]).forEach(
  (element) => {
    if (element.classList.contains("lazyload")) return;
    element.classList.add("lazyload");
    element.setAttribute("data-src", element.src);
    element.setAttribute("data-sizes", "auto");
    element.removeAttribute("src");
  },
);

// to top
var sidebarTop = _$(".sidebar-top");
if (sidebarTop) {
  sidebarTop.style.transition = "opacity 1s";
  sidebarTop.off("click").on("click", () => {
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  });
  if (document.documentElement.scrollTop < 10) {
    sidebarTop.style.opacity = "0";
  }
}

var __sidebarTopScrollHandler;

if (__sidebarTopScrollHandler) {
  window.off("scroll", __sidebarTopScrollHandler);
}

__sidebarTopScrollHandler = () => {
  const sidebarTop = _$(".sidebar-top")!;
  if (document.documentElement.scrollTop < 10) {
    sidebarTop.style.opacity = "0";
  } else {
    sidebarTop.style.opacity = "1";
  }
};

window.on("scroll", __sidebarTopScrollHandler);

// toc
_$$("#mobile-nav #TableOfContents li").forEach((element) => {
  element.off("click").on("click", () => {
    if (isMobileNavAnim || !document.body.classList.contains("mobile-nav-on"))
      return;
    document.body.classList.remove("mobile-nav-on");
    _$("#mask").classList.add("hide");
  });
});

_$$("#mobile-nav .sidebar-menu-link-dummy").forEach((element) => {
  element.off("click").on("click", () => {
    if (isMobileNavAnim || !document.body.classList.contains("mobile-nav-on"))
      return;
    setTimeout(() => {
      document.body.classList.remove("mobile-nav-on");
      _$("#mask").classList.add("hide");
    }, 200);
  });
});

// ---------------------------------------------------------------------------
// 阅读体验：顶部阅读进度条 + 目录滚动高亮（桌面侧栏与移动抽屉共用一份状态）
//
// pjax_main.js 带 data-pjax，每次 Pjax 换页都会被 pjax.ts 重放，所以把上一次的
// 监听器 / 进度条 / 定时器统一收在 window.__reimuReadingCleanup 里，重放前先彻底
// 清理，避免旧的 scroll 回调操作新页面的目录，也避免进度条重复创建。
// ---------------------------------------------------------------------------
function readingInit() {
  const prevCleanup = (window as any).__reimuReadingCleanup;
  if (typeof prevCleanup === "function") {
    try {
      prevCleanup();
    } catch {
      /* 忽略旧实例清理异常，不能挡住新页面初始化 */
    }
  }
  (window as any).__reimuReadingCleanup = null;

  const articleEntry = document.querySelector(
    '.e-content.article-entry[itemprop="articleBody"]',
  ) as HTMLElement | null;
  if (!articleEntry) return;

  const cleanups: (() => void)[] = [];
  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  // ---- 1. 顶部阅读进度条 ------------------------------------------------
  // 起点：正文顶部贴到视口顶部；终点：正文底部贴到视口底部。
  // 正文比视口还短时退回整页滚动进度，避免 0/0。
  const bar = document.createElement("div");
  bar.className = "reading-progress";
  bar.setAttribute("aria-hidden", "true");
  bar.innerHTML = '<span class="reading-progress-bar"></span>';
  document.body.appendChild(bar);
  const barInner = bar.firstElementChild as HTMLElement | null;
  cleanups.push(() => bar.remove());

  const updateProgress = () => {
    if (!barInner) return;
    const viewport =
      window.innerHeight || document.documentElement.clientHeight;
    const entryTop =
      articleEntry.getBoundingClientRect().top + window.scrollY;
    const range = articleEntry.offsetHeight - viewport;
    let progress: number;
    if (range <= 1) {
      const docRange = document.documentElement.scrollHeight - viewport;
      progress = docRange > 0 ? window.scrollY / docRange : 1;
    } else {
      progress = (window.scrollY - entryTop) / range;
    }
    progress = Math.max(0, Math.min(1, progress));
    barInner.style.transform = `scaleX(${progress})`;
  };

  // ---- 2. 目录滚动高亮 --------------------------------------------------
  // 桌面 #sidebar 与移动 #mobile-nav 各有一份相同目录，高亮时同步两边。
  const wrappers = Array.from(
    document.querySelectorAll(".sidebar-toc-wrapper"),
  ) as HTMLElement[];

  const decodeId = (href: string | null) => {
    if (!href || !href.startsWith("#")) return "";
    try {
      return decodeURIComponent(href.slice(1));
    } catch {
      return href.slice(1);
    }
  };

  const seen = new Set<string>();
  const headings: HTMLElement[] = [];
  wrappers.forEach((wrapper) => {
    wrapper
      .querySelectorAll<HTMLAnchorElement>('a[href^="#"]')
      .forEach((link) => {
        const id = decodeId(link.getAttribute("href"));
        if (!id || seen.has(id)) return;
        const heading = document.getElementById(id);
        if (!heading || !articleEntry.contains(heading)) return;
        seen.add(id);
        headings.push(heading);
      });
  });
  // 按正文中的先后顺序排一遍，目录顺序异常时也不会误判当前小节
  headings.sort((a, b) => {
    if (a === b) return 0;
    return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
      ? -1
      : 1;
  });

  // 标题越过视口上方这个阈值就算进入该小节；避开头部的固定导航
  const activeOffset = () => {
    const viewport = window.innerHeight || 0;
    return Math.max(96, Math.min(viewport * 0.25, 200));
  };

  let activeId: string | null = null;
  let lockedId: string | null = null;
  let lockTimer: number | undefined;

  const setActive = (id: string | null, force = false) => {
    if (!force && id === activeId) return;
    activeId = id;
    wrappers.forEach((wrapper) => {
      wrapper
        .querySelectorAll("li")
        .forEach((li) => li.classList.remove("active", "current"));
    });
    headings.forEach((heading) => heading.classList.remove("active"));
    if (!id) return;
    headings.find((heading) => heading.id === id)?.classList.add("active");
    wrappers.forEach((wrapper) => {
      wrapper
        .querySelectorAll<HTMLAnchorElement>('a[href^="#"]')
        .forEach((link) => {
          if (decodeId(link.getAttribute("href")) !== id) return;
          const li = link.closest("li");
          if (!li) return;
          li.classList.add("current");
          let parent = li.parentElement;
          while (parent && parent !== wrapper) {
            if (parent.tagName === "LI") parent.classList.add("active");
            parent = parent.parentElement;
          }
        });
      // 目录比视口高时，把当前项滚到目录容器中间（只滚内部容器，不动页面）
      const current = wrapper.querySelector("li.current") as HTMLElement | null;
      if (!current || wrapper.clientHeight === 0) return;
      if (wrapper.scrollHeight <= wrapper.clientHeight + 4) return;
      const wrapRect = wrapper.getBoundingClientRect();
      const curRect = current.getBoundingClientRect();
      if (curRect.top < wrapRect.top + 8 || curRect.bottom > wrapRect.bottom - 8) {
        wrapper.scrollTo({
          top:
            wrapper.scrollTop +
            (curRect.top - wrapRect.top) -
            wrapper.clientHeight / 2 +
            curRect.height / 2,
          behavior: reduceMotion ? "auto" : "smooth",
        });
      }
    });
  };

  const computeActiveId = () => {
    if (!headings.length) return null;
    const threshold = activeOffset();
    let current = headings[0].id;
    for (const heading of headings) {
      if (heading.getBoundingClientRect().top <= threshold) {
        current = heading.id;
      } else {
        break;
      }
    }
    const doc = document.documentElement;
    if (window.innerHeight + window.scrollY >= doc.scrollHeight - 2) {
      current = headings[headings.length - 1].id;
    }
    return current;
  };

  let rafId = 0;
  const tick = () => {
    rafId = 0;
    updateProgress();
    // 点击目录后的平滑滚动期间锁定目标项，不被中途经过的标题抢走高亮
    if (lockedId) return;
    setActive(computeActiveId());
  };
  const requestTick = () => {
    if (rafId) return;
    rafId = requestAnimationFrame(tick);
  };

  const clearLockTimer = () => {
    if (lockTimer !== undefined) {
      window.clearTimeout(lockTimer);
      lockTimer = undefined;
    }
  };
  const lockTo = (id: string, duration = 1200) => {
    lockedId = id;
    setActive(id, true);
    clearLockTimer();
    lockTimer = window.setTimeout(() => {
      lockTimer = undefined;
      lockedId = null;
    }, duration);
  };
  const onScrollEnd = () => {
    if (!lockedId) return;
    // 平滑滚动结束后只解锁，不立刻重算：保留点击项的选中态直到用户再次滚动
    clearLockTimer();
    lockedId = null;
  };

  const scrollToHeading = (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    const top =
      target.getBoundingClientRect().top + window.scrollY - activeOffset() + 12;
    if (headings.some((heading) => heading.id === id)) {
      lockTo(id);
    }
    window.scrollTo({
      top: Math.max(0, top),
      behavior: reduceMotion ? "auto" : "smooth",
    });
  };

  const replaceHash = (id: string) => {
    const hash = "#" + encodeURIComponent(id);
    if (location.hash === hash) return;
    try {
      history.replaceState(history.state, "", hash);
    } catch {
      /* 某些环境（如 file://）不允许改地址，忽略即可 */
    }
  };

  // 目录链接：拦截原生跳转，带偏移量平滑滚动并同步 hash
  wrappers.forEach((wrapper) => {
    wrapper
      .querySelectorAll<HTMLAnchorElement>('a[href^="#"]')
      .forEach((link) => {
        link.off("click").on("click", (event: Event) => {
          event.preventDefault();
          const id = decodeId(link.getAttribute("href"));
          if (!id) return;
          scrollToHeading(id);
          replaceHash(id);
        });
      });
  });

  // 标题旁的锚点图标：同样走带偏移的滚动，并联动目录高亮
  articleEntry
    .querySelectorAll<HTMLAnchorElement>("a.header-anchor")
    .forEach((link) => {
      link.off("click").on("click", (event: Event) => {
        const heading = link.closest(
          "h1,h2,h3,h4,h5,h6",
        ) as HTMLElement | null;
        if (!heading || !heading.id) return;
        event.preventDefault();
        scrollToHeading(heading.id);
        replaceHash(heading.id);
      });
    });

  updateProgress();
  setActive(computeActiveId(), true);

  window.addEventListener("scroll", requestTick, { passive: true });
  window.addEventListener("resize", requestTick, { passive: true });
  if ("onscrollend" in window) {
    window.addEventListener("scrollend", onScrollEnd, { passive: true });
  }
  cleanups.push(() => {
    window.removeEventListener("scroll", requestTick);
    window.removeEventListener("resize", requestTick);
    if ("onscrollend" in window) {
      window.removeEventListener("scrollend", onScrollEnd);
    }
    if (rafId) cancelAnimationFrame(rafId);
    clearLockTimer();
  });
  (window as any).__reimuReadingCleanup = () => {
    cleanups.forEach((fn) => fn());
  };
}

readingInit();

_$(".sponsor-button")
  ?.off("click")
  .on("click", () => {
    _$(".sponsor-button")?.classList.toggle("active");
    _$(".sponsor-tip")?.classList.toggle("active");
    _$(".sponsor-qr")?.classList.toggle("active");
  });

var shareWeixinHandler: (e: any) => void;
if (shareWeixinHandler) {
  document.off("click", shareWeixinHandler);
}
shareWeixinHandler = (e) => {
  if (e.target.closest(".share-icon.icon-weixin")) return;
  const sw = _$("#share-weixin") as HTMLElement | null;
  if (sw && sw.classList.contains("active")) {
    sw.classList.remove("active");
    sw.addEventListener(
      "transitionend",
      function handler() {
        sw.style.display = "none";
        sw.removeEventListener("transitionend", handler);
      },
      { once: true },
    );
  }
};
document.on("click", shareWeixinHandler);

_$(".share-icon.icon-weixin")
  ?.off("click")
  .on("click", function (e) {
    const iconPosition = this.getBoundingClientRect();
    const shareWeixin = this.querySelector("#share-weixin");

    if (iconPosition.x - 148 < 0) {
      shareWeixin.style.left = `-${iconPosition.x - 10}px`;
    } else if (iconPosition.x + 172 > window.innerWidth) {
      shareWeixin.style.left = `-${310 - window.innerWidth + iconPosition.x}px`;
    } else {
      shareWeixin.style.left = "-138px";
    }
    if (e.target === this) {
      const el = shareWeixin as HTMLElement;
      if (!el) return;
      if (!el.classList.contains("active")) {
        el.style.display = "block";
        requestAnimationFrame(() => {
          el.classList.add("active");
        });
      } else {
        el.classList.remove("active");
        const onEnd = (ev: TransitionEvent) => {
          if (ev.propertyName === "opacity") {
            el.style.display = "none";
            el.removeEventListener("transitionend", onEnd as any);
          }
        };
        el.addEventListener("transitionend", onEnd as any);
      }
    }
    // if contains img return
    if (_$(".share-weixin-canvas").children.length) {
      return;
    }
    const { cover, description, title, author } = window.REIMU_POST;
    (_$("#share-weixin-banner") as HTMLImageElement).src = cover;
    _$("#share-weixin-title").innerText = title;
    _$("#share-weixin-desc").innerText = description.replace(/\s/g, " ");
    _$("#share-weixin-author").innerText = "By: " + author;
    QRCode.toDataURL(window.REIMU_POST.url, function (error, dataUrl) {
      if (error) {
        console.error(error);
        return;
      }
      (_$("#share-weixin-qr") as HTMLImageElement).src = dataUrl;
      snapdom
        .toPng(_$(".share-weixin-dom"))
        .then((img) => {
          _$(".share-weixin-canvas").appendChild(img);
        })
        .catch(() => {
          // we assume that the error is caused by the browser's security policy
          // so we will remove the banner and try again
          _$("#share-weixin-banner").remove();
          snapdom
            .toPng(_$(".share-weixin-dom"))
            .then((img) => {
              _$(".share-weixin-canvas").appendChild(img);
            })
            .catch(() => {
              console.error("Failed to generate weixin share image.");
            });
        });
    });
  });

const imgElement = _$("#header > img") as HTMLImageElement;
if (imgElement.src || imgElement.style.background) {
  window.bannerElement = imgElement;
} else {
  window.bannerElement = _$("#header > picture img") as HTMLImageElement;
}

window.generateSchemeHandler?.();

// KaTeX tag overflow
var __katexTagOverflowHandler: (() => void) | undefined;

if (__katexTagOverflowHandler) {
  window.removeEventListener("resize", __katexTagOverflowHandler);
}

// https://github.com/KaTeX/KaTeX/issues/1983
__katexTagOverflowHandler = () => {
  _$$(".katex-display").forEach((elem) => {
    const ts = elem.querySelectorAll(".tag");
    const eqns = elem.querySelectorAll(".base");
    if (ts.length === 0 || eqns.length === 0) return;
    const t = ts[0] as HTMLElement;
    const lastEqn = eqns[eqns.length - 1] as HTMLElement;
    const firstEqn = eqns[0] as HTMLElement;
    if (lastEqn.getBoundingClientRect().right > t.getBoundingClientRect().left) {
      t.classList.add("tag-overflowed");
    } else if (firstEqn.getBoundingClientRect().left - elem.getBoundingClientRect().left >= t.offsetWidth / 2) {
      t.classList.remove("tag-overflowed");
    }
  });
};

window.addEventListener("resize", __katexTagOverflowHandler);
window.katexTagOverflowHandler = __katexTagOverflowHandler;
