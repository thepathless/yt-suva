// Toolbar popup: the live speed, − and +, 1x, the quick speeds and the lock.
(function () {
  const HS = (globalThis.HS = globalThis.HS || {});
  const D = HS.dom;
  const U = HS.util;

  const statusEl = document.getElementById("status");
  const rateEl = document.getElementById("rate");
  const presetsEl = document.getElementById("presets");
  const lockEl = document.getElementById("lock");
  const pillEl = document.getElementById("pill");

  let tabId = null;
  let state = null;

  function send(type, extra) {
    if (tabId == null) return Promise.resolve(null);
    return chrome.tabs.sendMessage(tabId, Object.assign({ type }, extra || {})).catch(() => null);
  }

  function fmt(n) {
    return String(U.round2(Number(n) || 1)) + "×";
  }

  function paint() {
    // The lock is a stored setting, so it shows even with no video tab open.
    lockEl.checked = Boolean(HS.store.get("speed.lock"));
    pillEl.checked = HS.store.get("hud.enabled") !== false;
    if (!state || !state.ok) {
      statusEl.textContent = "Open a YouTube video";
      rateEl.textContent = "–";
      return;
    }
    statusEl.textContent = state.paused ? "Paused" : state.page === "watch" ? "YouTube video" : "YouTube " + state.page;
    rateEl.textContent = fmt(state.rate);
    rateEl.classList.toggle("clamped", Boolean(state.clamped));
  }

  function paintPresets() {
    D.clear(presetsEl);
    const list = (HS.store.get("speed.presets") || []).slice().sort((a, b) => a - b);
    list.forEach((speed) => {
      const button = D.el("button", { type: "button", text: fmt(speed) });
      button.addEventListener("click", async () => {
        await HS.store.set("speed.default", speed);
        paintPresets();
        await send(HS.names.MSG.SET_LOCK, { value: true });
        refresh();
      });
      presetsEl.appendChild(button);
    });
  }

  async function refresh() {
    state = await send(HS.names.MSG.GET_STATE);
    paint();
  }

  async function load() {
    await HS.store.load();
    paintPresets();
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tabs && tabs[0] ? tabs[0].id : null;
    await refresh();
  }

  document.getElementById("minus").addEventListener("click", async () => {
    await send(HS.names.MSG.ADJUST, { delta: -(Number(HS.store.get("speed.step")) || 0.1) });
    setTimeout(refresh, 200);
  });

  document.getElementById("plus").addEventListener("click", async () => {
    await send(HS.names.MSG.ADJUST, { delta: Number(HS.store.get("speed.step")) || 0.1 });
    setTimeout(refresh, 200);
  });

  document.getElementById("normal").addEventListener("click", async () => {
    await send(HS.names.MSG.TOGGLE_NORMAL);
    setTimeout(refresh, 250);
  });

  lockEl.addEventListener("change", async () => {
    await HS.store.set("speed.lock", lockEl.checked);
    await send(HS.names.MSG.SET_LOCK, { value: lockEl.checked });
    setTimeout(refresh, 200);
  });

  // The store change reaches the open tab on its own; no message needed.
  pillEl.addEventListener("change", () => HS.store.set("hud.enabled", pillEl.checked));

  document.getElementById("settings").addEventListener("click", () => {
    if (chrome.runtime.openOptionsPage) chrome.runtime.openOptionsPage();
    else window.open(chrome.runtime.getURL("options/options.html"));
  });

  load().catch((err) => {
    statusEl.textContent = "Could not load settings: " + (err && err.message);
  });
})();
