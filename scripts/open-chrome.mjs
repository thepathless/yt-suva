// Open the yt-suva test Chrome and load this folder as an unpacked extension.
// Branded Chrome ignores --load-extension since 137, so the extension comes in
// over CDP (Extensions.loadUnpacked) on a dedicated profile. That does not
// survive a browser restart, so this script runs again on every launch and
// also reloads an already open window with the current files.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const EXT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PROFILE = process.env.YT_SUVA_PROFILE || `${process.env.HOME}/.local/share/yt-suva/chrome-profile`;
const PORT = Number(process.env.YT_SUVA_PORT || 9555);
const CHROME = process.env.HS_BROWSER || process.env.HS_HELIUM || "/opt/google/chrome/chrome";
const START_URL = process.env.YT_SUVA_URL || "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

mkdirSync(PROFILE, { recursive: true });

let version = await debugVersion();
if (!version) {
  spawn(
    CHROME,
    [
      "--no-first-run",
      "--no-default-browser-check",
      "--user-data-dir=" + PROFILE,
      "--remote-debugging-port=" + PORT,
      "--window-size=1600,1000",
      "about:blank",
    ],
    { detached: true, stdio: "ignore" }
  ).unref();
  version = await waitFor(debugVersion, 20000);
  if (!version) throw new Error("Chrome did not open its debug port on " + PORT);
}

const browser = await connect(version.webSocketDebuggerUrl);
// Loading the same path again reloads it in place and keeps the settings.
const loaded = await browser.send("Extensions.loadUnpacked", { path: EXT });
console.log("yt-suva " + loaded.id + " loaded from " + EXT);

// Reload the page so the fresh content script runs in it.
const pages = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const page = pages.find((t) => t.type === "page");
if (page) {
  const tab = await connect(page.webSocketDebuggerUrl);
  await tab.send("Page.enable");
  const onYoutube = String(page.url || "").includes("youtube.com");
  await tab.send(onYoutube ? "Page.reload" : "Page.navigate", onYoutube ? {} : { url: START_URL });
  tab.close();
}
browser.close();
console.log("window is open. Close it and rerun this after a change.");

async function debugVersion() {
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
    return res.ok ? await res.json() : null;
  } catch (_) {
    return null;
  }
}

async function waitFor(fn, ms) {
  const started = Date.now();
  while (Date.now() - started < ms) {
    const got = await fn();
    if (got) return got;
    await new Promise((r) => setTimeout(r, 200));
  }
  return null;
}

async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", () => reject(new Error("CDP socket failed")), { once: true });
  });
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (ev) => {
    const msg = JSON.parse(ev.data);
    const p = pending.get(msg.id);
    if (!p) return;
    pending.delete(msg.id);
    msg.error ? p.reject(new Error(JSON.stringify(msg.error))) : p.resolve(msg.result);
  });
  return {
    send: (method, params) =>
      new Promise((resolve, reject) => {
        const n = ++id;
        pending.set(n, { resolve, reject });
        ws.send(JSON.stringify({ id: n, method, params: params || {} }));
      }),
    close: () => ws.close(),
  };
}
