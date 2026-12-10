// The pill inside the player. It is a shadow root, so it cannot push the page
// down and YouTube cannot restyle it. Every control is a button: no keys.
(function () {
  const HS = (globalThis.HS = globalThis.HS || {});
  const D = HS.dom;
  const U = HS.util;

  let host = null;
  let root = null;
  let pill = null;
  let speedEl = null;
  let statusEl = null;
  let marker = null;
  let btnMinus = null;
  let btnPlus = null;
  let btnNormal = null;
  let btnA = null;
  let btnB = null;
  let btnClear = null;
  let btnPlayPause = null;
  let btnPip = null;
  let progressFill = null;
  let sbMarks = null;
  let boundVideo = null;
  // SponsorBlock category colors (canonical, per the SB wiki/config).
  const SB_COLORS = {
    sponsor: "#00d400", selfpromo: "#ffff00", interaction: "#cc00ff",
    intro: "#00ffff", outro: "#0202ed", preview: "#008fd6",
    music_offtopic: "#ff9900", filler: "#7300ff", poi_highlight: "#ff1684",
  };
  let statusTimer = 0;

  function settings() {
    return HS.store.state();
  }

  function step() {
    const n = Number(HS.store.get("speed.step"));
    return Number.isFinite(n) && n > 0 ? n : 0.1;
  }

  function ensure() {
    const box = HS.player && HS.player.player ? HS.player.player() : null;
    if (!box) return false;
    if (host && host.isConnected && host.parentNode === box) {
      applySettings();
      return true;
    }
    teardown();

    host = document.createElement("div");
    host.setAttribute("data-hs-hud", "");
    root = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = HS.hudStyles.CSS;
    root.appendChild(style);

    pill = D.el("div", { class: "pill" });
    const speedGroup = D.el("div", { class: "grp" });
    btnMinus = D.el("button", { class: "ico", type: "button", text: "−", attrs: { "data-hs-btn": "minus", title: "Slower", "aria-label": "Slower" } });
    speedEl = D.el("span", { class: "speed", text: "2×" });
    btnPlus = D.el("button", { class: "ico", type: "button", text: "+", attrs: { "data-hs-btn": "plus", title: "Faster", "aria-label": "Faster" } });
    btnNormal = D.el("button", { class: "wide", type: "button", text: "1×", attrs: { "data-hs-btn": "normal", title: "Normal speed, then back" } });
    speedGroup.appendChild(btnMinus);
    speedGroup.appendChild(speedEl);
    speedGroup.appendChild(btnPlus);
    speedGroup.appendChild(btnNormal);

    const loopGroup = D.el("div", { class: "grp" });
    btnA = D.el("button", { class: "wide", type: "button", text: "Set A", attrs: { "data-hs-btn": "a", title: "Loop start at this time" } });
    btnB = D.el("button", { class: "wide", type: "button", text: "Set B", attrs: { "data-hs-btn": "b", title: "Loop end at this time" } });
    btnClear = D.el("button", { class: "wide", type: "button", text: "Clear", attrs: { "data-hs-btn": "clear", title: "Clear the loop" } });
    loopGroup.appendChild(btnA);
    loopGroup.appendChild(btnB);
    loopGroup.appendChild(btnClear);

    btnPlayPause = D.el("button", { class: "ico playpause", type: "button", text: "▶", attrs: { "data-hs-btn": "playpause", title: "Pause", "aria-label": "Pause or play" } });
    btnPip = D.el("button", { class: "ico pip", type: "button", text: "⧉", attrs: { "data-hs-btn": "pip", title: "Take the video out of the page (picture-in-picture)", "aria-label": "Picture in picture" } });
    const btnUnpin = D.el("button", { class: "ico unpin", type: "button", text: "×", attrs: { "data-hs-btn": "unpin", title: "Close the mini player" } });

    pill.appendChild(speedGroup);
    pill.appendChild(loopGroup);
    pill.appendChild(btnPlayPause);
    pill.appendChild(btnPip);
    pill.appendChild(btnUnpin);

    statusEl = D.el("div", { class: "status" });
    marker = D.el("div", { class: "marker" });
    sbMarks = D.el("div", { class: "sb-segments" });
    const progressTrack = D.el("div", { class: "mini-progress" });
    progressFill = D.el("div", { class: "mini-progress-fill" });
    progressTrack.appendChild(progressFill);

    btnMinus.addEventListener("click", () => HS.api.adjustSpeed(-step()));
    btnPlus.addEventListener("click", () => HS.api.adjustSpeed(step()));
    btnNormal.addEventListener("click", () => HS.api.toggleNormal());
    btnA.addEventListener("click", () => HS.api.loop.set("a"));
    btnB.addEventListener("click", () => HS.api.loop.set("b"));
    btnClear.addEventListener("click", () => HS.api.loop.clear());
    btnPlayPause.addEventListener("click", () => {
      const v = HS.player.video();
      if (!v) return;
      if (v.paused) {
        const p = v.play();
        if (p && p.catch) p.catch(() => {});
      } else v.pause();
      paint();
    });
    btnPip.addEventListener("click", () => {
      if (HS.api.mini && HS.api.mini.pip) HS.api.mini.pip();
    });
    btnUnpin.addEventListener("click", () => HS.api.mini.unpin(true));

    root.appendChild(pill);
    root.appendChild(statusEl);
    root.appendChild(marker);
    root.appendChild(sbMarks);
    root.appendChild(progressTrack);
    box.appendChild(host);
    bindVideo();
    applySettings();
    paint();
    setLoop(HS.api.loop ? HS.api.loop.state() : { a: null, b: null });
    return true;
  }

  function applySettings() {
    if (!host) return;
    const s = settings();
    host.dataset.corner = s["hud.corner"] || "br";
    host.style.setProperty("--hs-opacity", String(typeof s["hud.opacity"] === "number" ? s["hud.opacity"] : 0.85));
    if (pill) pill.style.display = s["hud.enabled"] === false ? "none" : "flex";
    paint();
  }

  function fmt(n) {
    return String(U.round2(Number(n) || 1)) + "×";
  }

  /** YouTube-style played indicator for the mini player: the fill is the
   *  played fraction of the video. */
  function setProgress() {
    if (!progressFill) return;
    const v = HS.player ? HS.player.video() : null;
    const dur = v && Number.isFinite(v.duration) ? v.duration : 0;
    const frac = dur > 0 ? U.clamp((Number(v.currentTime) || 0) / dur, 0, 1) : 0;
    progressFill.style.width = frac * 100 + "%";
  }

  function bindVideo() {
    const v = HS.player && HS.player.video ? HS.player.video() : null;
    if (!v || v === boundVideo) return;
    boundVideo = v;
    const update = () => {
      setProgress();
      paint();
    };
    v.addEventListener("timeupdate", update);
    v.addEventListener("seeked", update);
    v.addEventListener("play", update);
    v.addEventListener("pause", update);
  }

  function paint() {
    const v = HS.player ? HS.player.video() : null;
    if (v && v !== boundVideo) bindVideo();
    const rate = v && v.playbackRate ? v.playbackRate : 0;
    if (btnPlayPause) {
      const playing = Boolean(v && !v.paused && !v.ended);
      D.setText(btnPlayPause, playing ? "❚❚" : "▶");
      btnPlayPause.title = playing ? "Pause" : "Play";
    }
    if (host) {
      const pipOk =
        typeof document !== "undefined" &&
        "pictureInPictureEnabled" in document &&
        document.pictureInPictureEnabled &&
        v &&
        typeof v.requestPictureInPicture === "function" &&
        !v.disablePictureInPicture;
      host.dataset.pip = pipOk ? "1" : "0";
    }
    setProgress();
    if (speedEl) D.setText(speedEl, rate ? fmt(rate) : "–");
    if (btnNormal) {
      const atNormal = rate && Math.abs(rate - 1) < 0.02;
      const held = HS.api && HS.api.want ? HS.api.want() : 2;
      D.setText(btnNormal, atNormal ? fmt(held) : "1×");
      btnNormal.classList.toggle("on", Boolean(atNormal));
    }
    if (host && HS.api && HS.api.mini) host.dataset.pinned = HS.api.mini.pinned() ? "1" : "0";
  }

  function setLoop(state) {
    const s = state || { a: null, b: null };
    if (!btnA || !btnB || !btnClear) return;
    D.setText(btnA, s.a == null ? "Set A" : "A " + U.formatTime(s.a));
    D.setText(btnB, s.b == null ? "Set B" : "B " + U.formatTime(s.b));
    btnClear.disabled = s.a == null && s.b == null;
    setMarker(s.a, s.b, HS.player ? HS.player.duration() : 0);
  }

  /** Colored SponsorBlock segment marks on the same line as the loop band. */
  function setSbSegments(list, duration) {
    if (!sbMarks) return;
    while (sbMarks.firstChild) sbMarks.removeChild(sbMarks.firstChild);
    const segs = Array.isArray(list) ? list : [];
    const dur = Number(duration) || 0;
    segs.forEach((s) => {
      if (!s || !(dur > 0) || !(s.end > s.start)) return;
      const el = D.el("div", { class: "sb-mark" });
      el.style.left = (s.start / dur) * 100 + "%";
      el.style.width = Math.max(0.4, ((s.end - s.start) / dur) * 100) + "%";
      el.style.background = SB_COLORS[s.category] || "#00d400";
      sbMarks.appendChild(el);
    });
    sbMarks.classList.toggle("show", sbMarks.childElementCount > 0);
  }

  function setMarker(a, b, duration) {
    if (!marker) return;
    const on = settings()["loop.marks"] !== false && a != null && b != null && duration > 0;
    marker.classList.toggle("show", on);
    if (!on) return;
    marker.style.left = (a / duration) * 100 + "%";
    marker.style.width = Math.max(0.4, ((b - a) / duration) * 100) + "%";
  }

  function flash(text, opts) {
    const o = opts || {};
    if (!ensure() || !statusEl) return;
    if (o.clamped && speedEl) speedEl.classList.add("clamped");
    else if (speedEl) speedEl.classList.remove("clamped");
    if (text != null) D.setText(statusEl, String(text));
    statusEl.classList.add("show");
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      if (statusEl) statusEl.classList.remove("show");
      if (speedEl) speedEl.classList.remove("clamped");
    }, o.hold || 1600);
    paint();
  }

  function teardown() {
    clearTimeout(statusTimer);
    if (host && host.parentNode) host.parentNode.removeChild(host);
    host = null;
    root = null;
    pill = null;
    speedEl = null;
    statusEl = null;
    marker = null;
    btnMinus = btnPlus = btnNormal = btnA = btnB = btnClear = null;
    btnPlayPause = btnPip = progressFill = sbMarks = null;
    boundVideo = null;
  }

  HS.hud = {
    ensure,
    paint,
    setProgress,
    setSbSegments,
    flash,
    setLoop,
    setMarker,
    applySettings,
    teardown,
    destroy: teardown,
    get host() {
      return host;
    },
    get root() {
      return root;
    },
  };
})();
