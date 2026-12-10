// The two DOM hooks the extension needs. Ids and tags only: no yt-spec-*
// classes and no visible text. The selector test reads this list.
(function () {
  const HS = (globalThis.HS = globalThis.HS || {});

  const list = [
    { id: "player", css: "#movie_player, .html5-video-player", desc: "The player box. The pill and the mini player use it." },
    { id: "video", css: "#movie_player video, video.html5-main-video", desc: "The video element." },
    { id: "dislike-btn", css: "dislike-button-view-model button", desc: "Dislike buttons (several responsive variants; the count span goes in every one)." },
  ];

  const byId = Object.create(null);
  list.forEach((row) => {
    byId[row.id] = row;
  });

  function first(id) {
    const row = byId[id];
    if (!row) return null;
    try {
      return document.querySelector(row.css);
    } catch (_) {
      return null;
    }
  }

  /** Count the nodes each rule finds. A broken rule shows a 0. */
  function health() {
    return list.map((row) => {
      let count = 0;
      try {
        count = document.querySelectorAll(row.css).length;
      } catch (_) {
        count = -1;
      }
      return { id: row.id, css: row.css, count };
    });
  }

  HS.selectors = { list, byId, first, health };
})();
