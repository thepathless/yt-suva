// Test harness: the real extension, in a real Chromium browser, against a
// local HTTPS copy of a YouTube page. No npm packages.
import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import https from "node:https";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const EXT_DIR = path.resolve(HERE, "../..");
function browserPath() {
  const candidates = [
    process.env.HS_BROWSER,
    process.env.HS_HELIUM,
    "/opt/google/chrome/chrome",
    "/opt/helium-browser-bin/helium",
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) || candidates[0];
}
export const BROWSER = browserPath();
const FIXTURE = path.join(EXT_DIR, "test/fixtures/player.html");

export function extensionId() {
  const manifest = JSON.parse(readFileSync(path.join(EXT_DIR, "manifest.json"), "utf8"));
  if (!manifest.key) return "";
  const der = Buffer.from(manifest.key, "base64");
  const hex = createHash("sha256").update(der).digest("hex").slice(0, 32);
  return hex
    .split("")
    .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
    .join("");
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

async function waitForHttp(url, ms) {
  const started = Date.now();
  while (Date.now() - started < ms) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch (_) {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error("Browser did not open its debug port: " + url);
}

async function serveFixture() {
  const dir = await mkdtemp(path.join(tmpdir(), "hs-cert-"));
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-subj",
      "/CN=www.youtube.com",
      "-keyout",
      path.join(dir, "key.pem"),
      "-out",
      path.join(dir, "cert.pem"),
      "-days",
      "2",
    ],
    { stdio: "ignore" }
  );
  const html = await readFile(FIXTURE, "utf8");
  const clip = readFileSync(path.join(path.dirname(FIXTURE), "clip.webm"));
  const server = https.createServer(
    { key: readFileSync(path.join(dir, "key.pem")), cert: readFileSync(path.join(dir, "cert.pem")) },
    (req, res) => {
      if (String(req.url).indexOf("/clip.webm") === 0) {
        const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
        if (range) {
          const start = Number(range[1] || 0);
          const end = range[2] ? Math.min(Number(range[2]), clip.length - 1) : clip.length - 1;
          res.writeHead(206, {
            "content-type": "video/webm",
            "accept-ranges": "bytes",
            "content-range": "bytes " + start + "-" + end + "/" + clip.length,
            "content-length": end - start + 1,
            "cache-control": "no-store",
          });
          res.end(clip.subarray(start, end + 1));
          return;
        }
        res.writeHead(200, {
          "content-type": "video/webm",
          "accept-ranges": "bytes",
          "content-length": clip.length,
          "cache-control": "no-store",
        });
        res.end(clip);
        return;
      }
      // Fake Return YouTube Dislike API. A videoId containing FAIL500 gets a 500.
      if (String(req.url).indexOf("/votes") === 0) {
        const vid = new URL(req.url, "https://fixture.invalid").searchParams.get("videoId") || "";
        const fail = vid.indexOf("FAIL500") >= 0;
        const body = fail
          ? "boom"
          : JSON.stringify({ id: vid, likes: 12345, dislikes: 6789, rating: 4.2, viewCount: 99999, deleted: false });
        res.writeHead(fail ? 500 : 200, {
          "content-type": "application/json",
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        });
        res.end(body);
        return;
      }
      // Fake SponsorBlock API (plain-array shape; the extension also speaks
      // the hashed shape the real API returns).
      if (String(req.url).indexOf("/api/skipSegments") === 0) {
        // The hashed prefix of the fixture id NOSEG0000001 (see run.test.mjs).
        if (String(req.url).indexOf("/api/skipSegments/d4bfb") === 0) {
          res.writeHead(404, { "content-type": "text/plain", "access-control-allow-origin": "*" });
          res.end("not found");
          return;
        }
        const body = JSON.stringify([
          { UUID: "fixture-seg-sponsor", segment: [24, 27], category: "sponsor", actionType: "skip", videoDuration: 30, votes: 3, locked: false },
          { UUID: "fixture-seg-interaction", segment: [14, 16], category: "interaction", actionType: "skip", videoDuration: 30, votes: 1, locked: false },
        ]);
        res.writeHead(200, {
          "content-type": "application/json",
          "access-control-allow-origin": "*",
          "cache-control": "no-store",
        });
        res.end(body);
        return;
      }
      res.writeHead(200, {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "content-length": Buffer.byteLength(html),
      });
      res.end(html);
    }
  );
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    port: server.address().port,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
        rm(dir, { recursive: true, force: true });
      }),
  };
}

class Cdp {
  constructor(url) {
    this.url = url;
    this.id = 0;
    this.pending = new Map();
    this.events = new Map();
    this.ws = null;
  }

  async open() {
    this.ws = new WebSocket(this.url);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", () => reject(new Error("CDP socket failed")), { once: true });
    });
    this.ws.addEventListener("message", (ev) => {
      let msg = null;
      try {
        msg = JSON.parse(ev.data);
      } catch (_) {
        return;
      }
      if (msg.id) {
        const pending = this.pending.get(msg.id);
        if (!pending) return;
        this.pending.delete(msg.id);
        if (msg.error) pending.reject(new Error(msg.error.message));
        else pending.resolve(msg.result);
        return;
      }
      (this.events.get(msg.method) || []).forEach((fn) => {
        try {
          fn(msg.params);
        } catch (_) {
          /* ignore */
        }
      });
    });
  }

  send(method, params) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
  }

  on(method, fn) {
    if (!this.events.has(method)) this.events.set(method, []);
    this.events.get(method).push(fn);
  }

  async evaluate(expression) {
    const res = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) {
      const text = res.exceptionDetails.exception ? res.exceptionDetails.exception.description : res.exceptionDetails.text;
      throw new Error(text);
    }
    return res.result.value;
  }

  close() {
    try {
      this.ws.close();
    } catch (_) {
      /* ignore */
    }
  }
}

const KEYMAP = {
  r: { key: "r", code: "KeyR", vk: 82 },
  "]": { key: "]", code: "BracketRight", vk: 221 },
  "[": { key: "[", code: "BracketLeft", vk: 219 },
  x: { key: "x", code: "KeyX", vk: 88 },
  z: { key: "z", code: "KeyZ", vk: 90 },
};

export async function start(options = {}) {
  const server = await serveFixture();
  const profile = await mkdtemp(path.join(tmpdir(), "hs-profile-"));
  const debugPort = await freePort();
  const args = [
    "--headless=new",
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    "--no-sandbox",
    "--user-data-dir=" + profile,
    "--load-extension=" + EXT_DIR,
    "--remote-debugging-port=" + debugPort,
    "--ignore-certificate-errors",
    `--host-resolver-rules=MAP www.youtube.com:443 127.0.0.1:${server.port},MAP www.youtube-nocookie.com:443 127.0.0.1:${server.port},MAP sponsor.ajay.app:443 127.0.0.1:${server.port},MAP returnyoutubedislikeapi.com:443 127.0.0.1:${server.port}`,
    "about:blank",
  ].concat(options.args || []);

  const child = spawn(BROWSER, args, { stdio: ["ignore", "pipe", "pipe"] });
  const logs = [];
  child.stdout.on("data", (d) => logs.push(d.toString().trim()));
  child.stderr.on("data", (d) => logs.push(d.toString().trim()));
  const base = "http://127.0.0.1:" + debugPort;

  const version = await waitForHttp(base + "/json/version", 25000);

  // Branded Chrome ignores --load-extension since 137. Loading over CDP works
  // there; Chromium and Helium reject the command and the flag already did it.
  const browserCdp = new Cdp(version.webSocketDebuggerUrl);
  await browserCdp.open();
  await browserCdp.send("Extensions.loadUnpacked", { path: EXT_DIR }).catch(() => {});
  browserCdp.close();

  const pages = await (await fetch(base + "/json/list")).json();
  const page = pages.find((t) => t.type === "page") || pages[0];
  if (!page) throw new Error("No page target. Logs: " + logs.join("\n"));

  const cdp = new Cdp(page.webSocketDebuggerUrl);
  await cdp.open();
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Log.enable").catch(() => {});

  const consoleLines = [];
  cdp.on("Runtime.consoleAPICalled", (p) => {
    const text = (p.args || [])
      .map((a) => (a.value !== undefined ? String(a.value) : a.description || a.type || ""))
      .join(" ");
    consoleLines.push(p.type + ": " + text);
  });
  cdp.on("Runtime.exceptionThrown", (p) => {
    const d = p.exceptionDetails || {};
    const text = (d.exception && (d.exception.description || d.exception.value)) || d.text || "unknown";
    consoleLines.push("EXCEPTION: " + text);
  });
  cdp.on("Log.entryAdded", (p) => {
    consoleLines.push("log(" + (p.entry && p.entry.level) + "): " + (p.entry && p.entry.text));
  });

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const api = {
    id: extensionId(),
    port: server.port,
    cdp,
    browser: version.Browser,
    logs: () => logs.join("\n").slice(-4000),
    console: () => consoleLines.join("\n").slice(-6000),
    sleep,
    async navigate(url, attempt = 0) {
      const res = await cdp.send("Page.navigate", { url });
      const refusal = (res && res.errorText) || "";
      // Headless Chromium aborts the first hop from a chrome-extension:// page
      // to an https:// page. One retry always goes through.
      if (/ERR_ABORTED/.test(refusal) && attempt < 1) {
        await sleep(400);
        return api.navigate(url, attempt + 1);
      }
      if (refusal) throw new Error("Navigation refused: " + refusal + " for " + url);
      const started = Date.now();
      while (Date.now() - started < 20000) {
        try {
          const href = await cdp.evaluate("location.href");
          if (href === url && (await cdp.evaluate("document.readyState")) === "complete") return;
        } catch (_) {
          /* navigating */
        }
        await sleep(120);
      }
      const at = await cdp.evaluate("location.href").catch(() => "unknown");
      throw new Error("Page did not load: " + url + " (still at " + at + ")");
    },
    evaluate(expression) {
      return cdp.evaluate(expression);
    },
    async key(name) {
      const k = KEYMAP[name];
      if (!k) throw new Error("No key mapping for " + name);
      const base = { key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk };
      await cdp.send("Input.dispatchKeyEvent", Object.assign({ type: "keyDown" }, base));
      await cdp.send("Input.dispatchKeyEvent", Object.assign({ type: "keyUp" }, base));
    },
    rate() {
      return cdp.evaluate(
        "(() => { const v = document.querySelector('#movie_player video'); return v ? v.playbackRate : 0; })()"
      );
    },
    hudClick(name) {
      return cdp.evaluate(`(() => {
        const host = document.querySelector('#movie_player [data-hs-hud]');
        if (!host || !host.shadowRoot) return 'no hud';
        const btn = host.shadowRoot.querySelector('[data-hs-btn="${name}"]');
        if (!btn) return 'no button';
        btn.click();
        return 'ok';
      })()`);
    },
    hudText(selector) {
      return cdp.evaluate(`(() => {
        const host = document.querySelector('#movie_player [data-hs-hud]');
        if (!host || !host.shadowRoot) return null;
        const node = host.shadowRoot.querySelector('${selector}');
        return node ? node.textContent : null;
      })()`);
    },
    scrollTo(y) {
      return cdp.evaluate("window.scrollTo(0, " + Number(y) + ") && true");
    },
    async waitForRate(expected, ms = 8000) {
      const started = Date.now();
      let last = 0;
      while (Date.now() - started < ms) {
        try {
          last = await api.rate();
          if (Math.abs(last - expected) < 0.01) return last;
        } catch (_) {
          /* not ready */
        }
        await sleep(100);
      }
      throw new Error("Speed never became " + expected + "x, last was " + last + "x");
    },
    async waitForValue(expression, expected, ms = 9000) {
      const started = Date.now();
      let last;
      while (Date.now() - started < ms) {
        try {
          last = await cdp.evaluate(expression);
          const same =
            typeof expected === "number" ? Math.abs(Number(last) - expected) < 0.001 : last === expected;
          if (same) return last;
        } catch (_) {
          /* not ready */
        }
        await sleep(120);
      }
      throw new Error("Value never became " + expected + ", last was " + last);
    },
    async waitForFn(expression, ms = 8000) {
      const started = Date.now();
      while (Date.now() - started < ms) {
        try {
          if (await cdp.evaluate(expression)) return true;
        } catch (_) {
          /* not ready */
        }
        await sleep(120);
      }
      return false;
    },
    async watchUrl(videoId, mode = "normal") {
      return "https://www.youtube.com/watch?v=" + videoId + "&mode=" + mode;
    },
    async close() {
      cdp.close();
      try {
        child.kill("SIGKILL");
      } catch (_) {
        /* ignore */
      }
      await sleep(120);
      await rm(profile, { recursive: true, force: true });
      await server.close();
    },
  };

  return api;
}
