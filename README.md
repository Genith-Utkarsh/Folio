<<<<<<< HEAD
Folio is a lightweight exporter built for turning long, multi-format AI chats into structured, portable files. Unlike standard copy-paste or plain-text scrapers that break layouts and drop media, Folio preserves the complete context of your thread—keeping syntax-highlighted code, rendered diagrams, and visual outputs intact.

Key Highlights:

Full-Fidelity Capture: Exports text, code blocks, diagrams, and embedded visuals together without formatting loss.
=======
# Folio

[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b.svg)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/Genith-Utkarsh/Folio?style=flat&color=0ea5e9)](https://github.com/Genith-Utkarsh/Folio/stargazers)
[![GitHub forks](https://img.shields.io/github/forks/Genith-Utkarsh/Folio?style=flat&color=10b981)](https://github.com/Genith-Utkarsh/Folio/network/members)
[![GitHub issues](https://img.shields.io/github/issues/Genith-Utkarsh/Folio?style=flat&color=e07a5f)](https://github.com/Genith-Utkarsh/Folio/issues)
[![Last commit](https://img.shields.io/github/last-commit/Genith-Utkarsh/Folio?style=flat&color=6366f1)](https://github.com/Genith-Utkarsh/Folio/commits/main)

**Folio** is a local, zero-backend Chrome Manifest V3 extension that turns long ChatGPT conversations—including code blocks, math equations, tables, SVG/Mermaid diagrams, `<canvas>` charts, and interactive visualizations—into portable **PDF**, **self-contained offline HTML**, and **Markdown** documents inside a Crayon Sketchbook studio.
>>>>>>> 1ef2488 (added  Detailed Installation & Documentation)

Clean Output Formats: Saves conversations into structured Markdown, PDF, or portable archives ready for your notes or documentation.

<<<<<<< HEAD
Zero-Friction Workflow: Designed to capture an entire thread cleanly in a single click.
=======
## Features

- **Smart Auto-Scroll Capture:** Scrolls top-to-bottom on long, lazy-loading ChatGPT conversations with **Slow**, **Balanced**, and **Fast** speed presets, `MutationObserver` settle detection, spinner/skeleton waiting, and top/bottom `scrollHeight` verification.
- **Rich Content & Visualization Preservation:**
  - Inline `<svg>` diagrams (including `<foreignObject>` HTML labels for Mermaid/flowcharts) with computed-style inlining and automatic dark-surface contrast protection.
  - `<canvas>` visualizations snapshotted to PNG (with visible-tab region screenshot fallback for blank/WebGL canvases).
  - Sandboxed `<iframe>` / `blob:` / Canvas side-panel artifact extraction preserving inline/CDN scripts where possible, plus static print fallback snapshots for PDF.
  - Styled CSS grid/flex widgets, comparison cards, and ARIA tables preserved with alpha-composited dark-mode backgrounds.
  - KaTeX math normalized to native Chromium MathML for PDF/HTML and recovered as LaTeX (`$...$` / `$$...$$`) in Markdown.
  - Code blocks cleaned of copy buttons/headers while retaining `data-lang` language labels.
- **Folio Studio:**
  - 5 Crayon Sketchbook themes: **Warm Sketchbook**, **Mint Notebook**, **Lavender Sketch**, **Peach & Honey**, and **Chalkboard (Dark)**.
  - Reading zoom controls (`75%`–`160%`), live `contentEditable` note editing, per-section removal, and custom font upload (`.ttf` / `.otf` / `.woff2`) embedded into exports.
  - Multiple export formats: **Save PDF**, **Download HTML** (single offline file with built-in theme switcher), **Download Markdown**, and **Copy Markdown**.
- **Privacy-First & Local:** Zero external servers or third-party runtime dependencies. Everything runs directly in your browser using `chrome.storage.local` (`unlimitedStorage`).

---

## Installation

### Prerequisites

- **Chromium-based browser:** Google Chrome, Microsoft Edge, Brave, or Arc (Manifest V3 support)
- **Node.js:** v20 or later (`node -v`)
- **TypeScript compiler (`tsc`):** Available globally (`npm install -g typescript`)

### Build & Load Unpacked

1. **Clone the repository:**
   ```bash
   git clone https://github.com/Genith-Utkarsh/Folio.git
   cd Folio
   ```

2. **Check prerequisites:**
   ```bash
   node -v
   tsc -v
   ```
   If `tsc` is not installed yet:
   ```bash
   npm install -g typescript
   ```

3. **Build the extension:**
   ```bash
   npm run build
   ```
   This compiles TypeScript, bundles the self-contained content script (`build/content.js`), generates extension icons, and copies all assets into `build/`.

4. **Load into Chrome / Edge / Brave / Arc:**
   - Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`).
   - Enable **Developer mode** (top-right toggle).
   - Click **Load unpacked**.
   - Select the `build/` folder inside your cloned `Folio` directory.

5. **Updating after pulling new changes:**
   - Run `npm run build`.
   - Click the **Reload** icon on **Folio** in `chrome://extensions`.
   - Refresh any already-open `chatgpt.com` tab (`Ctrl+R` / `Cmd+R`) so the updated content script attaches cleanly.

---

## Usage

1. Open a conversation on `chatgpt.com` (or `chat.openai.com`).
2. Click the **Folio** icon in your browser toolbar (or click **Folio • Export** at the bottom-right of the chat).
3. Choose a **Scroll Speed** preset:
   - **Slow** — Best for very long chats, slow connections, or heavy diagrams/tables (high overlap, longer load waits).
   - **Balanced** *(default)* — Steady scrolling with DOM-settle and visual dwell waiting.
   - **Fast** — Quick capture for shorter or already-loaded conversations.
4. Pick a capture mode:
   - **Refresh & Auto-Capture All** — Reloads the tab, waits for hydration, scrolls top-to-bottom capturing every block, and opens **Folio Studio**.
   - **Auto-Capture AI Answers** — Same smart auto-scroll, keeping only ChatGPT's replies.
   - **Auto-Capture Full Chat (No Refresh)** — Scrolls and captures the current page without reloading.
   - **Pick Specific Messages** — Displays checkboxes on individual turns so you can cherry-pick blocks before exporting.
5. In **Folio Studio**:
   - Edit the document title, toggle **Edit Notes** to tweak text directly, adjust **Zoom (`−` / `+`)**, switch between the 5 Crayon themes, optionally upload a custom `.ttf`/`.otf`/`.woff2` font via **+ Font**, and export:
     - **Save PDF** — Uses print-optimized A4 layout (enable **Background graphics** under *More settings* in Chrome's print dialog to include pastel card fills and dark diagram frames).
     - **HTML** — Downloads a standalone offline `.html` file with theme switcher and embedded/inline visualizations.
     - **Markdown / Copy MD** — Exports clean GitHub-Flavored Markdown with tables, fenced code blocks, and LaTeX math.

---

## Example Output

See [`examples/neet-moleconcept.md`](examples/neet-moleconcept.md) for a real multi-section Markdown export generated with Folio (including structured study rounds, 125 practice questions, and captured artifact sections).

---

## Development & Testing

```bash
# Type-check TypeScript sources
npm run typecheck

# Build unpacked extension into build/
npm run build

# Build and run unit + headless Chromium DOM integration tests
npm test
```

### Project Layout

```text
├── public/manifest.json           # Chrome Manifest V3 manifest
├── scripts/build.mjs              # Build, PNG icon generator, and content script bundler
├── src/
│   ├── adapters/chatgpt.ts        # Multi-tier & App Shell ChatGPT DOM adapter
│   ├── background/service-worker.ts  # Reload orchestrator, frame scraper, storage handoff
│   ├── content/                   # In-page overlay, auto-scroll engine, selection toolbar
│   ├── core/normalizer.ts         # SVG/Canvas/Math/Code/Widget/Image normalizer
│   ├── exporters/                 # HTML (with 5 Crayon themes) & Markdown exporters
│   ├── popup/                     # Toolbar popup UI & speed presets
│   ├── studio/                    # Folio Studio preview, zoom, edit & export UI
│   └── types/                     # Shared TypeScript & Chrome API declarations
├── tests/                         # Manifest/unit tests + Chromium DOM integration tests
└── examples/                      # Real exported sample output
```

---

## Troubleshooting

- **`Folio was reloaded — please refresh this ChatGPT tab (Ctrl+R)`:** Expected after reloading the extension in `chrome://extensions` while a ChatGPT tab was already open. Refresh the tab once and re-run capture.
- **Missing parts on very long chats:** Switch **Scroll Speed** to **Slow** and use **Refresh & Auto-Capture All** so Folio waits longer for lazy-loaded turns and spinners.
- **PDF missing pastel colors or dark SVG boxes:** In the browser's Print / Save as PDF dialog, expand **More settings** and check **Background graphics**.
- **Using a custom font:** Click **+ Font** in Folio Studio and select any local `.ttf`, `.otf`, `.woff`, or `.woff2` file. It is saved in `chrome.storage.local` and embedded into standalone HTML exports.

---

## Status, Adoption & Feedback

Folio is currently at **`v0.1.0`** (early release under active development). Real-world repository metrics (stars, forks, issues, and commit activity) are tracked live in the badges at the top of this README.

If you use Folio for study notes or engineering docs:
- Star the repo on [GitHub](https://github.com/Genith-Utkarsh/Folio) if it helps your workflow.
- Open an [Issue](https://github.com/Genith-Utkarsh/Folio/issues) for bugs, ChatGPT DOM changes, or platform requests (Claude / Gemini adapters are planned).
- Share feedback or contribute improvements — see [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md).

---

## License

Released under the [MIT License](LICENSE). Copyright © 2026 Genith-Utkarsh.
>>>>>>> 1ef2488 (added  Detailed Installation & Documentation)
