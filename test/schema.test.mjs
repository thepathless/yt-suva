import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

function loadSchema() {
  const code = readFileSync(new URL("../options/schema.js", import.meta.url), "utf8");
  const sandbox = { globalThis: {} };
  sandbox.globalThis.HS = {};
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  return sandbox.globalThis.HS.schema;
}

const S = loadSchema();

test("schema loads", () => {
  assert.ok(S);
  assert.equal(S.sections.length, 4);
});

test("every section has rows", () => {
  S.sections.forEach((section) => {
    assert.ok(S.sectionRows(section.id).length > 0, "empty section: " + section.id);
  });
});

test("ids are unique and every row has a label", () => {
  const seen = new Set();
  S.rows.forEach((row) => {
    assert.ok(!seen.has(row.id), "duplicate id: " + row.id);
    seen.add(row.id);
    assert.ok(row.label && row.label.length > 2, "row without a label: " + row.id);
    assert.ok(row.section && S.sections.some((s) => s.id === row.section), "row in a missing section: " + row.id);
  });
});

test("defaults are valid for their own rows", () => {
  const d = S.defaults();
  Object.keys(d).forEach((id) => {
    if (id === "v") return;
    const res = S.check(id, d[id]);
    assert.equal(res.ok, true, "bad default for " + id + ": " + res.error);
  });
});

test("check rejects bad values", () => {
  assert.equal(S.check("speed.default", "fast").ok, false);
  assert.equal(S.check("speed.default", 99).ok, false);
  assert.equal(S.check("speed.step", 0).ok, false);
  assert.equal(S.check("hud.corner", "middle").ok, false);
  assert.equal(S.check("hud.enabled", "yes").ok, false);
  assert.equal(S.check("speed.presets", []).ok, false);
  assert.equal(S.check("adv.reset", true).ok, false);
  assert.equal(S.check("nope.nope", 1).ok, false);
});

test("check accepts good values and cleans lists", () => {
  const one = S.check("speed.default", "2.5");
  assert.equal(one.ok, true);
  assert.equal(one.value, 2.5);
  const presets = S.check("speed.presets", [1, 2, "3", 99, "x"]);
  assert.equal(presets.ok, true);
  assert.equal(presets.value.join(","), "1,2,3");
});

test("the defaults the user asked for are there", () => {
  const d = S.defaults();
  assert.equal(d["speed.default"], 2);
  assert.equal(d["speed.lock"], true);
  assert.equal(d["hud.enabled"], true);
  assert.equal(d["player.mini"], true);
  assert.equal(d["loop.marks"], true);
  assert.equal(d["sb.enabled"], true);
  assert.equal(d["ryd.enabled"], true);
});
