// Two fast navigations in a row. The second video must win, and the first
// one's work must not land on it.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { start } from "./lib/harness.mjs";

let h;

before(async () => {
  h = await start();
}, { timeout: 90000 });

after(async () => {
  if (h) await h.close();
});

test("a quick double navigation leaves the last video locked", async () => {
  await h.navigate("https://www.youtube.com/watch?v=RACE00000001&mode=normal");
  await h.waitForRate(2);
  await h.hudClick("normal");
  await h.waitForRate(1);

  await h.evaluate("history.pushState({}, '', '/watch?v=RACE00000002&mode=normal')");
  await h.sleep(80);
  await h.evaluate("history.pushState({}, '', '/watch?v=RACE00000003&mode=normal')");

  assert.equal(await h.waitForRate(2, 12000), 2);
  const id = await h.evaluate("new URL(location.href).searchParams.get('v')");
  assert.equal(id, "RACE00000003");
  assert.equal(await h.rate(), 2);
});

test("the 1x button on the last video still gives 1x", async () => {
  await h.hudClick("normal");
  assert.equal(await h.waitForRate(1), 1);
});
