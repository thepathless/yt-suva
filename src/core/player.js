// The player watcher. One place that knows which video element and player box
// are live, and the only place that sets the speed.
(function () {
  const HS = (globalThis.HS = globalThis.HS || {});
  const U = HS.util;

  let videoEl = null;
  let playerEl = null;
  let currentVideoId = "";
  let started = false;
  let urlTimer = 0;
  let tickTimer = 0;
  let lastHref = "";
  let lastSetAt = 0;
  let lastResult = { rate: 1, path: "none", clamped: false };
  const bound = new WeakSet();
  const handlers = { video: [], nav: [], rate: [] };
  const waiting = new Map();
  let msgId = 0;

  function on(kind, fn) {
    if (handlers[kind]) handlers[kind].push(fn);
    return fn;
  }

  function emit(kind, meta) {
    (handlers[kind] || []).forEach((fn) => {
      try {
        fn(meta);
      } catch (err) {
        U.warn("player:" + kind, err);
      }
    });
  }

  function player() {
    if (playerEl && playerEl.isConnected) return playerEl;
    playerEl = HS.selectors.first("player");
    return playerEl;
  }

  function video() {
    if (videoEl && videoEl.isConnected) return videoEl;
    const box = player();
    videoEl = box ? box.querySelector("video") : HS.selectors.first("video");
    if (videoEl) bindVideo(videoEl);
    return videoEl;
  }

  function rounded(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  function bindVideo(v) {
    if (!v || bound.has(v)) return;
    bound.add(v);
    v.addEventListener("ratechange", () => emit("rate", { rate: rounded(v.playbackRate) }));
    v.addEventListener("loadedmetadata", () => emit("rate", { rate: rounded(v.playbackRate) }));
  }

  function duration() {
    const v = video();
    return v && Number.isFinite(v.duration) ? v.duration : 0;
  }

  function sync(reason) {
    const prevVideo = videoEl;
    const prevId = currentVideoId;
    const nextVideo = HS.selectors.first("video");
    const videoChanged = Boolean(nextVideo) && nextVideo !== prevVideo;
    if (videoChanged) {
      videoEl = nextVideo;
      bindVideo(videoEl);
    }
    const nextPlayer = HS.selectors.first("player");
    if (nextPlayer) playerEl = nextPlayer;
    currentVideoId = U.videoIdFromUrl();
    // Only speak when there is a video to act on. At document_start the page
    // has no player yet; an event there makes the features work on nothing.
    const changed = videoChanged || (Boolean(nextVideo) && (currentVideoId !== prevId || reason === "nav"));
    if (!changed) return;
    emit("video", { video: videoEl, player: playerEl, videoId: currentVideoId, reason: reason || "sync" });
  }

  function askBridge(rate) {
    return new Promise((resolve) => {
      const id = ++msgId;
      const timer = setTimeout(() => {
        waiting.delete(id);
        resolve(null);
      }, 400);
      waiting.set(id, (actual) => {
        clearTimeout(timer);
        resolve(typeof actual === "number" ? actual : null);
      });
      try {
        window.postMessage({ tag: HS.names.TAG, type: HS.names.MSG.SET_RATE, id, rate }, "*");
      } catch (_) {
        waiting.delete(id);
        clearTimeout(timer);
        resolve(null);
      }
    });
  }

  /**
   * Set the speed. Video element first (a site cannot gate it), then the
   * player API so YouTube's own menu stays in step. Read back, retry once,
   * then report "clamped" instead of fighting in a loop.
   */
  /** Wait until the media can take a rate. Setting it during player start-up
   *  makes YouTube's own player give up, so we wait for metadata first. */
  function whenReady(v) {
    if (!v || v.readyState >= 1) return Promise.resolve();
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        v.removeEventListener("loadedmetadata", finish);
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(finish, 4000);
      v.addEventListener("loadedmetadata", finish, { once: true });
    });
  }

  async function setRate(rate) {
    const v = video();
    if (!v) return { ok: false, actual: 0, path: "none", clamped: false, asked: rate };
    await whenReady(v);
    const asked = U.round2(Number(rate) || 1);
    try {
      v.playbackRate = asked;
    } catch (_) {
      /* ignore */
    }
    let actual = rounded(v.playbackRate);
    let path = "video";
    const apiActual = await askBridge(asked);
    if (apiActual != null) {
      path = "player+video";
      actual = rounded(apiActual);
    }
    if (Math.abs(actual - asked) > 0.01) {
      try {
        v.playbackRate = asked;
      } catch (_) {
        /* ignore */
      }
      actual = rounded(v.playbackRate);
      path = path + "+retry";
    }
    lastSetAt = Date.now();
    const clamped = Math.abs(actual - asked) > 0.01;
    lastResult = { rate: actual, path, clamped };
    return { ok: !clamped, actual, path, clamped, asked };
  }

  function start() {
    if (started) return;
    started = true;

    window.addEventListener("message", (ev) => {
      if (ev.source !== window) return;
      const data = ev.data;
      if (!data || data.tag !== HS.names.TAG || data.type !== HS.names.MSG.RATE_RESULT) return;
      const fn = waiting.get(data.id);
      if (!fn) return;
      waiting.delete(data.id);
      fn(data.actual);
    });

    ["yt-page-data-updated", "yt-navigate-finish"].forEach((name) => {
      document.addEventListener(name, () => {
        sync("nav");
        emit("nav", { videoId: currentVideoId, reason: name });
      });
    });
    window.addEventListener("popstate", () => {
      sync("nav");
      emit("nav", { videoId: currentVideoId, reason: "popstate" });
    });

    lastHref = location.href;
    urlTimer = setInterval(() => {
      const kind = U.pageKind();
      if (kind !== "watch" && kind !== "shorts") return;
      if (location.href === lastHref) return;
      lastHref = location.href;
      sync("nav");
      emit("nav", { videoId: currentVideoId, reason: "url" });
    }, 1000);

    // A poll, not a MutationObserver: watching the whole page from an isolated
    // world is slow enough to stall YouTube's own player start-up.
    tickTimer = setInterval(() => {
      if (document.hidden) return;
      sync("poll");
    }, 1000);

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) sync("visible");
    });

    sync("start");
  }

  function stop() {
    clearInterval(urlTimer);
    urlTimer = 0;
    clearInterval(tickTimer);
    tickTimer = 0;
    started = false;
  }

  HS.player = {
    start,
    stop,
    on,
    sync,
    setRate,
    video,
    player,
    duration,
    get videoId() {
      return currentVideoId;
    },
    currentRate() {
      const v = video();
      return v ? rounded(v.playbackRate) : 0;
    },
    lastPath() {
      return lastResult.path;
    },
    lastClamped() {
      return lastResult.clamped;
    },
    lastSetAt() {
      return lastSetAt;
    },
  };
})();
