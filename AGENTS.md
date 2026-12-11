# AGENTS.md — yt-suva

A plain Manifest V3 extension for Chrome/Chromium YouTube. No bundler, no
dependencies, no service worker: files load from disk exactly as listed in
`manifest.json`. `README.md` is the user-facing doc; this file is the traps.

## Commands

- `npm test` — all 39 tests. Runs the real extension in headless Chrome.
- One file: `node --test test/run.test.mjs` (add `--test-concurrency=1` when
  running several; each file spawns its own browser).
- The harness needs a Chromium browser (`HS_BROWSER`, then `HS_HELIUM`, default
  `/opt/google/chrome/chrome`) and `openssl`. If every test dies after ~25 s
  with "Browser did not open its debug port", the binary is missing — not the
  code. Do not weaken or delete tests to work around that.
- Branded Chrome ignores `--load-extension` since 137. The harness also loads
  the unpacked extension over CDP (`Extensions.loadUnpacked`), and that is the
  path Chrome uses. Keep both: Chromium and Helium still load the flag.
- `npm run chrome` opens a test window on a separate profile with the current
  folder loaded (`scripts/open-chrome.mjs`, port 9555). `loadUnpacked` does not
  survive a browser restart; rerun it after a change to reload the extension.

## Load order is the dependency graph

Every file is an IIFE that attaches to `globalThis.HS`; there are no imports.
`manifest.json` `content_scripts.js` order is the load order. Adding a file
means inserting it in the right position there (and in the release zip). A new
feature file must come after `src/core/registry.js`; `options/schema.js` must
come before `src/core/store.js`.

Two worlds: the isolated content script cannot touch YouTube's player object,
so `src/main-world/bridge.js` runs in the MAIN world and answers
`postMessage` (`TAG = "yt-suva"`). Speed writes go through that bridge.

## Where things live

- **Every setting:** one row in `options/schema.js`. Defaults, validation, the
  options page and the tests all read that table. Add a row, not a parser.
  Stored as one flat object under `chrome.storage.local["settings"]`; message
  types in `src/core/names.js`.
- **DOM hooks:** only `src/core/selectors.js`, ids/tags only. No `yt-spec-*`
  or `#player-container-*` classes — the selector test enforces this. When the
  pill or mini player breaks after a YouTube change, fix a selector here first.
- **Features:** registered on `HS.registry`; a hook that throws is logged once
  and skipped, so one broken feature must never take down the page.
- **Pill UI:** a shadow root inside `#movie_player` (`[data-hs-hud]`); tests
  reach it via `host.shadowRoot`. Keep it out of `body`.

## Test environment

Each test file starts headless Chromium plus a local HTTPS server spoofed as
`www.youtube.com` via `--host-resolver-rules`, serving
`test/fixtures/player.html` and `test/fixtures/clip.webm`. `?mode=` selects
fixture behavior: `normal`, `clamp`, `gated`, `fight`, `swap`. New behavior
needs a new fixture mode plus a helper in `test/lib/harness.mjs`; tests never
hit the real YouTube. The harness retries the first navigation once because
headless Chromium aborts it — keep that retry.

## Release

`manifest.json` and `package.json` versions must stay in sync.
`dist/yt-suva-<version>.zip` is a hand-made snapshot (manifest, src,
options, popup, icons, README); no script builds it, so regenerate or remove a
stale zip when the version changes.
