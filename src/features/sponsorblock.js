// SponsorBlock skipping. Fetches segments for the current video (hashed
// k-anonymity endpoint, so the server never sees the exact id), seeks past
// them, and draws colored marks on the pill's progress line. Data:
// SponsorBlock, CC BY-NC-SA 3.0 (wiki.sponsor.ajay.app/w/API_Docs).
// Submission/voting is out of scope and against the API terms.
(function () {
  const HS = (globalThis.HS = globalThis.HS || {});
  const U = HS.util;

  const CATS = ["sponsor", "selfpromo", "interaction", "intro", "outro"];
  const LABELS = { sponsor: "sponsor", selfpromo: "self-promo", interaction: "interaction", intro: "intro", outro: "outro" };

  let boundVideo = null;
  let segments = [];
  let segVideoId = "";
  let skipped = new Set();
  let fetchSeq = 0;

  function enabled() {
    const s = HS.store.state();
    if (s["adv.masterPause"]) return false;
    if (!s["sb.enabled"]) return false;
    return U.pageKind() === "watch";
  }

  function marks(list, duration) {
    if (HS.hud && HS.hud.setSbSegments) HS.hud.setSbSegments(list, duration);
  }

  async function prefixOf(id) {
    try {
      const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 5);
    } catch (_) {
      return null;
    }
  }

  async function fetchSegments(id) {
    const cats = encodeURIComponent(JSON.stringify(CATS));
    const p = await prefixOf(id);
    const url = p
      ? "https://sponsor.ajay.app/api/skipSegments/" + p + "?categories=" + cats
      : "https://sponsor.ajay.app/api/skipSegments?videoID=" + encodeURIComponent(id) + "&categories=" + cats;
    const res = await fetch(url);
    if (res.status === 404) return [];
    if (!res.ok) throw new Error("sponsorblock fetch " + res.status);
    const data = await res.json();
    let list = [];
    if (Array.isArray(data) && data.length && Array.isArray(data[0].segments)) {
      const hit = data.find((e) => e && e.videoID === id);
      list = hit ? hit.segments : [];
    } else if (Array.isArray(data)) {
      list = data;
    }
    return list
      .filter((s) => s && Array.isArray(s.segment) && s.segment.length === 2 && CATS.includes(s.category) && (s.actionType || "skip") === "skip")
      .map((s) => ({ uuid: s.UUID || "", start: Number(s.segment[0]) || 0, end: Number(s.segment[1]) || 0, category: s.category }))
      .filter((s) => s.end > s.start);
  }

  function bindVideo() {
    const v = HS.player.video();
    if (!v || v === boundVideo) return;
    boundVideo = v;
    v.addEventListener("timeupdate", onTime);
  }

  function onTime() {
    if (!enabled()) return;
    const v = HS.player.video();
    if (!v) return;
    const t = v.currentTime;
    segments.forEach((s) => {
      const key = s.uuid || String(s.start);
      if (t < s.start - 0.5) {
        skipped.delete(key);
      } else if (t >= s.start && t < s.end && !skipped.has(key)) {
        skipped.add(key);
        const dur = Number.isFinite(v.duration) ? v.duration : 0;
        v.currentTime = dur > 0 ? Math.min(s.end + 0.05, dur) : s.end + 0.05;
        if (HS.hud && HS.hud.flash) HS.hud.flash("Skipped " + (LABELS[s.category] || s.category));
      }
    });
  }

  async function load(id) {
    const seq = ++fetchSeq;
    segVideoId = id;
    segments = [];
    skipped = new Set();
    marks([], 0);
    let list = [];
    try {
      list = await fetchSegments(id);
    } catch (err) {
      U.warn("sponsorblock:fetch", err);
      list = [];
    }
    if (seq !== fetchSeq || segVideoId !== id) return;
    segments = list;
    bindVideo();
    // The fetch can beat metadata: marks need a real duration, so wait for
    // it instead of rendering an empty (zero-duration) set once.
    if (HS.player.duration() > 0) {
      marks(list, HS.player.duration());
    } else {
      const v = HS.player.video();
      if (v) {
        v.addEventListener(
          "loadedmetadata",
          () => {
            if (segVideoId === id) marks(list, HS.player.duration());
          },
          { once: true }
        );
      }
    }
  }

  function clearAll() {
    fetchSeq += 1;
    segVideoId = "";
    segments = [];
    skipped = new Set();
    marks([], 0);
  }

  HS.registry.add({
    id: "sponsorblock",
    init() {},
    onVideo() {
      const id = HS.player.videoId || "";
      if (!id || !enabled()) {
        clearAll();
        return;
      }
      if (id !== segVideoId) load(id);
    },
    onNav() {
      // Leaving the watch page must drop the marks immediately: the player
      // element (and our HUD inside it) survives into YouTube's miniplayer.
      if (U.pageKind() !== "watch") {
        clearAll();
        return;
      }
      const id = HS.player.videoId || "";
      if (id && id !== segVideoId && enabled()) load(id);
    },
    onSettings() {
      if (!enabled()) clearAll();
      else {
        const id = HS.player.videoId || "";
        if (id && id !== segVideoId) load(id);
      }
    },
    destroy() {
      clearAll();
      boundVideo = null;
    },
  });
})();
