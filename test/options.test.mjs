import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { start } from "./lib/harness.mjs";

let h;
let optionsUrl;

before(async () => {
  h = await start();
  optionsUrl = "chrome-extension://" + h.id + "/options/options.html";
}, { timeout: 90000 });

after(async () => {
  if (h) await h.close();
});

test("the extension id matches the manifest key", () => {
  assert.equal(h.id, "hpaoecipmhhoglpaboagmgdpicgomkno");
});

test("the options page shows four sections and their rows", async () => {
  await h.navigate(optionsUrl);
  const nav = await h.evaluate("document.querySelectorAll('#nav .nav-item').length");
  assert.equal(nav, 4, "nav items: " + nav);
  const rows = await h.evaluate("document.querySelectorAll('[data-section=\"speed\"] [data-option]').length");
  assert.ok(rows >= 6, "speed rows: " + rows);
  assert.equal(await h.evaluate("!!document.querySelector('input[data-option=\"speed.default\"]')"), true);
  assert.equal(await h.evaluate("document.querySelectorAll('input[data-option=\"speed.wheel\"]').length"), 0, "the old options are still there");
});

test("a nav click shows another section", async () => {
  await h.evaluate(`(() => {
    const items = document.querySelectorAll('#nav .nav-item');
    items[1].click();
    return true;
  })()`);
  await h.sleep(150);
  assert.equal(await h.evaluate("document.querySelectorAll('input[data-option=\"player.mini\"]').length"), 1);
  await h.evaluate(`(() => {
    document.querySelectorAll('#nav .nav-item')[0].click();
    return true;
  })()`);
  assert.equal(await h.waitForFn("!!document.querySelector('input[data-option=\"speed.default\"]')", 4000), true);
});

test("changing the locked speed autosaves to storage", async () => {
  await h.evaluate(`(() => {
    const input = document.querySelector('input[data-option="speed.default"]');
    input.value = "2.5";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  })()`);
  const value = await h.waitForValue("chrome.storage.local.get('settings').then((r) => r.settings['speed.default'])", 2.5);
  assert.equal(value, 2.5);
});

test("the settings page applies live to the next video", async () => {
  await h.navigate("https://www.youtube.com/watch?v=OPT000000001&mode=normal");
  assert.equal(await h.waitForRate(2.5, 12000), 2.5);
});

test("a reset section restores the defaults", async () => {
  await h.navigate(optionsUrl);
  await h.evaluate("document.querySelector('[data-section=\"speed\"] .reset').click(); true");
  const value = await h.waitForValue("chrome.storage.local.get('settings').then((r) => r.settings['speed.default'])", 2);
  assert.equal(value, 2);
  assert.equal(await h.evaluate("document.querySelector('input[data-option=\"speed.default\"]').value"), "2");
});

test("the popup page loads without errors", async () => {
  await h.navigate("chrome-extension://" + h.id + "/popup/popup.html");
  assert.equal(await h.evaluate("!!document.getElementById('rate')"), true);
  assert.ok((await h.evaluate("document.querySelectorAll('#presets button').length")) >= 5);
  assert.equal(await h.evaluate("document.querySelectorAll('.controls button').length"), 3);
  assert.equal(await h.evaluate("!!document.getElementById('settings')"), true);
  // The lock checkbox shows the stored setting, even with no video tab open.
  const stored = await h.evaluate("chrome.storage.local.get('settings').then((r) => (r.settings && r.settings['speed.lock']) !== false)");
  assert.equal(await h.waitForValue("document.getElementById('lock').checked", stored), stored);
  assert.equal(await h.evaluate("document.getElementById('pill').checked"), true);
});

test("the show-on-video switch hides the pill on the page", async () => {
  await h.navigate(optionsUrl);
  await h.evaluate(`(() => {
    document.querySelectorAll('#nav .nav-item')[1].click();
    return true;
  })()`);
  assert.equal(await h.waitForFn("!!document.querySelector('input[data-option=\"hud.enabled\"]')", 4000), true);
  await h.evaluate("document.querySelector('input[data-option=\"hud.enabled\"]').click(); true");
  await h.waitForValue("chrome.storage.local.get('settings').then((r) => r.settings['hud.enabled'])", false);
  await h.navigate("https://www.youtube.com/watch?v=HUD000000001&mode=normal");
  const hidden = await h.waitForFn(
    `(() => {
      const host = document.querySelector('#movie_player [data-hs-hud]');
      const pill = host && host.shadowRoot && host.shadowRoot.querySelector('.pill');
      return !!pill && getComputedStyle(pill).display === 'none';
    })()`,
    12000
  );
  assert.equal(hidden, true, "the pill is still visible");
  await h.navigate(optionsUrl);
  await h.evaluate(`(() => {
    document.querySelectorAll('#nav .nav-item')[1].click();
    return true;
  })()`);
  assert.equal(await h.waitForFn("!!document.querySelector('input[data-option=\"hud.enabled\"]')", 4000), true);
  await h.evaluate("document.querySelector('input[data-option=\"hud.enabled\"]').click(); true");
  await h.waitForValue("chrome.storage.local.get('settings').then((r) => r.settings['hud.enabled'])", true);
});

test("the extras section toggles persist", async () => {
  await h.navigate(optionsUrl);
  await h.evaluate("document.querySelectorAll('#nav .nav-item')[2].click(); true");
  assert.equal(await h.waitForFn("!!document.querySelector('input[data-option=\"sb.enabled\"]')", 4000), true, "no sb.enabled toggle in extras");
  assert.equal(await h.waitForFn("!!document.querySelector('input[data-option=\"ryd.enabled\"]')", 4000), true, "no ryd.enabled toggle in extras");
  await h.evaluate("document.querySelector('input[data-option=\"sb.enabled\"]').click(); true");
  await h.waitForValue("chrome.storage.local.get('settings').then((r) => r.settings['sb.enabled'])", false);
  await h.evaluate("document.querySelector('input[data-option=\"sb.enabled\"]').click(); true");
  await h.waitForValue("chrome.storage.local.get('settings').then((r) => r.settings['sb.enabled'])", true);
});
