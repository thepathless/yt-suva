import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { start } from "./lib/harness.mjs";

function loadSelectors() {
  const code = readFileSync(new URL("../src/core/selectors.js", import.meta.url), "utf8");
  const sandbox = { globalThis: {} };
  sandbox.globalThis.HS = {};
  sandbox.document = { querySelector: () => null, querySelectorAll: () => [] };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.globalThis.HS.selectors;
}

const S = loadSelectors();
let h;

before(async () => {
  h = await start();
}, { timeout: 90000 });

after(async () => {
  if (h) await h.close();
});

test("the registry has the hooks we expect", () => {
  const ids = S.list.map((row) => row.id).sort().join(",");
  assert.equal(ids, "dislike-btn,player,video");
  S.list.forEach((row) => {
    assert.ok(row.css && row.css.length > 3, "row without css: " + row.id);
    assert.ok(row.desc, "row without a description: " + row.id);
  });
});

test("no selector uses a generated YouTube class", () => {
  S.list.forEach((row) => {
    assert.ok(!/yt-spec-|#player-container-/.test(row.css), "fragile selector: " + row.id);
  });
});

test("every selector matches the fixture page", async () => {
  await h.navigate("https://www.youtube.com/watch?v=SEL000000001&mode=normal");
  for (const row of S.list) {
    const count = await h.evaluate("document.querySelectorAll(" + JSON.stringify(row.css) + ").length");
    assert.ok(count >= 1, "selector found nothing: " + row.id + " (" + row.css + ")");
  }
});
