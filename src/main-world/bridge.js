// MAIN world bridge. The isolated script cannot reach YouTube's player
// object, so it asks this one to sync the site's own speed menu. Everything
// here is defensive: a missing or gated method is normal.
(function () {
  const TAG = "yt-suva";
  if (window.__hsBridgeLoaded) return;
  window.__hsBridgeLoaded = true;

  function playerEl() {
    return document.querySelector("#movie_player") || document.querySelector(".html5-video-player");
  }

  function videoEl() {
    const box = playerEl();
    return box ? box.querySelector("video") : document.querySelector("video");
  }

  window.addEventListener("message", function (ev) {
    if (ev.source !== window) return;
    const data = ev.data;
    if (!data || data.tag !== TAG || data.type !== "set-rate") return;
    const rate = Number(data.rate);
    if (!Number.isFinite(rate) || rate <= 0) return;

    let actual = null;
    try {
      const p = playerEl();
      if (p && typeof p.setPlaybackRate === "function") {
        p.setPlaybackRate(rate);
        if (typeof p.getPlaybackRate === "function") {
          const got = Number(p.getPlaybackRate());
          if (Number.isFinite(got)) actual = got;
        }
      }
    } catch (_) {
      actual = null;
    }

    try {
      const v = videoEl();
      if (v) {
        if (actual === null || Math.abs(actual - rate) > 0.01) {
          v.playbackRate = rate;
          actual = v.playbackRate;
        }
      }
    } catch (_) {
      /* ignore */
    }

    try {
      window.postMessage(
        {
          tag: TAG,
          type: "rate-result",
          id: data.id,
          actual: typeof actual === "number" ? actual : null,
          clamped: typeof actual === "number" && Math.abs(actual - rate) > 0.01,
        },
        "*"
      );
    } catch (_) {
      /* ignore */
    }
  });
})();
