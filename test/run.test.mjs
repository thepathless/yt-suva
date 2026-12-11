import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { start } from "./lib/harness.mjs";

let h;
const url = (vid, mode) => "https://www.youtube.com/watch?v=" + vid + "&mode=" + (mode || "normal");

before(async () => {
  h = await start();
}, { timeout: 90000 });

after(async () => {
  if (h) await h.close();
});

test("the lock applies 2x and the buttons sit inside the player", async () => {
  await h.navigate(url("LOCK00000001"));
  assert.equal(await h.waitForRate(2), 2);
  assert.equal(await h.evaluate("!!document.querySelector('#movie_player [data-hs-hud]')"), true);
  for (const name of ["minus", "plus", "normal", "a", "b", "clear"]) {
    assert.equal(await h.hudClick(name), "ok", "missing button: " + name);
  }
  const spot = JSON.parse(
    await h.evaluate(`(() => {
      const p = document.querySelector('#movie_player').getBoundingClientRect();
      const host = document.querySelector('#movie_player [data-hs-hud]');
      const pill = host.shadowRoot.querySelector('.pill').getBoundingClientRect();
      return JSON.stringify({
        inside: pill.left >= p.left && pill.top >= p.top && pill.right <= p.right && pill.bottom <= p.bottom,
        rightGap: Math.round(p.right - pill.right),
        bottomGap: Math.round(p.bottom - pill.bottom),
      });
    })()`)
  );
  assert.equal(spot.inside, true, "the pill left the player box");
  assert.ok(spot.rightGap <= 40, "pill is not at the right edge: " + spot.rightGap);
  assert.equal(await h.evaluate("document.querySelectorAll('body > [data-hs-hud]').length"), 0);
});

test("the 1x button drops to normal and holds, then locks back", async () => {
  await h.navigate(url("ONE000000001"));
  await h.waitForRate(2);
  assert.equal(await h.hudClick("normal"), "ok");
  assert.equal(await h.waitForRate(1), 1);
  await h.sleep(900);
  assert.equal(await h.rate(), 1, "the drop must hold at 1x");
  await h.hudClick("normal");
  assert.equal(await h.waitForRate(2), 2);
  await h.sleep(700);
  assert.equal(await h.rate(), 2);
});

test("the + and - buttons change the speed and the lock keeps it", async () => {
  await h.navigate(url("STEP00000001"));
  await h.waitForRate(2);
  await h.hudClick("plus");
  assert.equal(await h.waitForRate(2.1, 5000), 2.1);
  await h.sleep(800);
  assert.equal(await h.rate(), 2.1, "the lock must not undo our own step");
  assert.equal(await h.hudText(".speed"), "2.1×");
  await h.hudClick("minus");
  assert.equal(await h.waitForRate(2, 5000), 2);
  await h.sleep(600);
  assert.equal(await h.rate(), 2);
});

test("keyboard presses do nothing now", async () => {
  await h.navigate(url("KEYOFF000001"));
  await h.waitForRate(2);
  await h.key("r");
  await h.key("]");
  await h.key("[");
  await h.sleep(600);
  assert.equal(await h.rate(), 2, "a key press changed the speed");
});

test("the loop marks a part and jumps back at B", async () => {
  await h.navigate(url("LOOP00000001"));
  await h.waitForRate(2);
  const ready = await h.waitForFn("!!window.__hsFixture && document.querySelector('#movie_player video').duration > 1", 8000);
  assert.equal(ready, true, "the test video did not load");

  await h.evaluate("window.__hsFixture.seek(5)");
  await h.sleep(200);
  assert.equal(await h.hudClick("a"), "ok");
  assert.equal(await h.hudText('[data-hs-btn="a"]'), "A 0:05");

  await h.evaluate("window.__hsFixture.seek(12)");
  await h.sleep(200);
  await h.hudClick("b");
  assert.equal(await h.hudText('[data-hs-btn="b"]'), "B 0:12");
  const markerOn = await h.evaluate(`(() => {
    const host = document.querySelector('#movie_player [data-hs-hud]');
    return host.shadowRoot.querySelector('.marker').classList.contains('show');
  })()`);
  assert.equal(markerOn, true, "the A-B band is not shown");

  await h.evaluate("window.__hsFixture.seek(20)");
  const jumped = await h.waitForFn("window.__hsFixture.time() < 6", 4000);
  assert.equal(jumped, true, "playback did not jump back to A, at " + (await h.evaluate("window.__hsFixture.time()")));

  await h.hudClick("clear");
  assert.equal(await h.hudText('[data-hs-btn="a"]'), "Set A");
  await h.evaluate("window.__hsFixture.seek(20)");
  await h.sleep(400);
  assert.ok((await h.evaluate("window.__hsFixture.time()")) > 15, "the loop still ran after Clear");
});

test("the loop clears on the next video", async () => {
  await h.evaluate("window.__hsFixture.seek(3)");
  await h.hudClick("a");
  await h.evaluate("window.__hsFixture.seek(9)");
  await h.hudClick("b");
  await h.navigate(url("LOOP00000002"));
  await h.waitForRate(2);
  assert.equal(await h.hudText('[data-hs-btn="a"]'), "Set A");
  assert.equal(await h.hudText('[data-hs-btn="b"]'), "Set B");
});

test("the mini player pins on scroll and gives the page height back", async () => {
  await h.navigate(url("MINI00000001"));
  await h.waitForRate(2);
  await h.waitForFn("!!window.__hsFixture && document.querySelector('#movie_player video').duration > 1", 8000);
  await h.evaluate("window.__v0 = document.querySelector('#movie_player video'); window.__v0.currentTime = 3; true");
  const heightBefore = await h.evaluate("document.documentElement.scrollHeight");

  await h.scrollTo(900);
  await h.sleep(600);
  assert.equal(await h.evaluate("document.querySelector('#movie_player').classList.contains('hs-pinned')"), true);

  const box = JSON.parse(
    await h.evaluate(`(() => {
      const r = document.querySelector('#movie_player').getBoundingClientRect();
      return JSON.stringify({
        right: Math.round(document.documentElement.clientWidth - r.right),
        bottom: Math.round(document.documentElement.clientHeight - r.bottom),
        width: Math.round(r.width),
        height: Math.round(r.height),
        position: getComputedStyle(document.querySelector('#movie_player')).position,
      });
    })()`)
  );
  assert.equal(box.position, "fixed");
  assert.ok(box.right >= 8 && box.right <= 24, "not at the right edge: " + box.right);
  assert.ok(box.bottom >= 8 && box.bottom <= 24, "not at the bottom edge: " + box.bottom);
  assert.equal(box.width, 400, "wrong width");
  assert.ok(Math.abs(box.height - 225) <= 3, "wrong height: " + box.height);

  const heightAfter = await h.evaluate("document.documentElement.scrollHeight");
  assert.ok(Math.abs(heightAfter - heightBefore) <= 60, "page height changed: " + heightBefore + " -> " + heightAfter);
  assert.equal(await h.evaluate("window.__v0 === document.querySelector('#movie_player video')"), true, "the video was replaced");
  assert.equal(await h.rate(), 2, "the speed was lost");
  const time = await h.evaluate("window.__v0.currentTime");
  assert.ok(time >= 2.9 && time <= 3.6, "the video restarted on pin, at " + time);

  await h.scrollTo(0);
  await h.sleep(600);
  assert.equal(await h.evaluate("document.querySelector('#movie_player').classList.contains('hs-pinned')"), false);
});

test("the mini player closes and does not come back until the next video", async () => {
  await h.navigate(url("MINI00000002"));
  await h.waitForRate(2);
  await h.scrollTo(900);
  await h.sleep(600);
  assert.equal(await h.evaluate("document.querySelector('#movie_player').classList.contains('hs-pinned')"), true);
  await h.hudClick("unpin");
  await h.sleep(400);
  assert.equal(await h.evaluate("document.querySelector('#movie_player').classList.contains('hs-pinned')"), false);
  await h.scrollTo(1000);
  await h.sleep(500);
  assert.equal(await h.evaluate("document.querySelector('#movie_player').classList.contains('hs-pinned')"), false, "it came back after the user closed it");

  await h.navigate(url("MINI00000003"));
  await h.waitForRate(2);
  await h.scrollTo(900);
  await h.sleep(600);
  assert.equal(await h.evaluate("document.querySelector('#movie_player').classList.contains('hs-pinned')"), true, "a new video must pin again");
});

test("the mini player activates only after scrolling past half the video height", async () => {
  await h.navigate(url("MINI50000001"));
  await h.waitForRate(2);
  await h.waitForFn("!!window.__hsFixture && document.querySelector('#movie_player video').duration > 1", 8000);
  const playerH = await h.evaluate("document.querySelector('#movie_player').getBoundingClientRect().height");
  assert.ok(playerH > 100, "fixture player height not sane: " + playerH);

  await h.scrollTo(Math.round(playerH * 0.25));
  await h.sleep(700);
  assert.equal(await h.evaluate("document.querySelector('#movie_player').classList.contains('hs-pinned')"), false, "pinned before half the video scrolled past");

  await h.scrollTo(Math.round(playerH * 0.7));
  await h.sleep(700);
  assert.equal(await h.evaluate("document.querySelector('#movie_player').classList.contains('hs-pinned')"), true, "not pinned after 70% of the video scrolled past");

  await h.scrollTo(0);
  await h.sleep(600);
  assert.equal(await h.evaluate("document.querySelector('#movie_player').classList.contains('hs-pinned')"), false, "did not give the video back at the top");
});

test("the mini player can be dragged to a new spot", async () => {
  await h.navigate(url("MINIDRAG0001"));
  await h.waitForRate(2);
  await h.scrollTo(900);
  await h.sleep(600);
  assert.equal(await h.evaluate("document.querySelector('#movie_player').classList.contains('hs-pinned')"), true);
  const before = JSON.parse(
    await h.evaluate(`(() => {
      const r = document.querySelector('#movie_player').getBoundingClientRect();
      return JSON.stringify({ left: Math.round(r.left), top: Math.round(r.top) });
    })()`)
  );
  await h.evaluate(`(() => {
    const box = document.querySelector('#movie_player');
    const r = box.getBoundingClientRect();
    const x0 = r.left + 100, y0 = r.top + 60;
    box.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x0, clientY: y0, pointerId: 7, button: 0 }));
    window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x0 - 180, clientY: y0 - 120, pointerId: 7 }));
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x0 - 180, clientY: y0 - 120, pointerId: 7 }));
    return true;
  })()`);
  await h.sleep(400);
  const after = JSON.parse(
    await h.evaluate(`(() => {
      const r = document.querySelector('#movie_player').getBoundingClientRect();
      return JSON.stringify({ left: Math.round(r.left), top: Math.round(r.top), vw: innerWidth, vh: innerHeight, width: Math.round(r.width), height: Math.round(r.height) });
    })()`)
  );
  assert.equal(await h.evaluate("document.querySelector('#movie_player').classList.contains('hs-pinned')"), true, "dragging unpinned the player");
  assert.ok(after.left <= before.left - 120, "did not drag left: " + before.left + " -> " + after.left);
  assert.ok(after.top <= before.top - 60, "did not drag up: " + before.top + " -> " + after.top);
  assert.ok(after.left >= 0 && after.top >= 0 && after.left + after.width <= after.vw + 2 && after.top + after.height <= after.vh + 2, "dragged outside the viewport: " + JSON.stringify(after));
});

test("the mini player shows a youtube-style progress indicator", async () => {
  await h.navigate(url("MINIPROG0001"));
  await h.waitForRate(2);
  await h.waitForFn("!!window.__hsFixture && document.querySelector('#movie_player video').duration > 1", 8000);
  await h.evaluate("window.__hsFixture.seek(15)");
  await h.sleep(300);
  await h.scrollTo(900);
  await h.sleep(800);
  assert.equal(await h.evaluate("document.querySelector('#movie_player').classList.contains('hs-pinned')"), true);
  const got = JSON.parse(
    await h.evaluate(`(() => {
      const host = document.querySelector('#movie_player [data-hs-hud]');
      const fill = host.shadowRoot.querySelector('.mini-progress-fill');
      const track = host.shadowRoot.querySelector('.mini-progress');
      const v = document.querySelector('#movie_player video');
      return JSON.stringify({
        pct: parseFloat(fill.style.width || "0"),
        trackDisplay: getComputedStyle(track).display,
        expected: v.duration > 0 ? (15 / v.duration) * 100 : 0,
      });
    })()`)
  );
  assert.equal(got.trackDisplay, "block", "progress track is not shown while pinned");
  assert.ok(Math.abs(got.pct - got.expected) <= 5, "progress " + got.pct + "% != expected " + got.expected + "%");
});

test("the mini player pause button toggles playback and pip does not throw", async () => {
  await h.navigate(url("MINIPAUSE001"));
  await h.waitForRate(2);
  await h.waitForFn("!!window.__hsFixture && document.querySelector('#movie_player video').duration > 1", 8000);
  await h.evaluate("document.querySelector('#movie_player video').pause(); true");
  await h.scrollTo(900);
  await h.sleep(600);
  assert.equal(await h.evaluate("document.querySelector('#movie_player').classList.contains('hs-pinned')"), true);

  assert.equal(await h.hudClick("playpause"), "ok", "no play/pause button in the pinned pill");
  assert.equal(await h.waitForFn("document.querySelector('#movie_player video').paused === false", 5000), true, "play button did not play");
  assert.equal(await h.hudText('[data-hs-btn="playpause"]'), "❚❚");
  assert.equal(await h.hudClick("playpause"), "ok");
  assert.equal(await h.waitForFn("document.querySelector('#movie_player video').paused === true", 5000), true, "pause button did not pause");

  assert.equal(await h.hudClick("pip"), "ok", "no picture-in-picture button in the pinned pill");
  await h.sleep(700);
  assert.equal(await h.evaluate("!!document.querySelector('#movie_player video')"), true, "video left the player box after pip click");
  assert.equal(await h.evaluate("!!document.querySelector('#movie_player [data-hs-hud]')"), true, "hud gone after pip click");
});

test("a speed that YouTube forces later is put back", async () => {
  await h.navigate(url("FIGHT0000001", "fight"));
  assert.equal(await h.waitForRate(2), 2);
  await h.sleep(2300);
  assert.equal(await h.rate(), 2);
});

test("a gated player method falls back to the video element", async () => {
  await h.navigate(url("GATE00000001", "gated"));
  assert.equal(await h.waitForRate(2), 2);
  assert.ok((await h.evaluate("window.__hsFixture.calls.length")) > 0, "the player method was tried");
});

test("a site clamp stops after the retry budget and stays at 1.5x", async () => {
  await h.navigate(url("CLAMP0000001", "clamp"));
  assert.equal(await h.waitForRate(1.5, 14000), 1.5);
  await h.sleep(2500);
  assert.equal(await h.rate(), 1.5, "the speed must not ping-pong");
});

test("a swapped video element is re-locked", async () => {
  await h.navigate(url("SWAP00000001", "swap"));
  assert.equal(await h.waitForFn("window.__hsFixture.swapped === true", 6000), true, "the fixture did not swap the video");
  assert.equal(await h.waitForRate(2, 12000), 2);
});

test("sponsorblock skips a sponsor segment", async () => {
  await h.navigate(url("SB0000000001"));
  await h.waitForRate(2);
  await h.waitForFn("!!window.__hsFixture && document.querySelector('#movie_player video').duration > 1", 8000);
  const marksReady = await h.waitForFn(
    "document.querySelector('#movie_player [data-hs-hud]').shadowRoot.querySelectorAll('.sb-mark').length >= 2",
    8000
  );
  assert.equal(marksReady, true, "no sponsor segments were fetched/rendered");
  await h.evaluate("window.__hsFixture.seek(23)");
  await h.evaluate("document.querySelector('#movie_player video').play().catch(() => {}); true");
  const jumped = await h.waitForFn("window.__hsFixture.time() > 27.2", 6000);
  assert.equal(jumped, true, "playback never skipped past the sponsor segment, at " + (await h.evaluate("window.__hsFixture.time()")));
});

test("sponsorblock marks segments with category colors", async () => {
  await h.navigate(url("SB0000000002"));
  await h.waitForRate(2);
  await h.waitForFn("!!window.__hsFixture && document.querySelector('#movie_player video').duration > 1", 8000);
  const ready = await h.waitForFn(
    "document.querySelector('#movie_player [data-hs-hud]').shadowRoot.querySelectorAll('.sb-mark').length >= 2",
    8000
  );
  assert.equal(ready, true, "segment marks did not render");
  const marks = JSON.parse(
    await h.evaluate(`(() => {
      const host = document.querySelector('#movie_player [data-hs-hud]');
      return JSON.stringify([...host.shadowRoot.querySelectorAll('.sb-mark')].map((m) => ({
        left: parseFloat(m.style.left || "0"),
        width: parseFloat(m.style.width || "0"),
        bg: getComputedStyle(m).backgroundColor,
      })));
    })()`)
  );
  const sponsor = marks.find((m) => m.bg === "rgb(0, 212, 0)");
  assert.ok(sponsor, "no green sponsor mark: " + JSON.stringify(marks));
  assert.ok(Math.abs(sponsor.left - 80) <= 1.5, "sponsor mark left off: " + sponsor.left);
  assert.ok(Math.abs(sponsor.width - 10) <= 1.5, "sponsor mark width off: " + sponsor.width);
  assert.ok(marks.some((m) => m.bg === "rgb(204, 0, 255)"), "no magenta interaction mark: " + JSON.stringify(marks));
});

test("dislike count shows in the dislike button", async () => {
  await h.navigate(url("RYD000000001"));
  await h.waitForRate(2);
  const shown = await h.waitForFn(
    "!!document.querySelector('dislike-button-view-model button [data-hs-dislike]')",
    8000
  );
  assert.equal(shown, true, "no dislike count span was added");
  const text = await h.evaluate("document.querySelector('dislike-button-view-model button [data-hs-dislike]').textContent");
  assert.equal(text, "6.8K");
});

test("dislike count absent when the votes API fails", async () => {
  await h.navigate(url("FAIL50000001"));
  await h.waitForRate(2);
  await h.sleep(2500);
  assert.equal(
    await h.evaluate("!!document.querySelector('dislike-button-view-model button [data-hs-dislike]')"),
    false,
    "a count span appeared despite the API failure"
  );
  assert.equal(await h.rate(), 2, "the failed fetch disturbed playback");
});

test("sponsorblock marks clear on a video with no segments", async () => {
  await h.navigate(url("SB0000000003"));
  await h.waitForRate(2);
  const shown = await h.waitForFn(
    "document.querySelector('#movie_player [data-hs-hud]').shadowRoot.querySelectorAll('.sb-mark').length >= 2",
    8000
  );
  assert.equal(shown, true, "marks never rendered on the segmented video");
  await h.navigate(url("NOSEG0000001"));
  await h.waitForRate(2);
  const cleared = await h.waitForFn(
    "document.querySelector('#movie_player [data-hs-hud]').shadowRoot.querySelectorAll('.sb-mark').length === 0",
    8000
  );
  assert.equal(cleared, true, "stale marks from the previous video stayed visible");
});

test("our own code logs no uncaught errors", async () => {
  const lines = h
    .console()
    .split("\n")
    .filter((line) => /EXCEPTION/.test(line) || /yt-suva/.test(line));
  assert.deepEqual(lines, [], "console has errors from our code:\n" + lines.join("\n"));
});
