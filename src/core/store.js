// Settings in chrome.storage.local. One flat object keyed by the ids in
// options/schema.js, plus a version field for migrations. No network.
(function () {
  const HS = (globalThis.HS = globalThis.HS || {});
  const N = HS.names;
  const U = HS.util;

  let settings = null;
  let memory = { speed: null, miniPos: null };
  const listeners = [];
  let area = null;

  function storage() {
    if (!area) area = chrome.storage.local;
    return area;
  }

  /** Merge stored values over the defaults, dropping anything invalid. */
  function migrate(raw) {
    const out = HS.schema.defaults();
    if (raw && typeof raw === "object") {
      Object.keys(raw).forEach((key) => {
        if (key === "v") return;
        if (!HS.schema.byId[key]) return;
        const res = HS.schema.check(key, raw[key]);
        if (res.ok) out[key] = res.value;
      });
    }
    out.v = HS.schema.version;
    return out;
  }

  function state() {
    return settings || HS.schema.defaults();
  }

  /** Last-used choices that are not settings: the speed the user picked
   *  with +/-, and where they dragged the mini player. Survives videos and
   *  browser restarts; validated on the way in. */
  function cleanMemory(raw) {
    const out = { speed: null, miniPos: null };
    if (!raw || typeof raw !== "object") return out;
    const sp = Number(raw.speed);
    if (Number.isFinite(sp) && sp >= 0.25 && sp <= 16) out.speed = sp;
    const p = raw.miniPos;
    if (p && Number.isFinite(Number(p.left)) && Number.isFinite(Number(p.top))) {
      out.miniPos = { left: Number(p.left), top: Number(p.top) };
    }
    return out;
  }

  function mem() {
    return memory;
  }

  async function memSet(patch) {
    memory = Object.assign({}, memory, cleanMemory(Object.assign({}, memory, patch)));
    await storage().set({ [N.STORE_MEMORY]: memory });
  }

  async function load() {
    const got = await storage().get(N.STORE_SETTINGS);
    settings = migrate(got[N.STORE_SETTINGS]);
    const gotMem = await storage().get(N.STORE_MEMORY);
    memory = cleanMemory(gotMem[N.STORE_MEMORY]);
    return settings;
  }

  function notify() {
    const next = state();
    listeners.forEach((fn) => {
      try {
        fn(next);
      } catch (err) {
        U.warn("store:listener", err);
      }
    });
  }

  function subscribe(fn) {
    listeners.push(fn);
    if (listeners.length === 1) {
      chrome.storage.onChanged.addListener((changes, name) => {
        if (name !== "local" || !changes[N.STORE_SETTINGS]) return;
        settings = migrate(changes[N.STORE_SETTINGS].newValue);
        notify();
      });
    }
    return fn;
  }

  function get(id) {
    const s = state();
    if (Object.prototype.hasOwnProperty.call(s, id)) return s[id];
    const row = HS.schema.byId[id];
    if (!row || row.default == null) return null;
    return Array.isArray(row.default) ? row.default.slice() : row.default;
  }

  async function set(id, value) {
    const res = HS.schema.check(id, value);
    if (!res.ok) return { ok: false, error: res.error };
    settings = Object.assign({}, state());
    settings[id] = res.value;
    await storage().set({ [N.STORE_SETTINGS]: settings });
    notify();
    return { ok: true, value: res.value };
  }

  async function resetSection(sectionId) {
    const next = Object.assign({}, state());
    HS.schema.sectionRows(sectionId).forEach((row) => {
      if (row.type === "action") return;
      next[row.id] = Array.isArray(row.default) ? row.default.slice() : row.default;
    });
    settings = next;
    await storage().set({ [N.STORE_SETTINGS]: settings });
    notify();
  }

  async function resetAll() {
    settings = HS.schema.defaults();
    await storage().set({ [N.STORE_SETTINGS]: settings });
    notify();
  }

  HS.store = { load, state, get, set, resetSection, resetAll, subscribe, memory: mem, memSet };
})();
