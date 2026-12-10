// Feature registry. Every feature is a small object with optional hooks.
// A hook that throws is logged once and never breaks the page.
(function () {
  const HS = (globalThis.HS = globalThis.HS || {});
  const U = HS.util;

  const features = [];
  const broken = Object.create(null);

  function add(feature) {
    if (!feature || !feature.id) throw new Error("feature needs an id");
    features.push(feature);
    return feature;
  }

  function call(feature, hook, arg) {
    const fn = feature[hook];
    if (typeof fn !== "function") return;
    try {
      fn.call(feature, arg);
    } catch (err) {
      if (!broken[feature.id]) {
        broken[feature.id] = 1;
        U.warn("feature:" + feature.id + ":" + hook, err);
      }
    }
  }

  function each(hook, arg) {
    features.forEach((feature) => call(feature, hook, arg));
  }

  HS.registry = {
    add,
    startAll: () => each("init"),
    stopAll: () => each("destroy"),
    onVideo: (meta) => each("onVideo", meta),
    onNav: (meta) => each("onNav", meta),
    onRate: (info) => each("onRate", info),
    onSettings: (next) => each("onSettings", next),
    features,
  };
})();
