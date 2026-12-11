// The speed lock. Sets the speed, puts it back when the video is changed, and
// gives the 1x button its drop / back behaviour. No keys: the pill buttons and
// the popup call these functions.
(function () {
  const HS = (globalThis.HS = globalThis.HS || {});
  const U = HS.util;
  HS.api = HS.api || {};

  const MAX_FIGHTS = 5;
  let released = false; // the user dropped the lock with the 1x button
  let desired = null; // a speed the user picked with +/-; null = the setting
  let applies = 0;
  let applying = false;
  let lastApplyAt = 0;
  let seenDefault = null;

  function settings() {
    return HS.store.state();
  }

  function target() {
    const d = Number(settings()["speed.default"]);
    return Number.isFinite(d) && d > 0 ? d : 2;
  }

  function want() {
    if (desired != null) return desired;
    // Continue at the last speed the user picked, across videos and restarts.
    const m = HS.store.memory ? HS.store.memory().speed : null;
    return m != null ? m : target();
  }

  function active() {
    const s = settings();
    if (s["adv.masterPause"]) return false;
    if (!s["speed.lock"]) return false;
    if (released) return false;
    const page = U.pageKind();
    return page === "watch" || page === "shorts";
  }

  async function apply(reason) {
    if (applying || !active()) return null;
    const w = want();
    const cur = HS.player.currentRate();
    if (cur && Math.abs(cur - w) <= 0.01) {
      HS.hud.paint();
      return null;
    }
    applying = true;
    lastApplyAt = Date.now();
    try {
      const res = await HS.player.setRate(w);
      if (res.clamped) HS.hud.flash("YouTube clamped this speed", { clamped: true, hold: 2200 });
      else if (reason === "button") HS.hud.flash("Holding " + fmt(res.actual));
      return res;
    } finally {
      applying = false;
    }
  }

  function fmt(n) {
    return String(U.round2(Number(n) || 1)) + "×";
  }

  async function toggleNormal() {
    const cur = HS.player.currentRate();
    if (cur && Math.abs(cur - 1) < 0.02) {
      released = false;
      desired = null;
      await apply("back");
      HS.hud.flash("Holding " + fmt(want()));
      return;
    }
    released = true;
    desired = null;
    const res = await HS.player.setRate(1);
    HS.hud.flash("Normal " + fmt(res.actual) + " · lock released");
  }

  async function adjustSpeed(delta) {
    const s = settings();
    const min = Number(s["speed.min"]) || 0.25;
    const max = Number(s["speed.max"]) || 4;
    const cur = HS.player.currentRate() || 1;
    const next = U.round2(U.clamp(cur + delta, min, max));
    desired = next;
    await HS.store.memSet({ speed: next });
    const res = await HS.player.setRate(next);
    if (res.clamped) HS.hud.flash("YouTube clamped this speed", { clamped: true, hold: 2200 });
    else HS.hud.flash(fmt(res.actual));
  }

  async function setLocked(value) {
    await HS.store.set("speed.lock", Boolean(value));
    if (value) {
      released = false;
      desired = null;
      applies = 0;
      await apply("lock-on");
    } else {
      released = true;
    }
  }

  function resetForNewVideo() {
    applies = 0;
    released = false;
    // desired stays: the last picked speed continues on the next video.
  }

  HS.registry.add({
    id: "speed",
    init() {
      resetForNewVideo();
      seenDefault = Number(settings()["speed.default"]);
    },
    onVideo() {
      resetForNewVideo();
      apply("video");
      HS.hud.paint();
    },
    onRate(info) {
      if (!active()) return;
      const w = want();
      if (Math.abs(info.rate - w) <= 0.01) return;
      if (applies >= MAX_FIGHTS) {
        HS.hud.flash("YouTube clamped this speed", { clamped: true, hold: 2400 });
        return;
      }
      if (Date.now() - lastApplyAt < 400) return;
      applies += 1;
      apply("rate");
    },
    onSettings(next) {
      const def = Number(next["speed.default"]);
      const changed = seenDefault != null && def !== seenDefault;
      seenDefault = def;
      if (next["adv.masterPause"]) {
        HS.player.setRate(1);
        return;
      }
      if (next["speed.lock"]) {
        if (changed) {
          // A new locked speed in settings becomes the remembered speed.
          desired = null;
          const d = Number(def);
          HS.store.memSet({ speed: Number.isFinite(d) && d > 0 ? d : null });
        }
        released = false;
        applies = 0;
        apply("settings");
      } else {
        released = true;
      }
    },
    destroy() {
      released = true;
      HS.player.setRate(1);
    },
  });

  HS.api.target = target;
  HS.api.want = want;
  HS.api.apply = apply;
  HS.api.toggleNormal = toggleNormal;
  HS.api.adjustSpeed = adjustSpeed;
  HS.api.setLocked = setLocked;
  HS.api.lockActive = active;
})();
