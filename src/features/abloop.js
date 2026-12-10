// A-B loop. The band is drawn in the pill's shadow root, so we never inject
// into YouTube's progress bar. The buttons live in the pill.
(function () {
  const HS = (globalThis.HS = globalThis.HS || {});
  const U = HS.util;

  let a = null;
  let b = null;

  function duration() {
    return HS.player.duration();
  }

  function state() {
    return { a, b };
  }

  function refresh() {
    HS.hud.setLoop(state());
  }

  function clear(silent) {
    a = null;
    b = null;
    refresh();
    if (!silent) HS.hud.flash("Loop cleared");
  }

  function tick() {
    const v = HS.player.video();
    if (!v || a == null || b == null) return;
    if (v.currentTime > b) {
      try {
        v.currentTime = a;
      } catch (_) {
        /* ignore */
      }
    }
  }

  function set(which) {
    const v = HS.player.video();
    if (!v) return;
    const t = Math.round(v.currentTime * 10) / 10;
    if (which === "a") {
      a = t;
      if (b != null && b <= a) b = null;
      refresh();
      HS.hud.flash("A set at " + U.formatTime(a) + (b == null ? " · play on, then press Set B" : ""));
      return;
    }
    if (a == null) {
      HS.hud.flash("Press Set A first");
      return;
    }
    if (t <= a + 0.3) {
      HS.hud.flash("B must be after A");
      return;
    }
    b = t;
    refresh();
    HS.hud.flash("Loop " + U.formatTime(a) + " – " + U.formatTime(b));
  }

  HS.api.loop = { set, clear: () => clear(false), state };

  HS.registry.add({
    id: "loop",
    init() {
      document.addEventListener("timeupdate", tick, true);
      refresh();
    },
    onVideo() {
      clear(true);
    },
    onSettings() {
      refresh();
    },
    destroy() {
      document.removeEventListener("timeupdate", tick, true);
      clear(true);
    },
  });
})();
