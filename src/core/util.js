// Small helpers. No dependencies, no side effects beyond the HS namespace.
(function () {
  const HS = (globalThis.HS = globalThis.HS || {});

  /** Clamp a number into a range. */
  function clamp(n, min, max) {
    if (!Number.isFinite(n)) return min;
    return Math.min(max, Math.max(min, n));
  }

  /** Round to 2 decimals, so 0.1 + 0.2 reads as 0.3. */
  function round2(n) {
    return Math.round(n * 100) / 100;
  }

  function debounce(fn, ms) {
    let t = 0;
    return function debounced() {
      const args = arguments;
      clearTimeout(t);
      t = setTimeout(() => fn.apply(null, args), ms);
    };
  }

  function throttle(fn, ms) {
    let last = 0;
    let timer = 0;
    return function throttled() {
      const now = Date.now();
      const wait = ms - (now - last);
      const args = arguments;
      if (wait <= 0) {
        last = now;
        fn.apply(null, args);
        return;
      }
      if (timer) return;
      timer = setTimeout(() => {
        timer = 0;
        last = Date.now();
        fn.apply(null, args);
      }, wait);
    };
  }

  /** Every error path goes here. It must never throw. */
  function warn(scope, err) {
    try {
      console.warn("[yt-suva]", scope, err && err.message ? err.message : err);
    } catch (_) {
      /* ignore */
    }
  }

  /** Format seconds as 12:31 or 1:02:03. */
  function formatTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad = (n) => (n < 10 ? "0" + n : String(n));
    if (h > 0) return h + ":" + pad(m) + ":" + pad(r);
    return m + ":" + pad(r);
  }

  /** Page kind from a pathname. */
  function pageKind(pathname) {
    const p = pathname || location.pathname;
    if (p === "/" || p === "") return "home";
    if (p.indexOf("/feed/subscriptions") === 0) return "subs";
    if (p.indexOf("/results") === 0) return "search";
    if (p.indexOf("/short") === 0) return "shorts";
    if (p.indexOf("/watch") === 0) return "watch";
    if (p.indexOf("/playlist") === 0) return "playlist";
    if (p.indexOf("/embed/") === 0) return "embed";
    if (p.charAt(0) === "/") return "channel";
    return "other";
  }

  function videoIdFromUrl(href) {
    try {
      const u = new URL(href || location.href);
      if (u.pathname.indexOf("/shorts/") === 0) return u.pathname.split("/")[2] || "";
      return u.searchParams.get("v") || "";
    } catch (_) {
      return "";
    }
  }

  HS.util = { clamp, round2, debounce, throttle, warn, formatTime, pageKind, videoIdFromUrl };
})();
