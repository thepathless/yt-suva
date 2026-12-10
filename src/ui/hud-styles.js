// Pill styles. Kept as a string so the shadow root is styled in the same
// tick it is created: no fetch, no page CSP, no flash of unstyled text.
(function () {
  const HS = (globalThis.HS = globalThis.HS || {});

  /* eslint-disable */
  const CSS = `
:host {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 59;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  font-size: 12px;
  line-height: 1;
  color: #fff;
}
.pill {
  position: absolute;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px;
  border-radius: 10px;
  background: rgba(16, 16, 16, 0.72);
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(6px);
  pointer-events: auto;
  opacity: var(--hs-opacity, 0.85);
  transition: opacity 140ms ease;
}
.pill:hover, .pill:focus-within { opacity: 1; }
:host([data-corner="br"]) .pill { right: 12px; bottom: 56px; }
:host([data-corner="bl"]) .pill { left: 12px; bottom: 56px; }
:host([data-corner="tr"]) .pill { right: 12px; top: 12px; }
:host([data-corner="tl"]) .pill { left: 12px; top: 12px; }
.grp {
  display: flex;
  align-items: center;
  gap: 2px;
}
.grp + .grp {
  padding-left: 6px;
  border-left: 1px solid rgba(255, 255, 255, 0.16);
}
button {
  all: unset;
  cursor: pointer;
  border-radius: 7px;
  color: #fff;
  text-align: center;
  white-space: nowrap;
  font: inherit;
  transition: background 120ms ease;
}
button:hover, button:focus-visible { background: rgba(255, 255, 255, 0.2); outline: none; }
button:disabled { opacity: 0.35; cursor: default; background: none; }
.ico {
  width: 24px;
  height: 24px;
  font-size: 16px;
  font-weight: 600;
  line-height: 24px;
}
.wide {
  height: 24px;
  padding: 0 7px;
  font-size: 11px;
  font-weight: 600;
}
.speed {
  min-width: 42px;
  text-align: center;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.speed.clamped { color: #ffcf70; }
button.on { background: rgba(255, 255, 255, 0.22); }
.unpin { display: none; width: 22px; height: 22px; font-size: 14px; }
:host([data-pinned="1"]) .unpin { display: block; }
.playpause, .pip { display: none; width: 22px; height: 22px; font-size: 12px; line-height: 22px; }
:host([data-pinned="1"]) .playpause { display: block; }
:host([data-pinned="1"][data-pip="1"]) .pip { display: block; }
:host([data-pinned="1"]) .grp + .grp { display: none; }
.mini-progress {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 3px;
  background: rgba(255, 255, 255, 0.35);
  pointer-events: none;
  display: none;
}
:host([data-pinned="1"]) .mini-progress { display: block; }
.mini-progress-fill { height: 100%; width: 0%; background: #f00; }
.status {
  position: absolute;
  padding: 5px 9px;
  border-radius: 8px;
  background: rgba(16, 16, 16, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.12);
  font-size: 11px;
  opacity: 0;
  transform: translateY(3px);
  transition: opacity 140ms ease, transform 140ms ease;
}
.status.show { opacity: 1; transform: translateY(0); }
:host([data-corner="br"]) .status { right: 12px; bottom: 92px; }
:host([data-corner="bl"]) .status { left: 12px; bottom: 92px; }
:host([data-corner="tr"]) .status { right: 12px; top: 48px; }
:host([data-corner="tl"]) .status { left: 12px; top: 48px; }
.marker {
  position: absolute;
  bottom: 48px;
  height: 3px;
  border-radius: 2px;
  background: rgba(255, 196, 0, 0.9);
  pointer-events: none;
  display: none;
}
.marker.show { display: block; }
.sb-segments {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 48px;
  height: 3px;
  pointer-events: none;
  display: none;
}
.sb-segments.show { display: block; }
.sb-mark { position: absolute; top: 0; height: 100%; border-radius: 2px; opacity: 0.9; }
@media (prefers-reduced-motion: reduce) {
  .pill, .status { transition: none; }
}
`;
  /* eslint-enable */

  HS.hudStyles = { CSS };
})();
