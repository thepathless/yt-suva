// Return YouTube Dislike counts. Fetches /votes for the current video and
// puts a compact count span inside every dislike button variant (YouTube
// renders several; only one is visible). Counts: returnyoutubedislike.com.
// Any fetch failure leaves the page untouched and logs nothing: a missing
// count is normal, a broken page is not.
(function () {
  const HS = (globalThis.HS = globalThis.HS || {});
  const U = HS.util;

  const STYLE_ID = "hs-ryd-style";
  const CSS = "dislike-button-view-model button .hs-dislike-count{margin-left:6px}";

  let count = null;
  let countFor = "";
  let timers = [];

  function enabled() {
    const s = HS.store.state();
    if (s["adv.masterPause"]) return false;
    if (!s["ryd.enabled"]) return false;
    return U.pageKind() === "watch";
  }

  function fmt(n) {
    try {
      return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
    } catch (_) {
      return String(n);
    }
  }

  function inject() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  function clearSpans() {
    document.querySelectorAll("[data-hs-dislike]").forEach((s) => s.remove());
  }

  function apply() {
    if (!enabled() || count == null) return;
    inject();
    const css = (HS.selectors.byId["dislike-btn"] || {}).css || "dislike-button-view-model button";
    document.querySelectorAll(css).forEach((btn) => {
      if (btn.querySelector("[data-hs-dislike]")) return;
      const span = document.createElement("span");
      span.setAttribute("data-hs-dislike", "");
      span.className = "hs-dislike-count";
      span.textContent = fmt(count);
      btn.appendChild(span);
    });
  }

  async function load(id) {
    clearSpans();
    timers.forEach(clearTimeout);
    timers = [];
    count = null;
    countFor = id;
    let data = null;
    try {
      const res = await fetch("https://returnyoutubedislikeapi.com/votes?videoId=" + encodeURIComponent(id));
      if (!res.ok) return;
      data = await res.json();
    } catch (_) {
      return;
    }
    if (countFor !== id || !data || data.deleted) return;
    const n = Number(data.dislikes);
    if (!Number.isFinite(n)) return;
    count = n;
    apply();
    // The like row renders after the player: re-apply once it settles.
    timers = [800, 2000].map((ms) => setTimeout(apply, ms));
  }

  function current() {
    return HS.player.videoId || "";
  }

  HS.registry.add({
    id: "dislikes",
    init() {},
    onVideo() {
      const id = current();
      if (!id || !enabled()) {
        clearSpans();
        return;
      }
      if (id !== countFor) load(id);
      else apply();
    },
    onNav() {
      const id = current();
      if (id && enabled() && id !== countFor) load(id);
    },
    onSettings() {
      if (!enabled()) clearSpans();
      else if (count != null) apply();
      else {
        const id = current();
        if (id) load(id);
      }
    },
    destroy() {
      timers.forEach(clearTimeout);
      timers = [];
      clearSpans();
      countFor = "";
      count = null;
    },
  });
})();
