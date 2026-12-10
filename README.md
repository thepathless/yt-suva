# yt-suva

A small extension for Google Chrome, Helium and other Chromium browsers. It
holds the video speed, gives you `−` and `+` buttons inside the player, an A–B
loop and a mini player on scroll. Nothing is added under the video, so the like
row and the comments never move.

## Download

Grab `yt-suva-<version>.zip` from the [latest GitHub release](../../releases/latest),
unzip it, then follow "Install in Chrome" (or Helium) below and pick the
unzipped folder. Chrome Web Store publishing is not (yet) how this ships —
the zip + Load unpacked is the install.

## What it does

- **Speed lock.** Every new video starts at the speed you set (2× by default).
  If YouTube changes it, the extension puts it back. It stops after five tries
  and shows "YouTube clamped this speed" instead of fighting.
- **Buttons, no keys.** The pill inside the player has `−`, the speed, `+` and
  `1×`. `1×` drops to normal and releases the lock; press it again to go back
  to your speed. `−` and `+` use the step from settings, and the lock keeps the
  speed you picked until the next video.
- **A–B loop.** `Set A`, `Set B`, `Clear`. A thin yellow band marks the part
  over the progress bar. Playback jumps back to A at B. The loop clears when
  the video changes.
- **Mini player.** Scroll past half of the video's height and the player moves
  to the bottom-right corner; scroll back until half of it is visible again and
  it returns. The page height does not change, and the video does not restart:
  the element is pinned with CSS, not moved in the page. While pinned you can
  drag it anywhere on screen, pause or play from the pill, or press `⧉` to take
  the video out of the page into the floating picture-in-picture window. A
  thin red bar along the bottom shows how much has been played, like
  YouTube's own mini player. `×` closes it until the next video.
- **Skip sponsors.** SponsorBlock segments (sponsor, self-promo, interaction,
  intro, outro) are auto-skipped and marked in color on the progress line.
- **Dislike counts.** The dislike count from the Return YouTube Dislike API
  shows next to the dislike button again.

Segment data is from [SponsorBlock](https://wiki.sponsor.ajay.app/w/API_Docs)
(CC BY-NC-SA 3.0). Dislike counts are from
[returnyoutubedislike.com](https://returnyoutubedislike.com). Turn either off
under Settings → Extras. Fetch failures leave the page untouched.

## Install in Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and pick this folder.

Chrome 137 and later ignores `--load-extension` on the command line, so the
folder is added once here and Chrome keeps it after that. Needs Chrome 111 or
later (the MAIN-world bridge).

`npm run chrome` opens a separate Chrome window on its own profile with this
folder loaded, which survives nothing: it is for testing the current files and
it reloads them each run. Your normal profile is not touched.

## Install in Helium

1. Open `helium://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked** and pick this folder.

To keep it on every start, add the folder to the **existing**
`--load-extension=` line in `~/.config/helium-browser-flags.conf`, separated by
a comma. A second `--load-extension=` line cancels the first one.

Turn off the speed, loop and mini player of any other YouTube extension
(Enhancer for YouTube and so on). Two extensions that set the same thing fight.

## Settings

Click the toolbar icon for quick speed buttons, **Hold the speed** and
**Show on video** (hides the pill). **All settings** opens the full page.

- **Speed**: locked speed, hold on/off, quick speeds, button step, minimum and
  maximum.
- **Player**: pill on/off, corner, opacity; mini player on/off and width; loop
  band on/off.
- **Advanced**: pause the extension, reset every setting.

Everything saves as you change it.

## When YouTube changes

There are two selectors in `src/core/selectors.js`: the player box and the
video element. If the pill or the mini player stops, the fix is usually one
CSS line there. Run `npm test` after the change; the selector test fails until
both rules match a page again.

## Tests

```
npm test
```

42 tests. They start a real Chromium browser headless (Chrome, Helium or
whatever `HS_BROWSER` points at) with the extension loaded and serve a local
HTTPS page that looks like a watch page with a real 30 s video.
No npm packages. Files run one at a time: each one starts its own browser.

- `run.test.mjs` — lock, pill buttons, 1×, +/−, no keys, loop, mini player,
  forced speed, gated player method, site clamp, swapped video.
- `race.test.mjs` — two quick navigations.
- `options.test.mjs` — three sections, autosave, live apply, reset, popup.
- `schema.test.mjs` — defaults and validation.
- `selectors.test.mjs` — both selectors match the page.

## Development

```
npm test                              # 37 tests, real headless Chromium, local fixture page
node scripts/real-mini-probe.mjs      # real youtube.com with real mouse input (needs network)
npm run chrome                        # open a test Chrome window with the extension loaded
```

The probe drives the real site with wheel/drag/click input and screenshots —
it caught failures the fixture tests cannot (video sizing, click stacking).

## Notes

- Manifest V3, plain JavaScript, no build step, no service worker.
- `permissions: ["storage"]`, plus `host_permissions` for the SponsorBlock
  and Return YouTube Dislike APIs (read-only GETs, no account, no tracking).
- Settings live in `chrome.storage.local`.
- Firefox: the code is engine-neutral. A port needs a manifest with
  `browser_specific_settings.gecko.id`; `world: "MAIN"` works in Firefox 128
  and later.
