window.throttle = (func: (...args: any[]) => void, limit: number) => {
  let lastFunc: number | undefined, lastRan: number;

  return (...args) => {
    if (!lastRan || Date.now() - lastRan >= limit) {
      func(...args);
      lastRan = Date.now();
    } else {
      clearTimeout(lastFunc);
      lastFunc = setTimeout(
        () => {
          func(...args);
          lastRan = Date.now();
        },
        limit - (Date.now() - lastRan),
      );
    }
  };
};

(function () {
  // A Simple EventListener
  [Element, Document, Window].forEach((target) => {
    target.prototype._addEventListener = target.prototype
      .addEventListener as any;
    target.prototype._removeEventListener = target.prototype
      .removeEventListener as any;
    target.prototype.addEventListener = target.prototype.on = function (
      name: any,
      listener: any,
      options: any,
    ) {
      this.__listeners__ = this.__listeners__ || {};
      this.__listeners__[name] = this.__listeners__[name] || [];

      // Check if the listener is already added
      for (let [l, o] of this.__listeners__[name]) {
        if (l === listener && JSON.stringify(o) === JSON.stringify(options)) {
          return this; // Listener is already added, do nothing
        }
      }
      this.__listeners__[name].push([listener, options]);
      this._addEventListener(name, listener, options);
      return this;
    };
    target.prototype.removeEventListener = target.prototype.off = function (
      name: any,
      listener: any,
      options: any,
    ) {
      if (!this.__listeners__ || !this.__listeners__[name]) {
        return this;
      }
      if (!listener) {
        // remove all event listeners
        this.__listeners__[name].forEach(([listener, options]) => {
          this.removeEventListener(name, listener, options);
        });
        delete this.__listeners__[name];
        return this;
      }
      this._removeEventListener(name, listener, options);
      this.__listeners__[name] = this.__listeners__[name].filter(
        ([l, o]) =>
          l !== listener || JSON.stringify(o) !== JSON.stringify(options),
      );
      if (this.__listeners__[name].length === 0) {
        delete this.__listeners__[name];
      }
      return this;
    };
  });
  // Simple Selector
  window._$ = (selector: string) => document.querySelector(selector);
  window._$$ = (selector: string) => document.querySelectorAll(selector);

  // dark_mode
  const osMode = window.matchMedia("(prefers-color-scheme: dark)").matches;
  function setTheme(config: string) {
    const isAuto = config === "auto";
    const isDark = config === "true" || (isAuto && osMode);

    if (isDark) {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    localStorage.setItem("dark_mode", config);

    if (themeButton) {
      themeButton.id = `nav-${
        config === "true"
          ? "moon"
          : config === "false"
            ? "sun"
            : "circle-half-stroke"
      }-btn`;
    }

    document.body.dispatchEvent(
      new CustomEvent("reimu:theme-set", {
        detail: { isDark, mode: config },
      })
    );
  }

  const dmConfig = (window as any).siteConfig?.dark_mode || {};
  let themeButton: HTMLElement | null = null;

  if (dmConfig.button !== false) {
    themeButton = document.createElement("a");
    themeButton.className = "nav-icon dark-mode-btn";
    _$("#sub-nav")?.append(themeButton);

    themeButton.addEventListener(
      "click",
      throttle(() => {
        // 仅手动切换明暗时允许颜色过渡，首屏与换页不做渐变
        document.documentElement.classList.add("theme-transition");
        window.setTimeout(() => {
          document.documentElement.classList.remove("theme-transition");
        }, 260);
        const modes = ["auto", "false", "true"];
        const nextMode =
          modes[(modes.indexOf(localStorage.getItem("dark_mode")) + 1) % 3];
        setTheme(nextMode);
      }, 1000),
    );
  }

  const savedMode =
    localStorage.getItem("dark_mode") ||
    document.documentElement.getAttribute("data-theme-mode") ||
    "auto";
  setTheme(savedMode);

  let oldScrollTop = 0;
  document.addEventListener("scroll", () => {
    let scrollTop =
      document.documentElement.scrollTop || document.body.scrollTop;
    const diffY = scrollTop - oldScrollTop;
    window.diffY = diffY;
    oldScrollTop = scrollTop;
    if (diffY < 0) {
      _$("#header-nav")?.classList.remove("header-nav-hidden");
    } else {
      _$("#header-nav")?.classList.add("header-nav-hidden");
    }
  });

  if (window.Pace) {
    Pace.on("done", () => {
      Pace.sources[0].elements = [];
    });
  }

  // generateScheme
  if (window.materialTheme) {
    const extractor = new materialTheme.ColorThemeExtractor({
      needTransition: false,
    });

    const PALETTE_CACHE_KEY = "reimu-palette-cache-v1";
    const FALLBACK = { light: "#be0d1b", dark: "#ffb3ac" };
    const SCHEME_TIMEOUT = 450;
    let activeToken = 0;
    let currentLight = FALLBACK.light;
    let currentDark = FALLBACK.dark;

    const resetReady = () => {
      window.__reimuThemeReady = new Promise<void>((resolve) => {
        window.__reimuThemeResolve = resolve;
      });
    };
    const resolveReady = () => {
      window.__reimuThemeResolve?.();
      window.__reimuThemeResolve = undefined;
    };

    const readCache = (): Record<string, { light: string; dark: string }> => {
      try {
        return JSON.parse(sessionStorage.getItem(PALETTE_CACHE_KEY) || "{}");
      } catch {
        return {};
      }
    };
    const writeCache = (
      key: string,
      value: { light: string; dark: string },
    ) => {
      try {
        const cache = readCache();
        cache[key] = value;
        const keys = Object.keys(cache);
        if (keys.length > 24) {
          delete cache[keys[0]];
        }
        sessionStorage.setItem(PALETTE_CACHE_KEY, JSON.stringify(cache));
      } catch {
        // sessionStorage 不可用（隐私模式等）时静默跳过缓存
      }
    };
    const getImageKey = (img: HTMLImageElement) => {
      try {
        const url = new URL(img.currentSrc || img.src, location.href);
        return url.pathname + url.search;
      } catch {
        return img.src;
      }
    };

    function appendStylesheet() {
      const existingStyle = _$("#reimu-generated-theme-style");
      if (existingStyle) {
        return;
      }
      const css = `
    :root {
      --red-0: var(--md-sys-color-primary-light);
      --red-1: color-mix(in srgb, var(--md-sys-color-primary-light) 90%, white);
      --red-2: color-mix(in srgb, var(--md-sys-color-primary-light) 75%, white);
      --red-3: color-mix(in srgb, var(--md-sys-color-primary-light) 55%, white);
      --red-4: color-mix(in srgb, var(--md-sys-color-primary-light) 40%, white);
      --red-5: color-mix(in srgb, var(--md-sys-color-primary-light) 15%, white);
      --red-5-5: color-mix(in srgb, var(--md-sys-color-primary-light) 10%, white);
      --red-6: color-mix(in srgb, var(--md-sys-color-primary-light) 5%, white);
    
      --color-border: var(--red-3);
      --color-link: var(--red-1);
      --color-meta-shadow: var(--red-6);
      --color-h2-after: var(--red-1);
      --color-red-6-shadow: var(--red-2);
      --color-red-3-shadow: var(--red-3);
    }
    
    [data-theme="dark"]:root {
      --red-0: var(--red-1);
      --red-1: color-mix(in srgb, var(--md-sys-color-primary-dark) 90%, white);
      --red-2: color-mix(in srgb, var(--md-sys-color-primary-dark) 80%, white);
      --red-3: color-mix(in srgb, var(--md-sys-color-primary-dark) 75%, white);
      --red-4: color-mix(in srgb, var(--md-sys-color-primary-dark) 30%, transparent);
      --red-5: color-mix(in srgb, var(--md-sys-color-primary-dark) 20%, transparent);
      --red-5-5: color-mix(in srgb, var(--md-sys-color-primary-dark) 10%, transparent);
      --red-6: color-mix(in srgb, var(--md-sys-color-primary-dark) 5%, transparent);
      
      --color-border: var(--red-5);
    }
    `;

      const style = document.createElement("style");
      style.id = "reimu-generated-theme-style";
      style.textContent = css;
      document.head.appendChild(style);
    }

    const updateMetaThemeColor = () => {
      let meta = document.querySelector<HTMLMetaElement>(
        'meta[name="theme-color"]',
      );
      if (!meta) {
        meta = document.createElement("meta");
        meta.name = "theme-color";
        document.head.appendChild(meta);
      }
      meta.content = document.documentElement.hasAttribute("data-theme")
        ? currentDark
        : currentLight;
    };

    const applyColors = (light: string, dark: string, animate = false) => {
      currentLight = light;
      currentDark = dark;
      if (animate) {
        document.documentElement.classList.add("theme-color-late");
        window.setTimeout(() => {
          document.documentElement.classList.remove("theme-color-late");
        }, 300);
      }
      document.documentElement.style.setProperty(
        "--md-sys-color-primary-light",
        light,
      );
      document.documentElement.style.setProperty(
        "--md-sys-color-primary-dark",
        dark,
      );
      appendStylesheet();
      updateMetaThemeColor();
    };

    const extractScheme = async (img: HTMLImageElement) => {
      const key = getImageKey(img);
      const cached = readCache()[key];
      if (cached?.light && cached?.dark) {
        return cached;
      }
      // 取色前先缩到 64px 小图，避免直接读整张大图
      const size = 64;
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("canvas 2d context unavailable");
      }
      ctx.drawImage(img, 0, 0, size, size);
      Object.defineProperty(canvas, "naturalWidth", { value: size });
      Object.defineProperty(canvas, "naturalHeight", { value: size });
      const scheme = await extractor.generateThemeSchemeFromImage(canvas);
      const result = {
        light: extractor.hexFromArgb(scheme.schemes.light.props.primary),
        dark: extractor.hexFromArgb(scheme.schemes.dark.props.primary),
      };
      writeCache(key, result);
      return result;
    };

    document.body.addEventListener("reimu:theme-set", updateMetaThemeColor);

    window.generateSchemeHandler = () => {
      const token = ++activeToken;
      resetReady();
      const isCurrent = () => token === activeToken;

      const finishWithFallback = (resolvedAlready: boolean) => {
        if (!isCurrent()) return;
        applyColors(FALLBACK.light, FALLBACK.dark, resolvedAlready);
        resolveReady();
      };

      if (window.bannerElement?.src) {
        const img = window.bannerElement;
        const start = () => {
          if (!isCurrent()) return;
          let settled = false;
          const timer = window.setTimeout(() => {
            if (settled || !isCurrent()) return;
            settled = true;
            applyColors(FALLBACK.light, FALLBACK.dark);
            resolveReady();
          }, SCHEME_TIMEOUT);

          extractScheme(img)
            .then((colors) => {
              window.clearTimeout(timer);
              if (!isCurrent()) return;
              // 超时后结果才到：用短暂过渡接上，避免二次跳色
              applyColors(colors.light, colors.dark, settled);
              settled = true;
              resolveReady();
            })
            .catch(() => {
              window.clearTimeout(timer);
              if (!isCurrent()) return;
              if (!settled) {
                settled = true;
                applyColors(FALLBACK.light, FALLBACK.dark);
                resolveReady();
              }
            });
        };

        if (img.complete && img.naturalWidth) {
          start();
        } else {
          img.addEventListener("load", start, { once: true });
          img.addEventListener(
            "error",
            () => {
              if (!isCurrent()) return;
              applyColors(FALLBACK.light, FALLBACK.dark);
              resolveReady();
            },
            { once: true },
          );
        }
      } else if (window.bannerElement?.style.background) {
        const rgba = window.bannerElement.style.background.match(/\d+/g);
        if (rgba) {
          try {
            const scheme = extractor.generateThemeScheme({
              r: parseInt(rgba[0]),
              g: parseInt(rgba[1]),
              b: parseInt(rgba[2]),
            });
            applyColors(
              extractor.hexFromArgb(scheme.schemes.light.props.primary),
              extractor.hexFromArgb(scheme.schemes.dark.props.primary),
            );
          } catch {
            applyColors(FALLBACK.light, FALLBACK.dark);
          }
        }
        resolveReady();
      } else {
        finishWithFallback(false);
      }
    };
  }
})();

window.safeImport = async (url: string, integrity?: string) => {
  if (!integrity) {
    return import(url);
  }
  const response = await fetch(url);
  const moduleContent = await response.text();

  const actualHash = await crypto.subtle.digest(
    "SHA-384",
    new TextEncoder().encode(moduleContent),
  );
  const hashBase64 =
    "sha384-" + btoa(String.fromCharCode(...new Uint8Array(actualHash)));

  if (hashBase64 !== integrity) {
    throw new Error(`Integrity check failed for ${url}`);
  }

  const blob = new Blob([moduleContent], { type: "application/javascript" });
  const blobUrl = URL.createObjectURL(blob);
  const module = await import(blobUrl);
  URL.revokeObjectURL(blobUrl);

  return module;
};
