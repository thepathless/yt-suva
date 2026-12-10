// One table for every option. The options page, the defaults, validation and
// the tests all read this file. Add a row to add an option.
(function () {
  const HS = (globalThis.HS = globalThis.HS || {});

  const sections = [
    { id: "speed", title: "Speed", help: "The speed we hold, the buttons and the limits." },
    { id: "player", title: "Player", help: "The pill inside the player, the loop marks and the mini player." },
    { id: "extras", title: "Extras", help: "SponsorBlock skipping and dislike counts. Segment data: SponsorBlock (CC BY-NC-SA 3.0). Dislike counts: returnyoutubedislike.com." },
    { id: "advanced", title: "Advanced", help: "Pause the extension or go back to the defaults." },
  ];

  const settings = [
    // ---- speed -----------------------------------------------------------
    {
      id: "speed.default",
      section: "speed",
      type: "number",
      default: 2,
      min: 0.25,
      max: 16,
      step: 0.05,
      label: "Locked speed",
      help: "The speed of every new video. 2 means 2x.",
    },
    {
      id: "speed.lock",
      section: "speed",
      type: "boolean",
      default: true,
      label: "Hold the speed",
      help: "Put the speed back when YouTube or you change it.",
    },
    {
      id: "speed.presets",
      section: "speed",
      type: "presets",
      default: [1, 1.25, 1.5, 1.75, 2, 2.5, 3],
      label: "Quick speeds",
      help: "The buttons in the toolbar popup.",
    },
    {
      id: "speed.step",
      section: "speed",
      type: "number",
      default: 0.1,
      min: 0.05,
      max: 1,
      step: 0.05,
      label: "Button step",
      help: "How much the + and - buttons change the speed.",
    },
    {
      id: "speed.min",
      section: "speed",
      type: "number",
      default: 0.25,
      min: 0.25,
      max: 4,
      step: 0.05,
      label: "Minimum speed",
      help: "The - button stops here.",
    },
    {
      id: "speed.max",
      section: "speed",
      type: "number",
      default: 4,
      min: 0.5,
      max: 16,
      step: 0.05,
      label: "Maximum speed",
      help: "The + button stops here. YouTube may clamp it lower.",
    },

    // ---- player ----------------------------------------------------------
    {
      id: "hud.enabled",
      section: "player",
      type: "boolean",
      default: true,
      label: "Show the pill",
      help: "The small control row inside the player.",
    },
    {
      id: "hud.corner",
      section: "player",
      type: "select",
      default: "br",
      label: "Pill corner",
      help: "",
      options: [
        { value: "br", label: "Bottom right" },
        { value: "bl", label: "Bottom left" },
        { value: "tr", label: "Top right" },
        { value: "tl", label: "Top left" },
      ],
    },
    {
      id: "hud.opacity",
      section: "player",
      type: "number",
      default: 0.85,
      min: 0.2,
      max: 1,
      step: 0.05,
      label: "Pill opacity",
      help: "It turns solid when you point at it.",
    },
    {
      id: "player.mini",
      section: "player",
      type: "boolean",
      default: true,
      label: "Mini player on scroll",
      help: "The video moves to the corner when you scroll to the comments.",
    },
    {
      id: "player.miniWidth",
      section: "player",
      type: "number",
      default: 400,
      min: 280,
      max: 720,
      step: 10,
      label: "Mini player width",
      help: "In pixels. The height follows at 16:9.",
    },
    {
      id: "sb.enabled",
      section: "extras",
      type: "boolean",
      default: true,
      label: "Skip sponsors",
      help: "SponsorBlock: auto-skip sponsor, self-promo, interaction, intro and outro segments, marked on the progress line.",
    },
    {
      id: "ryd.enabled",
      section: "extras",
      type: "boolean",
      default: true,
      label: "Show dislike count",
      help: "Return YouTube Dislike: the dislike count next to the dislike button.",
    },
    {
      id: "loop.marks",
      section: "player",
      type: "boolean",
      default: true,
      label: "Show the loop marks",
      help: "A thin band over the progress bar for the A and B points.",
    },

    // ---- advanced --------------------------------------------------------
    {
      id: "adv.masterPause",
      section: "advanced",
      type: "boolean",
      default: false,
      label: "Pause everything",
      help: "No speed change, no pill, no mini player.",
    },
    { id: "adv.reset", section: "advanced", type: "action", default: null, label: "Reset everything", help: "Back to the defaults." },
  ];

  const byId = Object.create(null);
  settings.forEach((row) => {
    byId[row.id] = row;
  });

  function defaults() {
    const out = { v: 1 };
    settings.forEach((row) => {
      if (row.type === "action") return;
      out[row.id] = Array.isArray(row.default) ? row.default.slice() : row.default;
    });
    return out;
  }

  function sectionRows(sectionId) {
    return settings.filter((r) => r.section === sectionId);
  }

  /** Validate one value against its row. Returns {ok, value, error}. */
  function check(id, value) {
    const row = byId[id];
    if (!row) return { ok: false, error: "Unknown option: " + id };
    if (row.type === "action") return { ok: false, error: "Not a stored option: " + id };
    if (row.type === "boolean") {
      if (typeof value !== "boolean") return { ok: false, error: id + " must be true or false" };
      return { ok: true, value };
    }
    if (row.type === "number") {
      const n = Number(value);
      if (!Number.isFinite(n)) return { ok: false, error: id + " must be a number" };
      if (n < row.min || n > row.max) return { ok: false, error: id + " must be between " + row.min + " and " + row.max };
      return { ok: true, value: n };
    }
    if (row.type === "select") {
      const found = (row.options || []).some((o) => o.value === value);
      if (!found) return { ok: false, error: id + " has an unknown value" };
      return { ok: true, value };
    }
    if (row.type === "presets") {
      if (!Array.isArray(value) || !value.length) return { ok: false, error: id + " must be a non-empty list" };
      const clean = value
        .map((n) => Number(n))
        .filter((n) => Number.isFinite(n) && n >= 0.25 && n <= 16)
        .map((n) => Math.round(n * 100) / 100);
      if (!clean.length) return { ok: false, error: id + " has no usable speeds" };
      return { ok: true, value: clean };
    }
    return { ok: false, error: "Unknown option type for " + id };
  }

  HS.schema = { version: 1, sections, rows: settings, byId, defaults, sectionRows, check };
})();
