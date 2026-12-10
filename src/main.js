// Boot. Runs once in the top page. Settings, the pill, the loop and the mini
// player all start from here.
(function () {
  const HS = (globalThis.HS = globalThis.HS || {});
  const U = HS.util;
  if (globalThis.__hsStarted) return;
  globalThis.__hsStarted = true;
  if (window.top !== window) return;

  let running = false;

  function start() {
    if (HS.store.state()["adv.masterPause"]) return;
    HS.player.start();
    if (!running) {
      HS.registry.startAll();
      running = true;
    }
  }

  function stop() {
    if (!running) return;
    HS.registry.stopAll();
    running = false;
  }

  HS.state = function () {
    const s = HS.store.state();
    return {
      ok: true,
      page: U.pageKind(),
      paused: Boolean(s["adv.masterPause"]),
      lock: Boolean(s["speed.lock"]),
      rate: HS.player.currentRate(),
      target: HS.api && HS.api.want ? HS.api.want() : s["speed.default"],
      clamped: HS.player.lastClamped(),
      pinned: Boolean(HS.api && HS.api.mini && HS.api.mini.pinned()),
      loop: HS.api && HS.api.loop ? HS.api.loop.state() : { a: null, b: null },
      videoId: HS.player.videoId,
    };
  };

  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (!msg || !msg.type) return undefined;
    try {
      if (msg.type === HS.names.MSG.GET_STATE) {
        reply(HS.state());
        return true;
      }
      if (msg.type === HS.names.MSG.TOGGLE_NORMAL) {
        HS.api.toggleNormal();
        reply({ ok: true });
        return true;
      }
      if (msg.type === HS.names.MSG.ADJUST) {
        HS.api.adjustSpeed(Number(msg.delta) || 0);
        reply({ ok: true });
        return true;
      }
      if (msg.type === HS.names.MSG.SET_LOCK) {
        HS.api.setLocked(Boolean(msg.value));
        reply({ ok: true });
        return true;
      }
    } catch (err) {
      U.warn("message:" + msg.type, err);
      reply({ ok: false, error: String(err && err.message) });
      return true;
    }
    return undefined;
  });

  HS.player.on("video", (meta) => {
    HS.hud.ensure();
    HS.registry.onVideo(meta);
  });
  HS.player.on("nav", (meta) => HS.registry.onNav(meta));
  HS.player.on("rate", (info) => {
    HS.registry.onRate(info);
    HS.hud.paint();
  });

  (async function boot() {
    try {
      await HS.store.load();
    } catch (err) {
      U.warn("store:load", err);
    }
    HS.store.subscribe((next) => {
      HS.hud.applySettings();
      HS.registry.onSettings(next);
      if (next["adv.masterPause"]) stop();
      else start();
    });
    start();
  })();
})();
