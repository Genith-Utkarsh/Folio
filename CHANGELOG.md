# Changelog

All notable changes to **Folio** are documented here.

## Unreleased

- Added **Slow**, **Balanced**, and **Fast** auto-scroll speed presets in both the popup and in-page toolbar (`folio_scroll_speed` persisted in `chrome.storage.local`).
- Replaced blind scroll delays with `waitForContentToSettle()` (`MutationObserver` quiet window, `scrollHeight` growth tracking, and active loader/spinner detection).
- Added top history re-checks, bottom stability retries, skeleton skipping, stronger `stableNodeKey()` fallback keys, DOM-order insertion (`insertKeyInOrder()`), and a final full-DOM sweep to avoid missing parts of long conversations.
- Added `assertExtensionContext()` and a `SAVE_AND_OPEN_STUDIO` background-worker fallback to handle stale tabs cleanly when `chrome.storage.local` is unavailable.
- Added MIT `LICENSE`, detailed installation & usage `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, and real sample output in `examples/neet-moleconcept.md`.

## v4 (`7d0ca2f`) — 2026-12-15

- Renamed the project to **Folio** across manifest, popup, Studio, overlay, and logs.
- Fixed button text contrast on hover and `.is-active` states across all 5 Crayon themes (including Chalkboard Dark).
- Optimized auto-scroll capture with screenshot caching (`WeakMap`) and unchanged-node skipping.
- Improved dynamic JS visualization preservation (`<base href>`, keeping `<canvas>` when inline/CDN scripts are preserved, and `FETCH_FRAME_HTML` for `blob:` / `https:` frames).

## v3 (`f0de866`) — 2026-12-15

- Added **Refresh & Auto-Capture All** and in-page **Auto-Scroll Capture**.
- Restyled popup, icons, overlay toolbar, and Studio header to match the Crayon Sketchbook themes.
- Added **Zoom (`−` / `+`)** controls and live **Edit Notes** mode in Studio.
- Improved dark-mode SVG/card contrast, `<foreignObject>` styling, and screenshot fallback for sandboxed iframes/canvases.

## v2 (`ec64cae`) — 2026-12-15

- Added 5 Crayon Sketchbook themes (*Warm Sketchbook*, *Mint Notebook*, *Lavender Sketch*, *Peach & Honey*, *Chalkboard*).
- Removed Table of Contents sidebar, timestamps, and ChatGPT URL metadata overhead.
- Added custom `.ttf`/`.otf`/`.woff2` font upload support in Studio.

## v1 (`cc1300c`) — 2026-12-14

- Initial Chrome Manifest V3 extension for ChatGPT with DOM normalization (SVG, Canvas, KaTeX MathML, code blocks, tables), message selection UI, Export Studio, PDF print, offline HTML export, and Markdown export.
