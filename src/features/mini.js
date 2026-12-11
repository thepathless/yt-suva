// Mini player. When more than half of the player has scrolled above the
// viewport top, the same element gets position: fixed. It is not moved in
// the DOM, so playback never restarts. A zero-width slot element in the
// player's place keeps the page height. While pinned the box can be dragged
// anywhere (YouTube's own miniplayer works the same way) and can leave the
// page entirely through picture-in-picture.
(function () {
  const HS = (globalThis.HS = globalThis.HS || {});
  const U = HS.util;

  const STYLE_ID = "hs-mini-style";
  // While pinned, every direct child except the one holding the video and
  // our HUD is hidden: YouTube's large-player overlays (chrome, thumbnails,
  // badges) are sized for the full player, spill over the mini box, and sit
  // between the pointer and the video. Unpinning restores them.
  // shortcut: this also hides the ad module while pinned, upgrade if ads in
  // the mini player ever need to stay visible.
  const CSS =
    "#movie_player.hs-pinned{cursor:grab;user-select:none;-webkit-user-select:none;pointer-events:auto}" +
    "#movie_player.hs-pinned.hs-dragging{cursor:grabbing}" +
    "#movie_player.hs-pinned>:not(:is(video,[data-hs-hud],:has(>video))){display:none!important}" +
    "#movie_player.hs-pinned>:has(>video){height:100%!important;width:100%!important}" +
    "#movie_player.hs-pinned video{width:100%!important;height:100%!important}";

  // YouTube writes its own inline styles on the player. Only an inline
  // "important" value beats them, so the pinned box is set that way.
  const KEYS = [
    "position", "top", "left", "right", "bottom", "width", "height",
    "aspect-ratio", "z-index", "border-radius", "overflow", "background",
    "box-shadow", "margin", "touch-action", "pointer-events",
  ];

  let pinned = false;
  let dismissed = false;
  let slotEl = null;
  let slotParent = null;
  let slotH = 0;
  let slotDocTop = 0;
  let wrapSave = null; // video wrapper's inline size before pinning, restored on unpin
  let pinnedBox = null;
  let bound = false;
  let safetyTimer = 0;
  let dragPos = null; // {left, top} once the user has moved the box; null = default corner
  let appliedWidth = 0;
  let drag = null; // {id, x, y, left, top, moved}
  let lifted = null; // {el, z} ancestor whose z-index we raised while pinned

  function enabled() {
    const s = HS.store.state();
    if (s["adv.masterPause"]) return false;
    if (!s["player.mini"]) return false;
    return U.pageKind() === "watch";
  }

  function width() {
    const n = Number(HS.store.get("player.miniWidth"));
    return Number.isFinite(n) && n > 0 ? n : 400;
  }

  function inject() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  function setBox(box) {
    appliedWidth = width();
    const v = {
      position: "fixed",
      top: dragPos ? dragPos.top + "px" : "auto",
      left: dragPos ? dragPos.left + "px" : "auto",
      right: dragPos ? "auto" : "16px",
      bottom: dragPos ? "auto" : "16px",
      width: appliedWidth + "px",
      height: "auto",
      "aspect-ratio": "16 / 9",
      "z-index": "2050",
      "border-radius": "10px",
      overflow: "hidden",
      background: "#000",
      "box-shadow": "0 10px 30px rgba(0,0,0,.55)",
      margin: "0",
      "touch-action": "none",
      "pointer-events": "auto",
    };
    KEYS.forEach((k) => box.style.setProperty(k, v[k], "important"));
  }

  function clearBox(box) {
    KEYS.forEach((k) => box.style.removeProperty(k));
  }

  /** The slot holds the player's place while it is pinned. It is created only
   *  at pin time: an extra node inside YouTube's player container during
   *  start-up stops YouTube's own player from coming up. */
  function makeSlot(box, height) {
    removeSlot();
    slotH = height;
    slotDocTop = box.getBoundingClientRect().top + window.scrollY;
    slotEl = document.createElement("div");
    slotEl.setAttribute("data-hs-slot", "");
    slotEl.style.cssText = "height:" + Math.round(height) + "px;width:0;padding:0;margin:0;border:0;pointer-events:none";
    box.parentNode.insertBefore(slotEl, box);
    slotParent = box.parentNode;
    return slotEl;
  }

  function removeSlot() {
    if (slotEl && slotEl.parentNode) slotEl.parentNode.removeChild(slotEl);
    slotEl = null;
    slotParent = null;
    slotH = 0;
    slotDocTop = 0;
  }

  /** YouTube's own sizing code watches the pinned box and writes mini sizes
   *  inline on the video wrapper; left behind, they keep the restored
   *  player mini-sized. Save the wrapper's inline size at pin time and put
   *  exactly that back on unpin. */
  function saveWrapper(box) {
    let el = null;
    try {
      el = box.querySelector(":scope > :has(>video)");
    } catch (_) {
      el = null;
    }
    if (!el || el === box) return;
    wrapSave = {
      el,
      w: el.style.width || "",
      h: el.style.height || "",
      wp: el.style.getPropertyPriority("width"),
      hp: el.style.getPropertyPriority("height"),
    };
  }

  function restoreWrapper() {
    if (!wrapSave) return;
    const { el, w, h, wp, hp } = wrapSave;
    wrapSave = null;
    if (!el.isConnected) return;
    if (w) el.style.setProperty("width", w, wp);
    else el.style.removeProperty("width");
    if (h) el.style.setProperty("height", h, hp);
    else el.style.removeProperty("height");
  }

  function inNativeMini(box) {
    try {
      return Boolean(box.closest && box.closest("ytd-miniplayer"));
    } catch (_) {
      return false;
    }
  }

  function clampDrag(box) {
    if (!dragPos) return;
    const r = box.getBoundingClientRect();
    const maxLeft = Math.max(0, window.innerWidth - r.width);
    const maxTop = Math.max(0, window.innerHeight - r.height);
    const left = U.clamp(dragPos.left, 0, maxLeft);
    const top = U.clamp(dragPos.top, 0, maxTop);
    if (left !== dragPos.left || top !== dragPos.top) {
      dragPos = { left, top };
      setBox(box);
    }
  }

  /** The recommendations column paints above the player container on the
   *  real watch page, so clicks on the pinned box fall through to the page
   *  behind it. Raising the first positioned ancestor (the player
   *  container) while pinned puts the whole subtree back on top. */
  function liftAncestor(box) {
    let el = box.parentElement;
    while (el && el !== document.body) {
      if (getComputedStyle(el).position !== "static") break;
      el = el.parentElement;
    }
    if (!el || el === document.body) return;
    lifted = { el, z: el.style.zIndex || "" };
    el.style.setProperty("z-index", "9999", "important");
  }

  function dropLift() {
    if (!lifted) return;
    const { el, z } = lifted;
    lifted = null;
    if (!el.isConnected) return;
    if (z) el.style.setProperty("z-index", z, "important");
    else el.style.removeProperty("z-index");
  }

  function endDragListeners() {
    window.removeEventListener("pointermove", onPointerMove, { capture: true });
    window.removeEventListener("pointerup", onPointerUp, { capture: true });
    window.removeEventListener("pointercancel", onPointerUp, { capture: true });
  }

  function onPointerMove(e) {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    if (!drag.moved) {
      drag.moved = true;
      if (pinnedBox) pinnedBox.classList.add("hs-dragging");
    }
    if (e.preventDefault) e.preventDefault();
    const box = pinnedBox;
    if (!box) return;
    const r = box.getBoundingClientRect();
    const w = r.width || width();
    const h = r.height || (w * 9) / 16;
    dragPos = {
      left: U.clamp(drag.left + dx, 0, Math.max(0, window.innerWidth - w)),
      top: U.clamp(drag.top + dy, 0, Math.max(0, window.innerHeight - h)),
    };
    setBox(box);
  }

  function onPointerUp() {
    endDragListeners();
    if (pinnedBox) pinnedBox.classList.remove("hs-dragging");
    if (drag && drag.moved) {
      // Swallow the click that follows a drag so the video does not toggle.
      // It expires quickly so it can never eat a later, unrelated click.
      const swallow = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      document.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => document.removeEventListener("click", swallow, { capture: true }), 350);
      // Remember the spot: the next pin (even on the next video, after a
      // restart) opens where the user left it. Clamped to the viewport at
      // pin time if the window has shrunk since.
      if (dragPos) HS.store.memSet({ miniPos: { left: Math.round(dragPos.left), top: Math.round(dragPos.top) } });
    }
    drag = null;
  }

  // Drag starts from a window capture listener: YouTube's own overlay
  // handlers on the player surface stop propagation, so a bubble listener
  // on the box never sees a real mouse press on the real site.
  function onPointerDown(e) {
    if (!pinned || drag || !pinnedBox) return;
    if (typeof e.button === "number" && e.button > 0) return;
    const path = typeof e.composedPath === "function" ? e.composedPath() : [];
    if (!path.includes(pinnedBox)) return;
    // Our own pill buttons (in the shadow root) must keep working.
    for (const n of path) {
      if (!n || n.nodeType !== 1 || !n.getAttribute) continue;
      if (n.getAttribute("data-hs-btn")) return;
      if (n.tagName === "BUTTON") return;
    }
    const r = pinnedBox.getBoundingClientRect();
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: r.left, top: r.top, moved: false };
    try {
      if (e.pointerId != null && pinnedBox.setPointerCapture) pinnedBox.setPointerCapture(e.pointerId);
    } catch (_) {
      /* synthetic or already released pointer: window listeners still track */
    }
    // Capture phase: YouTube's player handlers stop move/up propagation in
    // the bubble phase, which would freeze a drag after the first pixels.
    window.addEventListener("pointermove", onPointerMove, { passive: false, capture: true });
    window.addEventListener("pointerup", onPointerUp, { capture: true });
    window.addEventListener("pointercancel", onPointerUp, { capture: true });
  }

  function pin() {
    if (pinned) return;
    const box = HS.player.player();
    if (!box || !box.parentNode) return;
    const rect = box.getBoundingClientRect();
    if (!rect.height) return;
    inject();
    makeSlot(box, rect.height);
    saveWrapper(box);
    liftAncestor(box);
    pinnedBox = box;
    setBox(box);
    box.classList.add("hs-pinned");
    window.addEventListener("pointerdown", onPointerDown, { capture: true });
    pinned = true;
    HS.hud.paint();
  }

  function unpin(reason) {
    // Dismiss must be settled before the resize nudge below: our own resize
    // listener runs synchronously and would otherwise re-pin instantly.
    if (reason === "dismiss") dismissed = true;
    endDragListeners();
    drag = null;
    dropLift();
    const box = pinnedBox || HS.player.player();
    window.removeEventListener("pointerdown", onPointerDown, { capture: true });
    if (box) {
      box.classList.remove("hs-pinned", "hs-dragging");
      clearBox(box);
    }
    pinnedBox = null;
    removeSlot();
    restoreWrapper();
    if (pinned) {
      pinned = false;
      HS.hud.paint();
      // Nudge YouTube's own sizing: the restored box must be re-laid out at
      // full player size, not left at the mini size it observed while pinned.
      try {
        window.dispatchEvent(new Event("resize"));
      } catch (_) {
        /* ignore */
      }
    }
  }

  /** Take the video out of the page into the floating picture-in-picture
   *  window. The pinned box is given back; the 1s safety check re-pins if
   *  the user closes PiP while still scrolled past the halfway point. */
  async function pip() {
    const v = HS.player.video();
    if (!v) return false;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
        return true;
      }
      if (typeof v.requestPictureInPicture !== "function") return false;
      await v.requestPictureInPicture();
      unpin();
      return true;
    } catch (err) {
      // A missing user gesture (programmatic call) is expected, not an error.
      if (!err || err.name !== "NotAllowedError") U.warn("mini:pip", err);
      if (HS.hud && HS.hud.flash) HS.hud.flash("Picture-in-picture unavailable");
      return false;
    }
  }

  /** Run on every scroll and resize. Cheap: one rect per call. */
  function check() {
    if (!enabled()) {
      if (pinned) unpin();
      return;
    }
    if (document.fullscreenElement || document.hidden) {
      if (pinned) unpin();
      return;
    }
    const box = HS.player.player();
    if (!box) return;
    if (pinned) {
      // The video is floating in picture-in-picture; the pinned box is empty.
      if (document.pictureInPictureElement) {
        unpin();
        return;
      }
      // YouTube moved the player itself (its own miniplayer). Never fight it.
      if (box !== pinnedBox || box.parentNode !== slotParent || inNativeMini(box)) {
        unpin();
        return;
      }
      if (width() !== appliedWidth) setBox(box);
      if (dragPos) clampDrag(box);
      // Back near the player's own place? Give the video back to the page
      // once at least half of its place is visible again. If YouTube
      // detached our slot, its rect reads as all zeros and would never
      // trigger this, so fall back to the slot's document position.
      if (!slotEl) {
        unpin();
        return;
      }
      const bottom = slotEl.isConnected
        ? slotEl.getBoundingClientRect().bottom
        : slotDocTop + slotH - window.scrollY;
      if (bottom >= slotH * 0.5) unpin();
      return;
    }
    if (dismissed || inNativeMini(box) || document.pictureInPictureElement) return;
    const r = box.getBoundingClientRect();
    // Active only when more than half of the video's height has scrolled
    // above the top of the viewport.
    if (r.height > 0 && r.bottom < r.height * 0.5) pin();
  }

  const throttled = U.throttle(check, 120);

  HS.api.mini = {
    pinned: () => pinned,
    unpin: (dismiss) => unpin(dismiss ? "dismiss" : "api"),
    refresh: throttled,
    pip,
  };

  HS.registry.add({
    id: "mini",
    init() {
      if (bound) return;
      bound = true;
      const saved = HS.store.memory ? HS.store.memory().miniPos : null;
      if (saved) dragPos = { left: saved.left, top: saved.top };
      window.addEventListener("scroll", throttled, { passive: true, capture: true });
      window.addEventListener("resize", throttled, { passive: true });
      // Some browsers do not send fullscreenchange to the page. A slow check
      // makes sure the mini player never stays over a fullscreen player.
      safetyTimer = setInterval(check, 1000);
      document.addEventListener("fullscreenchange", () => {
        if (document.fullscreenElement) unpin();
        else throttled();
      });
      document.addEventListener("visibilitychange", () => {
        if (document.hidden) unpin();
        else throttled();
      });
      document.addEventListener("leavepictureinpicture", () => throttled());
    },
    onVideo() {
      dismissed = false;
      // dragPos stays: a remembered spot applies to the next video too.
      unpin();
      throttled();
    },
    onNav() {
      if (U.pageKind() !== "watch") unpin();
      else throttled();
    },
    onSettings() {
      if (!enabled()) unpin();
      else throttled();
    },
    destroy() {
      unpin();
      window.removeEventListener("scroll", throttled, { capture: true });
      window.removeEventListener("resize", throttled);
      clearInterval(safetyTimer);
      safetyTimer = 0;
      removeSlot();
      bound = false;
    },
  });
})();
