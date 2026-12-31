function loadScripts(scripts: HTMLScriptElement[], index: number) {
  if (index < scripts.length) {
    const script = scripts[index];
    const src = script.getAttribute("src");

    const loadScript = (scriptContent?: string) => {
      return new Promise<void>((resolve, reject) => {
        const scriptElement = document.createElement("script");
        if (script.type) {
          scriptElement.type = script.type;
        }
        if (script.src) {
          scriptElement.src = script.src;
          if (script.integrity) {
            scriptElement.integrity = script.integrity;
          }
          if (script.crossOrigin) {
            scriptElement.crossOrigin = script.crossOrigin;
          }
          scriptElement.onload = resolve as any;
          scriptElement.onerror = reject;
        }
        if (scriptContent) {
          scriptElement.text = scriptContent;
        }
        document.head.appendChild(scriptElement);
        if (!script.src) {
          resolve();
        }
      });
    };

    (src ? loadScript() : loadScript(script.text))
      .then(() => loadScripts(scripts, index + 1))
      .catch((error) => {
        console.error(
          `Failed to load script: ${src || "inline script"}`,
          error,
        );
        loadScripts(scripts, index + 1);
      });
  }
}
if (window.Pjax) {
  Pjax.prototype.getElements = function () {
    const i18nLanguages = window.siteConfig.i18n_languages;
    const baseUrl = window.siteConfig.base;
    let basePathname = new URL(baseUrl).pathname;
    if (!basePathname.endsWith("/")) {
      basePathname += "/";
    }
    const currentUrl = window.location.href;
    const currentPathname = new URL(currentUrl).pathname.replace(
      basePathname,
      "",
    );
    const aLinks = document.querySelectorAll("a[href]");
    const pjaxLinks = [];
    for (let i = 0; i < aLinks.length; i++) {
      const aLink = aLinks[i];
      const aLinkHref = aLink.getAttribute("href");
      const isExternal =
        aLink.getAttribute("target") === "_blank" ||
        aLink.getAttribute("rel")?.includes("noopener");
      if (
        isExternal ||
        aLinkHref.startsWith("mailto:") ||
        aLinkHref.startsWith("tel:") ||
        aLinkHref.startsWith("javascript:") ||
        aLinkHref.startsWith("data:") ||
        aLinkHref.startsWith("vbscript:")
      ) {
        continue;
      }
      if (!i18nLanguages) {
        // 多语言功能未打开
        pjaxLinks.push(aLink);
        continue;
      }
      const absoluteUrl = new URL(aLinkHref, currentUrl).href;
      const absolutePathname = new URL(absoluteUrl).pathname.replace(
        basePathname,
        "",
      );
      if (!absolutePathname || !currentPathname) {
        pjaxLinks.push(aLink);
        continue;
      }
      const currentLangIndex = i18nLanguages.findIndex((lang) =>
        currentPathname.startsWith(lang.lang),
      );
      if (currentLangIndex > -1) {
        // 当前属于多语言站点
        const absoluteLangIndex = i18nLanguages.findIndex((lang) =>
          absolutePathname.startsWith(lang.lang),
        );
        if (absoluteLangIndex === currentLangIndex) {
          // 同一语言站点，可以使用 pjax
          pjaxLinks.push(aLink);
        }
      } else {
        // 当前属于默认语言站点
        const absoluteLangIndex = i18nLanguages.findIndex((lang) =>
          absolutePathname.startsWith(lang.lang),
        );
        if (absoluteLangIndex === -1) {
          // 同一语言站点，可以使用 pjax
          pjaxLinks.push(aLink);
        }
      }
    }
    return pjaxLinks;
  };
}
window.Pjax &&
  new window.Pjax({
    selectors: [
      "#header>img",
      "#header>picture",
      "head title",
      // 只替换 title 会让 Pjax 后的 description / OG / canonical 仍是上一页的值，
      // 必须刷新一次才正确（分享卡片、SEO 与浏览器标签信息全错位）。
      // 这些元素每个模板页数量恒为 1，Pjax 的数量校验才不会抛错；
      // keywords 由 head.html 无条件输出（空串也输出），数量恒 1，故可列入。
      // article:* 仅在文章页存在，数量不定，仍不列入。
      'head meta[name="description"]',
      'head meta[name="keywords"]',
      'head meta[property="og:title"]',
      'head meta[property="og:description"]',
      'head meta[property="og:url"]',
      'head meta[property="og:image"]',
      'head meta[property="og:image:width"]',
      'head meta[property="og:image:height"]',
      'head meta[property="og:image:alt"]',
      'head meta[property="og:type"]',
      'head meta[name="twitter:card"]',
      'head meta[name="twitter:image"]',
      'head link[rel="canonical"]',
      // hreflang 由 head.html 恒定输出 3 条（zh-CN / en-US / x-default），
      // 缺译文时对应语言回退自身，数量恒定故可列入。
      'head link[rel="alternate"][hreflang]',
      // 构建版本号：head.html 恒 1 条，供 pjax:success 的 buildId 护栏比较。
      'head meta[name="build"]',
      'head meta[name="robots"]',
      "#header-title",
      "#subtitle-wrap",
      "#main",
      "#content",
      ".sidebar-widget",
      ".sidebar-wrapper",
      ".sidebar-wrapper-container",
      "#mobile-nav",
      "#lazy-script",
      "#i18n-nav",
    ],
    switches: {
      ".sidebar-wrapper-container": function (oldEl, newEl) {
        oldEl.className = newEl.className;
        this.onSwitch();
      },
      "#content": function (oldEl, newEl) {
        // for sidebar change
        oldEl.className = newEl.className;
        this.onSwitch();
      },
      "#header-title": Pjax.switches.outerHTML,
      "#subtitle-wrap": Pjax.switches.outerHTML,
      "#main": function (oldEl, newEl) {
        const scripts = [...newEl.querySelectorAll("script")];
        loadScripts(scripts, 0);
        oldEl.outerHTML = newEl.outerHTML;
        this.onSwitch();
      },
      "#mobile-nav": Pjax.switches.outerHTML,
      "#lazy-script": function (oldEl, newEl) {
        const scripts = [...newEl.querySelectorAll("script")];
        loadScripts(scripts, 0);
        oldEl.innerHTML = newEl.innerHTML;
        this.onSwitch();
      },
    },
    cacheBust: false,
  });

function ensureOptionalCss() {
  const map = (window as any).__reimuOptionalCss as
    | Record<string, string>
    | undefined;
  if (!map) return;
  const need: string[] = [];
  // 与 head.html 的首屏条件保持一致，只看 Pjax 换入的新 DOM
  if (document.querySelector("#main .h-entry.article")) need.push("post");
  if (document.querySelector("#main .search-page")) need.push("search");
  if (document.querySelector("#main .article-entry img")) need.push("photoswipe");
  if (document.querySelector('#main [data-page-math="true"], #main .katex'))
    need.push("katex");
  if (document.querySelector("#main .waline-comment")) need.push("waline");
  if (!need.length) return;

  const existing = new Set(
    Array.from(document.querySelectorAll("link[href]")).map(
      (el) => (el as HTMLLinkElement).href,
    ),
  );
  need.forEach((key) => {
    const href = map[key];
    if (!href) return;
    const abs = new URL(href, location.href).href;
    if (existing.has(abs)) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.dataset.reimuOptionalCss = key;
    document.head.appendChild(link);
    existing.add(abs);
  });
}

window.addEventListener("pjax:success", () => {
  // buildId 护栏：/js/* 已指纹化 immutable，Pjax 换页拿的是新 HTML，
  // 但执行的仍是打开页面时的旧 JS。meta[name=build]（已随 selectors 换成
  // 新页面的值）与 window.__reimuBuildId 不一致即发过版，整页刷新一次
  // 恢复一致；新页面加载后两者必然相等，不会循环刷新。
  const newBuild = document
    .querySelector('head meta[name="build"]')
    ?.getAttribute("content");
  const oldBuild = (window as unknown as { __reimuBuildId?: string })
    .__reimuBuildId;
  if (newBuild && oldBuild && newBuild !== oldBuild) {
    window.location.reload();
    return;
  }
  // 可选 CSS（post / search / photoswipe / katex / waline）不在 Pjax 的 head
  // 替换范围里，换页时按新 DOM 特征补注入；已存在的 href 会跳过，不重复注入。
  ensureOptionalCss();
  _$$("script[data-pjax]").forEach((element) => {
    const {
      textContent,
      parentNode,
      id,
      className,
      type,
      src,
      dataset,
      integrity,
      crossOrigin,
    } = element as HTMLScriptElement;
    const code = textContent || "";
    const script = document.createElement("script");

    id && (script.id = id);
    className && (script.className = className);
    type && (script.type = type);
    dataset.pjax !== undefined && (script.dataset.pjax = "");
    integrity && (script.integrity = integrity);
    crossOrigin && (script.crossOrigin = crossOrigin);

    if (src) {
      script.src = src;
      script.async = false; // Force synchronous loading of peripheral JS
    } else if (code) {
      script.textContent = code;
    }
    parentNode?.replaceChild(script, element);
  });
});
window.addEventListener("pjax:complete", () => {
  _$("#header-nav")?.classList.remove("header-nav-hidden");
  const mode = window.localStorage.getItem("dark_mode");
  document.body.dispatchEvent(
    new CustomEvent("reimu:theme-set", {
      detail: {
        isDark:
          mode === "true" ||
          (mode === "auto" &&
            window.matchMedia("(prefers-color-scheme: dark)").matches),
        mode: mode || "auto",
      },
    })
  );
  // destroy waline
  if (window.walineInstance) {
    window.walineInstance.destroy();
    window.walineInstance = null;
  }
});
window.addEventListener("pjax:send", () => {
  // destroy panZoom
  if (window.__panZoomList) {
    window.__panZoomList.forEach((panZoom) => panZoom.destroy());
    window.__panZoomList = [];
  }
});
if (window.startLoading) window.addEventListener("pjax:send", startLoading!);
if (window.endLoading) window.addEventListener("pjax:complete", endLoading!);
if (window.aosInit) window.addEventListener("pjax:success", aosInit!);

// 新版本 SW 接管后（service_worker.ts 置 __swUpdated）不再自动 reload，
// 但当前页面仍跑旧 JS 实例；若让它继续 Pjax 会把新 HTML 交给旧 JS。
// 在 document 捕获阶段拦住点击，退化为原生整页导航，由新 SW + 新 JS 接管。
document.addEventListener(
  "click",
  (e) => {
    if (!(window as unknown as { __swUpdated?: boolean }).__swUpdated) return;
    const target = e.target as Element | null;
    const a = target?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
    const raw = a.getAttribute("href") || "";
    if (!raw || /^(mailto:|tel:|javascript:|data:|vbscript:|#)/i.test(raw)) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin) return;
    // 同页锚点仍交给原生平滑滚动
    if (
      url.pathname === location.pathname &&
      url.search === location.search &&
      url.hash
    ) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    location.href = a.href;
  },
  true,
);
