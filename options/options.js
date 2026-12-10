// The settings page. Every control is built from options/schema.js.
(function () {
  const HS = (globalThis.HS = globalThis.HS || {});
  const U = HS.util;
  const D = HS.dom;
  const S = HS.schema;

  const nav = document.getElementById("nav");
  const content = document.getElementById("content");
  const savedEl = document.getElementById("saved");

  let active = S.sections[0].id;
  let savedTimer = 0;

  function saved() {
    savedEl.textContent = "Saved";
    savedEl.classList.add("show");
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => savedEl.classList.remove("show"), 1100);
  }

  function failed(message) {
    savedEl.textContent = String(message || "Not saved");
    savedEl.classList.add("show", "bad");
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => savedEl.classList.remove("show", "bad"), 4000);
  }

  function save(id, value) {
    return HS.store.set(id, value).then((res) => {
      if (res.ok) saved();
      else failed(res.error);
      return res;
    });
  }

  // ---- controls ------------------------------------------------------------
  function numberControl(row) {
    const input = D.el("input", { type: "number", attrs: { min: row.min, max: row.max, step: row.step, inputmode: "decimal" } });
    input.dataset.option = row.id;
    input.value = String(HS.store.get(row.id));
    const commit = U.debounce(() => {
      const res = S.check(row.id, Number(input.value));
      if (!res.ok) return failed(res.error);
      save(row.id, res.value);
    }, 300);
    input.addEventListener("input", commit);
    return [input];
  }

  function booleanControl(row) {
    const input = D.el("input", { type: "checkbox", attrs: { role: "switch" } });
    input.dataset.option = row.id;
    input.checked = Boolean(HS.store.get(row.id));
    input.addEventListener("change", () => save(row.id, input.checked));
    return [input];
  }

  function selectControl(row) {
    const select = D.el("select");
    select.dataset.option = row.id;
    (row.options || []).forEach((opt) => {
      const option = D.el("option", { text: opt.label });
      option.value = opt.value;
      if (HS.store.get(row.id) === opt.value) option.selected = true;
      select.appendChild(option);
    });
    select.addEventListener("change", () => save(row.id, select.value));
    return [select];
  }

  function presetsControl(row) {
    const wrap = D.el("div", { class: "chips" });
    (HS.store.get(row.id) || []).forEach((speed) => {
      const remove = D.el("button", { type: "button", text: "×", attrs: { "aria-label": "Remove " + speed } });
      remove.addEventListener("click", () => {
        const next = (HS.store.get(row.id) || []).filter((x) => x !== speed);
        if (next.length) save(row.id, next).then(render);
        else failed("Keep at least one speed");
      });
      wrap.appendChild(D.el("span", { class: "chip" }, [String(speed) + "×", remove]));
    });
    const input = D.el("input", { type: "number", attrs: { min: 0.25, max: 16, step: 0.05, placeholder: "add" } });
    const add = D.el("button", { class: "ghost", type: "button", text: "Add" });
    add.addEventListener("click", () => {
      const value = Number(input.value);
      if (!Number.isFinite(value) || value < 0.25 || value > 16) return failed("Speed must be between 0.25 and 16");
      const next = (HS.store.get(row.id) || []).concat([U.round2(value)]);
      save(row.id, next).then(() => render());
    });
    wrap.appendChild(input);
    wrap.appendChild(add);
    return [wrap];
  }

  function actionControl(row) {
    if (row.id !== "adv.reset") return [];
    const button = D.el("button", { class: "ghost danger", type: "button", text: "Reset every setting" });
    button.addEventListener("click", () => {
      if (!window.confirm("Reset every setting to its default?")) return;
      HS.store.resetAll().then(() => {
        saved();
        render();
      });
    });
    return [button];
  }

  function buildControl(row) {
    switch (row.type) {
      case "boolean":
        return booleanControl(row);
      case "number":
        return numberControl(row);
      case "select":
        return selectControl(row);
      case "presets":
        return presetsControl(row);
      case "action":
        return actionControl(row);
      default:
        return [];
    }
  }

  function rowNode(row) {
    const control = D.el("div", { class: "control" });
    buildControl(row).forEach((node) => control.appendChild(node));
    const label = D.el("div", {}, [
      D.el("div", { class: "label", text: row.label }),
      row.help ? D.el("p", { class: "help", text: row.help }) : null,
    ]);
    return D.el("div", { class: "row", attrs: { "data-option": row.id } }, [label, control]);
  }

  function sectionNode(section) {
    const head = D.el("div", { class: "section-head" }, [
      D.el("div", {}, [D.el("h2", { text: section.title }), D.el("p", { class: "help", text: section.help })]),
    ]);
    const reset = D.el("button", { class: "ghost reset", type: "button", text: "Reset section" });
    reset.addEventListener("click", () => {
      HS.store.resetSection(section.id).then(() => {
        saved();
        render();
      });
    });
    head.appendChild(reset);
    const wrap = D.el("section", { class: "section", attrs: { "data-section": section.id } }, [head]);
    S.sectionRows(section.id).forEach((row) => wrap.appendChild(rowNode(row)));
    return wrap;
  }

  function render() {
    D.clear(nav);
    D.clear(content);
    S.sections.forEach((section) => {
      const item = D.el("button", { class: "nav-item" + (section.id === active ? " active" : ""), type: "button", text: section.title });
      item.addEventListener("click", () => {
        active = section.id;
        render();
      });
      nav.appendChild(item);
    });
    const section = S.sections.filter((s) => s.id === active)[0] || S.sections[0];
    content.appendChild(sectionNode(section));
  }

  HS.store.load().then(() => {
    const wanted = new URLSearchParams(location.search).get("section");
    if (wanted && S.sections.some((s) => s.id === wanted)) active = wanted;
    render();
  });
})();
