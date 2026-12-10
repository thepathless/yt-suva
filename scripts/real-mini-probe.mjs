// Real-YouTube probe with REAL mouse input (CDP Input): wheel scrolling,
// press/move/release dragging, and coordinate clicks on the pill buttons.
// The fixture tests use window.scrollTo and synthetic .click(); this probe
// exists because those missed the reported "not working at all" on the real
// site. Not part of npm test (needs network). Prints one
// "PHASE <name> PASS|FAIL <json>" line per phase and exits 0 when every
// phase completed (a FAIL line is a completed phase with a bad outcome);
// exits 1 only on infrastructure failure (page never loaded).
// Screenshots land in /tmp/opencode/mini-real-*.png for visual inspection.
import { spawn } from "node:child_process";
import { mkdtempSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rm } from "node:fs/promises";

const EXT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BROWSER = [process.env.HS_BROWSER, process.env.HS_HELIUM, "/opt/google/chrome/chrome", "/opt/helium-browser-bin/helium"].find((p) => p && existsSync(p));
if (!BROWSER) { console.log("PHASE infra FAIL no-browser"); process.exit(1); }
const profile = mkdtempSync(path.join(tmpdir(), "hs-realprobe-"));
const port = 9783;
mkdirSync("/tmp/opencode", { recursive: true });
const child = spawn(BROWSER, [
  "--headless=new", "--no-first-run", "--no-default-browser-check", "--disable-gpu",
  "--no-sandbox", "--mute-audio", "--user-data-dir=" + profile,
  "--load-extension=" + EXT_DIR, "--remote-debugging-port=" + port,
  "--window-size=1280,900", "about:blank",
], { stdio: ["ignore", "pipe", "pipe"] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitJson(url, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { const r = await fetch(url); if (r.ok) return await r.json(); } catch { /* retry */ }
    await sleep(200);
  }
  throw new Error("debug port never opened");
}
function conn(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.addEventListener("error", reject, { once: true });
    ws.addEventListener("open", () => {
      let id = 0; const pend = new Map(); const evts = new Map();
      ws.addEventListener("message", (ev) => {
        const m = JSON.parse(ev.data);
        if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); return; }
        (evts.get(m.method) || []).forEach((f) => { try { f(m.params); } catch { /* ignore */ } });
      });
      resolve({
        send: (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { resolve: res, reject: rej }); ws.send(JSON.stringify({ id: i, method, params })); }),
        on: (method, fn) => { if (!evts.has(method)) evts.set(method, []); evts.get(method).push(fn); },
        close: () => ws.close(),
      });
    }, { once: true });
  });
}
const exceptions = [];
function phase(name, ok, detail) {
  console.log("PHASE " + name + " " + (ok ? "PASS" : "FAIL") + " " + JSON.stringify(detail));
}
let browser, page;
try {
  const version = await waitJson(`http://127.0.0.1:${port}/json/version`, 25000);
  browser = await conn(version.webSocketDebuggerUrl);
  await browser.send("Extensions.loadUnpacked", { path: EXT_DIR }).catch(() => {});
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  page = await conn(pages.find((t) => t.type === "page").webSocketDebuggerUrl);
  await page.send("Page.enable"); await page.send("Runtime.enable");
  page.on("Runtime.exceptionThrown", (p) => {
    const d = p.exceptionDetails || {};
    exceptions.push((d.exception && (d.exception.description || d.exception.value)) || d.text || "exception");
  });
  await page.send("Page.navigate", { url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ" });
  // A hung renderer must become a fast FAIL line, not a stalled probe.
  const withTimeout = (p, ms) => Promise.race([p, sleep(ms).then(() => null)]);
  const evaluate = async (expr) => {
    const res = await withTimeout(page.send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true }), 8000);
    if (!res) return "ERR:timeout";
    if (res.exceptionDetails) return "ERR:" + ((res.exceptionDetails.exception || {}).description || res.exceptionDetails.text);
    return res.result.value;
  };
  const mouse = async (params) => { await withTimeout(page.send("Input.dispatchMouseEvent", params), 8000); };
  const clickAt = async (x, y) => {
    await mouse({ type: "mouseMoved", x, y });
    await mouse({ type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await sleep(60);
    await mouse({ type: "mouseReleased", x, y, button: "left", clickCount: 1 });
  };
  const shot = async (name) => {
    const res = await withTimeout(page.send("Page.captureScreenshot", { format: "png" }), 10000);
    if (!res || !res.data) return "screenshot-timeout";
    const file = "/tmp/opencode/" + name;
    writeFileSync(file, Buffer.from(res.data, "base64"));
    return file;
  };
  const waitFor = async (expr, ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if (await evaluate(expr)) return true; await sleep(150); }
    return false;
  };

  const loaded = await waitFor("!!document.querySelector('#movie_player video') && document.querySelector('#movie_player video').readyState >= 1", 20000);
  if (!loaded) { phase("load", false, { href: await evaluate("location.href"), title: await evaluate("document.title") }); process.exit(1); }
  await sleep(2500);

  // Start playback (setup only): real click on the video center, then a
  // JS play() while that click's activation may still be live. Headless
  // Chrome sometimes still refuses; the buttons phase establishes playback
  // through the pill itself, so report honestly instead of failing here.
  const vr = JSON.parse(await evaluate(`(() => { const r = document.querySelector('#movie_player video').getBoundingClientRect(); return JSON.stringify({x: r.left + r.width/2, y: r.top + r.height/2, paused: document.querySelector('#movie_player video').paused}); })()`));
  if (vr.paused) await clickAt(Math.round(vr.x), Math.round(vr.y));
  let playing = await waitFor("!document.querySelector('#movie_player video').paused", 2500);
  if (!playing) {
    await evaluate("document.querySelector('#movie_player video').play().catch(() => {})");
    playing = await waitFor("!document.querySelector('#movie_player video').paused", 2500);
  }
  const start = JSON.parse(await evaluate(`(() => {
    const box = document.querySelector('#movie_player'); const r = box.getBoundingClientRect();
    const v = box.querySelector('video');
    const wrap = box.querySelector(':scope > :has(>video)');
    return JSON.stringify({ scrollY: Math.round(scrollY), docTop: Math.round(r.top + scrollY), h: Math.round(r.height), w: Math.round(r.width), rate: v.playbackRate, ad: box.classList.contains('ad-showing'), hud: !!box.querySelector('[data-hs-hud]'), wrapInline: wrap ? (wrap.style.width || '') + 'x' + (wrap.style.height || '') : 'direct-video' });
  })()`));
  phase("play", start.hud && start.rate === 2, { ...start, playing });

  // Wheel-scroll in steps; record the scrollY where pinning first happens.
  let pinnedAt = null;
  for (let i = 0; i < 14 && pinnedAt === null; i++) {
    await mouse({ type: "mouseWheel", x: 640, y: 400, deltaX: 0, deltaY: 150 });
    await sleep(220);
    const st = JSON.parse(await evaluate(`(() => { const box = document.querySelector('#movie_player'); return JSON.stringify({ y: Math.round(scrollY), pinned: box.classList.contains('hs-pinned') }); })()`));
    if (st.pinned) pinnedAt = st.y;
  }
  const threshold = start.docTop + start.h * 0.5;
  phase("wheel-scroll", pinnedAt !== null && pinnedAt > threshold - 170, { pinnedAt, threshold: Math.round(threshold), playingAtPin: await evaluate("!document.querySelector('#movie_player video').paused") });
  await sleep(600);
  const shot1 = await shot("mini-real-pin.png");

  // Real mouse drag on the pinned box surface.
  const before = JSON.parse(await evaluate(`(() => { const r = document.querySelector('#movie_player').getBoundingClientRect(); return JSON.stringify({ left: Math.round(r.left), top: Math.round(r.top) }); })()`));
  const sx = before.left + 90, sy = before.top + 55;
  await mouse({ type: "mouseMoved", x: sx, y: sy });
  await mouse({ type: "mousePressed", x: sx, y: sy, button: "left", clickCount: 1 });
  for (let i = 1; i <= 6; i++) {
    await mouse({ type: "mouseMoved", x: sx - Math.round((230 * i) / 6), y: sy - Math.round((140 * i) / 6), button: "left", buttons: 1 });
    await sleep(70);
  }
  await mouse({ type: "mouseReleased", x: sx - 230, y: sy - 140, button: "left", clickCount: 1 });
  await sleep(500);
  const after = JSON.parse(await evaluate(`(() => { const r = document.querySelector('#movie_player').getBoundingClientRect(); return JSON.stringify({ left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), vw: innerWidth, vh: innerHeight, pinned: document.querySelector('#movie_player').classList.contains('hs-pinned') }); })()`));
  phase("drag", after.pinned && after.left <= before.left - 100 && after.top <= before.top - 50 && after.left >= 0 && after.top >= 0, { before, after, shot: shot1 });

  // Real coordinate clicks on the play/pause button, then the PiP button.
  const btnRect = async (name) => evaluate(`(() => {
    const host = document.querySelector('#movie_player [data-hs-hud]');
    const btn = host.shadowRoot.querySelector('[data-hs-btn="${name}"]');
    const r = btn.getBoundingClientRect();
    return JSON.stringify({ x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height), text: btn.textContent });
  })()`);
  const pb = JSON.parse(await btnRect("playpause"));
  let pauseOk = false, resumeOk = false, setupPlaying = false;
  if (pb.w > 0) {
    // Establish a known playing state first (this click is setup, not asserted).
    if (await evaluate("document.querySelector('#movie_player video').paused")) await clickAt(pb.x, pb.y);
    setupPlaying = await waitFor("document.querySelector('#movie_player video').paused === false", 3000);
    await clickAt(pb.x, pb.y);
    pauseOk = await waitFor("document.querySelector('#movie_player video').paused === true", 3000);
    await clickAt(pb.x, pb.y);
    resumeOk = await waitFor("document.querySelector('#movie_player video').paused === false", 3000);
  }
  const pipInfo = JSON.parse(await evaluate(`(() => {
    const v = document.querySelector('#movie_player video');
    const host = document.querySelector('#movie_player [data-hs-hud]');
    return JSON.stringify({ enabled: ("pictureInPictureEnabled" in document) ? document.pictureInPictureEnabled : null, disablePip: v.disablePictureInPicture, hasReq: typeof v.requestPictureInPicture, datasetPip: host.dataset.pip });
  })()`));
  const pipBtn = JSON.parse(await btnRect("pip"));
  let pipActive = false;
  const pipTimeline = [];
  if (pipBtn.w > 0) {
    await clickAt(pipBtn.x, pipBtn.y);
    for (let i = 0; i < 12; i++) {
      await sleep(200);
      const el = await evaluate("document.pictureInPictureElement ? document.pictureInPictureElement.tagName : null");
      const pin = await evaluate("document.querySelector('#movie_player').classList.contains('hs-pinned')");
      pipTimeline.push({ pip: el, pinned: pin });
      if (el === "VIDEO") pipActive = true;
      if (pipActive && i > 2) break;
    }
    if (pipActive) {
      await evaluate("document.exitPictureInPicture().catch(() => {})");
      await waitFor("!document.pictureInPictureElement", 2500);
    }
  }
  const repinned = pipActive
    ? await waitFor("document.querySelector('#movie_player').classList.contains('hs-pinned')", 3000)
    : await evaluate("document.querySelector('#movie_player').classList.contains('hs-pinned')");
  phase("buttons", setupPlaying && pauseOk && resumeOk, { playpauseRect: pb, setupPlaying, pauseOk, resumeOk, pip: { ...pipInfo, btnRect: pipBtn, pipActive, repinnedAfterExit: repinned, timeline: pipTimeline } });

  // Progress indicator: re-pin if the PiP phase left us unpinned, seek to
  // half, then compare the fill with the video's actual played fraction.
  if (!(await evaluate("document.querySelector('#movie_player').classList.contains('hs-pinned')"))) {
    for (let i = 0; i < 8; i++) {
      await mouse({ type: "mouseWheel", x: 640, y: 400, deltaX: 0, deltaY: 150 });
      await sleep(200);
      if (await evaluate("document.querySelector('#movie_player').classList.contains('hs-pinned')")) break;
    }
    await waitFor("document.querySelector('#movie_player').classList.contains('hs-pinned')", 2500);
  }
  await evaluate(`(() => { const v = document.querySelector('#movie_player video'); if (Number.isFinite(v.duration) && v.duration > 0) v.currentTime = v.duration / 2; return true; })()`);
  await sleep(900);
  const prog = JSON.parse(await evaluate(`(() => {
    const host = document.querySelector('#movie_player [data-hs-hud]');
    const fill = host.shadowRoot.querySelector('.mini-progress-fill');
    const track = host.shadowRoot.querySelector('.mini-progress');
    const fr = track.getBoundingClientRect();
    const v = document.querySelector('#movie_player video');
    const actual = Number.isFinite(v.duration) && v.duration > 0 ? (v.currentTime / v.duration) * 100 : 0;
    return JSON.stringify({ pct: parseFloat(fill.style.width || "0"), actualPct: Math.round(actual * 10) / 10, trackDisplay: getComputedStyle(track).display, trackH: Math.round(fr.height), trackW: Math.round(fr.width), duration: v.duration, pinned: document.querySelector('#movie_player').classList.contains('hs-pinned') });
  })()`));
  const shot2 = await shot("mini-real-progress.png");
  phase("progress", prog.pinned && prog.trackDisplay === "block" && Math.abs(prog.pct - prog.actualPct) <= 3, { ...prog, shot: shot2 });

  // Return YouTube Dislike: a compact count span inside a visible dislike button.
  const dislike = JSON.parse(await evaluate(`(() => {
    const spans = [...document.querySelectorAll('dislike-button-view-model button [data-hs-dislike]')];
    const visible = spans.map((s) => { const r = s.getBoundingClientRect(); return { text: s.textContent, w: Math.round(r.width) }; }).filter((x) => x.w > 0);
    return JSON.stringify({ spans: spans.length, visible });
  })()`));
  phase("dislike", dislike.visible.length > 0 && /[0-9]/.test(dislike.visible[0].text), dislike);

  // SponsorBlock: marks must match the live API for this video, and if the
  // API has a segment, playing into it must seek past its end.
  const sb = JSON.parse(await evaluate(`(async () => {
    const CATS = ["sponsor","selfpromo","interaction","intro","outro"];
    const id = new URLSearchParams(location.search).get("v") || "";
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id));
    const p = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 5);
    let segs = [];
    try {
      const res = await fetch("https://sponsor.ajay.app/api/skipSegments/" + p + "?categories=" + encodeURIComponent(JSON.stringify(CATS)));
      if (res.ok) {
        const data = await res.json();
        const hit = Array.isArray(data) ? data.find((e) => e && e.videoID === id) : null;
        segs = hit ? hit.segments : [];
      }
    } catch (e) { return JSON.stringify({ error: String(e && e.message || e) }); }
    segs = segs.filter((s) => CATS.includes(s.category) && (s.actionType || "skip") === "skip");
    const host = document.querySelector('#movie_player [data-hs-hud]');
    const marks = host && host.shadowRoot ? host.shadowRoot.querySelectorAll('.sb-mark').length : -1;
    window.__sbSegEnd = segs.length ? segs[0].segment[1] : null;
    window.__sbSegStart = segs.length ? segs[0].segment[0] : null;
    return JSON.stringify({ apiCount: segs.length, marks, first: segs.length ? [segs[0].segment[0], segs[0].segment[1], segs[0].category] : null });
  })()`));
  let sbSkipped = null;
  if (sb.apiCount > 0 && sb.marks === sb.apiCount) {
    await evaluate(`(() => { const v = document.querySelector('#movie_player video'); v.currentTime = Math.max(0, window.__sbSegStart - 1); if (v.paused) v.play().catch(() => {}); return true; })()`);
    sbSkipped = await waitFor("window.__sbSegEnd != null && document.querySelector('#movie_player video').currentTime > window.__sbSegEnd - 0.3", 6000);
  }
  phase("sponsorblock", !sb.error && sb.marks === sb.apiCount && (sb.apiCount === 0 || sbSkipped === true), { ...sb, sbSkipped });

  // Wheel back to the top: the video must be given back to the page AT ITS
  // ORIGINAL SIZE (a class-only check passed while the box stayed mini).
  // First sabotage the two signed-in failure modes: YouTube detaches our
  // slot, and YouTube's sizing writes mini dimensions inline on the wrapper.
  await evaluate(`(() => {
    const s = document.querySelector('[data-hs-slot]');
    if (s) s.remove();
    const w = document.querySelector('#movie_player').querySelector(':scope > :has(>video)');
    if (w) { w.style.width = '400px'; w.style.height = '225px'; }
    return true;
  })()`);
  const slotBefore = await evaluate(`(() => { const s = document.querySelector('[data-hs-slot]'); const r = s ? s.getBoundingClientRect() : null; return { present: !!s, connected: s ? s.isConnected : null, bottom: r ? Math.round(r.bottom) : null, sabotaged: true }; })()`);
  for (let i = 0; i < 12; i++) {
    await mouse({ type: "mouseWheel", x: 640, y: 400, deltaX: 0, deltaY: -200 });
    await sleep(180);
  }
  await sleep(1200);
  const restored = JSON.parse(await evaluate(`(() => {
    const box = document.querySelector('#movie_player');
    const r = box.getBoundingClientRect();
    const v = box.querySelector('video').getBoundingClientRect();
    const wrap2 = box.querySelector(':scope > :has(>video)');
    return JSON.stringify({ pinned: box.classList.contains('hs-pinned'), left: Math.round(r.left), top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), videoW: Math.round(v.width), videoH: Math.round(v.height), inlineWidth: box.style.width || null, slotPresent: !!document.querySelector('[data-hs-slot]'), wrapInline: wrap2 ? (wrap2.style.width || '') + 'x' + (wrap2.style.height || '') : 'direct-video' });
  })()`));
  const unpinOk = restored.pinned === false && restored.w >= start.w - 60 && restored.h >= start.h - 60 && restored.videoW >= start.w - 80;
  phase("unpin", unpinOk, { scrollY: await evaluate("Math.round(scrollY)"), slotBefore, restored, orig: { w: start.w, h: start.h } });
  await shot("mini-real-restored.png");

  console.log("EXCEPTIONS " + JSON.stringify(exceptions));
  phase("no-exceptions", exceptions.length === 0, { count: exceptions.length });
} catch (err) {
  console.log("PHASE infra FAIL " + JSON.stringify({ error: String(err && err.message || err) }));
  try { page && page.close(); browser && browser.close(); } catch { /* ignore */ }
  child.kill("SIGKILL");
  await rm(profile, { recursive: true, force: true });
  process.exit(1);
}
try { page.close(); browser.close(); } catch { /* ignore */ }
child.kill("SIGKILL");
await sleep(200);
await rm(profile, { recursive: true, force: true });
