// 站点搜索弹窗 —— 本地索引模式。
//
// 原版走 Algolia 云端（需 Application ID / Search-Only API Key / indexName）。
// 本站没有 Algolia 账号，改为读构建期生成的 /algolia.json 与 /en/algolia.json
// 做纯前端过滤：零外部请求、零凭证、离线可用。
//
// 安全约定：所有结果节点用 createElement + textContent 拼装，不拼 innerHTML，
// 标题/正文来自文章内容，直接拼 HTML 会留 XSS 口子。

const L = (name: string, fallback: string) => {
  const cfg = (window as any).ALGOLIA_CONFIG && (window as any).ALGOLIA_CONFIG.algolia;
  const labels = (cfg && cfg.labels) || {};
  return labels[name] || fallback;
};

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const appendHighlighted = (parent: Node, text: string, words: string[]) => {
  if (!words.length) {
    parent.appendChild(document.createTextNode(text));
    return;
  }
  const re = new RegExp("(" + words.map(escapeRegExp).join("|") + ")", "gi");
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[0].length === 0) {
      re.lastIndex++;
      continue;
    }
    if (m.index > last) {
      parent.appendChild(document.createTextNode(text.slice(last, m.index)));
    }
    const mark = document.createElement("mark");
    mark.textContent = m[0];
    parent.appendChild(mark);
    last = m.index + m[0].length;
  }
  if (last < text.length) {
    parent.appendChild(document.createTextNode(text.slice(last)));
  }
};

const buildSnippet = (content: string, words: string[]) => {
  const text = (content || "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  const lower = text.toLowerCase();
  let idx = -1;
  words.forEach((w) => {
    const i = lower.indexOf(w.toLowerCase());
    if (i >= 0 && (idx < 0 || i < idx)) idx = i;
  });
  if (idx < 0) return text.slice(0, 100);
  const start = Math.max(0, idx - 40);
  const end = Math.min(text.length, idx + 90);
  return (
    (start > 0 ? "…" : "") +
    text.slice(start, end) +
    (end < text.length ? "…" : "")
  );
};

const algoliaHandler = () => {
  const perPage = (() => {
    const cfg = (window as any).ALGOLIA_CONFIG && (window as any).ALGOLIA_CONFIG.algolia;
    return (cfg && cfg.hits && cfg.hits.per_page) || 10;
  })();

  const dataCache: { [url: string]: any[] | Promise<any[]> } = {};
  let all: any[] = [];
  let currentQuery = "";
  let currentPage = 1;
  let results: any[] = [];
  let loadSeq = 0;

  const localeDataUrl = () =>
    location.pathname === "/en/" || location.pathname.indexOf("/en/") === 0
      ? "/en/algolia.json"
      : "/algolia.json";

  const loadData = (): Promise<any[]> => {
    const url = localeDataUrl();
    const cached = dataCache[url];
    if (Array.isArray(cached)) return Promise.resolve(cached);
    if (cached) return cached as Promise<any[]>;
    const p = fetch(url)
      .then((r) => r.json())
      .then((d) => {
        const arr = Array.isArray(d) ? d : [];
        dataCache[url] = arr;
        return arr;
      })
      .catch(() => {
        dataCache[url] = [];
        return [] as any[];
      });
    dataCache[url] = p;
    return p;
  };

  let input: HTMLInputElement | null = null;
  const ensureInput = (wrap: HTMLElement) => {
    if (input && input.parentNode === wrap) return input;
    input = wrap.querySelector("input");
    if (!input) {
      input = document.createElement("input");
      input.type = "search";
      input.autocomplete = "off";
      input.spellcheck = false;
      input.setAttribute("aria-label", L("input_placeholder", "Search"));
      input.placeholder = L("input_placeholder", "Search");
      wrap.appendChild(input);
      input.addEventListener("input", () => {
        window.clearTimeout((input as any).__t);
        (input as any).__t = window.setTimeout(() => {
          runSearch((input as HTMLInputElement).value, 1);
        }, 120);
      });
    }
    return input;
  };

  const renderStats = (box: HTMLElement, hits: number, ms: number) => {
    box.textContent = "";
    const span = document.createElement("span");
    span.textContent = L("hits_stats", "Found ${hits} results (in ${time} ms)")
      .replace(/\$\{hits\}/g, String(hits))
      .replace(/\$\{time\}/g, String(ms));
    box.appendChild(span);
    box.appendChild(document.createElement("hr"));
  };

  const renderHits = (box: HTMLElement, list: any[], words: string[], q: string) => {
    box.textContent = "";
    if (!list.length) {
      const empty = document.createElement("div");
      empty.id = "reimu-hits-empty";
      empty.textContent = L("hits_empty", "No results found for 「${query}」").replace(
        /\$\{query\}/g,
        q,
      );
      box.appendChild(empty);
      return;
    }
    const frag = document.createDocumentFragment();
    list.forEach((it) => {
      const item = document.createElement("div");
      item.className = "reimu-hit-item";
      const a = document.createElement("a");
      a.className = "reimu-hit-item-link";
      a.href = it.permalink || it.url || "#";
      a.title = it.title || "";
      appendHighlighted(a, it.title || "", words);
      item.appendChild(a);

      const snip = buildSnippet(it.content || "", words);
      if (snip) {
        const p = document.createElement("div");
        p.className = "reimu-hit-snippet";
        appendHighlighted(p, snip, words);
        item.appendChild(p);
      }
      frag.appendChild(item);
    });
    box.appendChild(frag);
  };

  const renderPagination = (box: HTMLElement, hits: number, page: number) => {
    box.textContent = "";
    const totalPages = Math.max(1, Math.ceil(hits / perPage));
    if (totalPages <= 1) return;
    const ul = document.createElement("div");
    ul.className = "pagination";
    const add = (label: string, target: number, cls: string, disabled = false) => {
      const li = document.createElement("div");
      li.className = "pagination-item " + (disabled ? "disabled-item" : "");
      const a = document.createElement("a");
      a.className = "page-number";
      a.textContent = label;
      a.href = "#";
      if (cls === "current") li.classList.add("current");
      if (!disabled) {
        a.addEventListener("click", (e) => {
          e.preventDefault();
          currentPage = target;
          renderAll();
          box.scrollIntoView({ block: "nearest" });
        });
      }
      li.appendChild(a);
      ul.appendChild(li);
    };
    add("«", Math.max(1, page - 1), "", page <= 1);
    for (let i = 1; i <= totalPages; i++) {
      add(String(i), i, i === page ? "current" : "");
    }
    add("»", Math.min(totalPages, page + 1), "", page >= totalPages);
    box.appendChild(ul);
  };

  const renderAll = () => {
    const popup = document.querySelector(".site-search .popup") as HTMLElement | null;
    if (!popup) return;
    const hitsBox = popup.querySelector("#reimu-hits") as HTMLElement | null;
    const statsBox = popup.querySelector("#reimu-stats") as HTMLElement | null;
    const pagerBox = popup.querySelector("#reimu-pagination") as HTMLElement | null;
    if (!hitsBox || !statsBox || !pagerBox) return;
    const q = currentQuery.trim();
    const words = q ? q.toLowerCase().split(/\s+/).filter(Boolean) : [];
    const start = (currentPage - 1) * perPage;
    renderStats(statsBox, results.length, 0);
    renderHits(hitsBox, results.slice(start, start + perPage), words, q);
    renderPagination(pagerBox, results.length, currentPage);
  };

  const runSearch = (raw: string, page: number) => {
    currentQuery = raw;
    currentPage = page;
    const words = raw.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) {
      results = all;
      renderAll();
      return;
    }
    const t0 = performance.now();
    results = all.filter((it) => {
      const hay = ((it.title || "") + " " + (it.content || "")).toLowerCase();
      return words.every((w) => hay.indexOf(w) !== -1);
    });
    const elapsed = Math.max(0, Math.round(performance.now() - t0));
    renderAll();
    const statsBox = document.querySelector(".site-search #reimu-stats") as HTMLElement | null;
    if (statsBox) renderStats(statsBox, results.length, elapsed);
  };

  let closePopup: (() => void) | null = null;

  const openPopup = () => {
    const popup = document.querySelector(".site-search .popup") as HTMLElement | null;
    if (!popup) return;
    const container = document.querySelector("#container") as HTMLElement | null;
    const headerNav = document.querySelector("#header-nav") as HTMLElement | null;
    const mask = document.querySelector("#mask") as HTMLElement | null;
    const scrollWidth = window.innerWidth - document.documentElement.offsetWidth;
    if (container) container.style.marginRight = scrollWidth + "px";
    if (headerNav) headerNav.style.marginRight = scrollWidth + "px";
    popup.classList.add("show");
    if (mask) mask.classList.remove("hide");
    document.body.style.overflow = "hidden";

    const keydownHandler = (e: KeyboardEvent) => {
      const focusables = popup.querySelectorAll("input, [href]");
      const first = focusables[0] as HTMLElement | undefined;
      const last = focusables[focusables.length - 1] as HTMLElement | undefined;
      if (e.key === "Escape") {
        closePopup && closePopup();
      } else if (e.key === "Tab" && focusables.length) {
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last && last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first && first.focus();
        }
      }
    };
    closePopup = () => {
      popup.classList.remove("show");
      if (mask) mask.classList.add("hide");
      if (container) container.style.marginRight = "";
      if (headerNav) headerNav.style.marginRight = "";
      document.body.style.overflow = "";
      document.removeEventListener("keydown", keydownHandler);
      const btn = document.querySelector("#nav-search-btn") as HTMLElement | null;
      btn && btn.focus();
      closePopup = null;
    };
    document.addEventListener("keydown", keydownHandler);

    const wrap = popup.querySelector("#reimu-search-input") as HTMLElement | null;
    if (wrap) {
      const el = ensureInput(wrap);
      window.setTimeout(() => el && el.focus(), 100);
    }

    // locale 可能在 PJAX 后变了：每次打开按当前路径取索引
    const seq = ++loadSeq;
    loadData().then((arr) => {
      if (seq !== loadSeq) return;
      all = arr;
      const el = input && input.parentNode ? input : null;
      runSearch(el ? el.value : "", 1);
    });
  };

  // 事件委托：PJAX 换页后 header 可能重建，绑定在 document 上不失效
  document.addEventListener("click", (e) => {
    const target = e.target as Element | null;
    if (!target) return;
    const trigger = target.closest(".popup-trigger");
    if (trigger) {
      e.stopPropagation();
      e.preventDefault();
      openPopup();
      return;
    }
    const closeBtn = target.closest(".site-search .popup-btn-close");
    if (closeBtn) {
      closePopup && closePopup();
    }
  });
};

if (document.readyState !== "loading") {
  algoliaHandler();
} else {
  document.addEventListener("DOMContentLoaded", algoliaHandler);
}
