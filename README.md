# ChatNote Studio (`gptExt`)

Export long ChatGPT study notes, math equations, tables, code blocks, SVG/Mermaid diagrams, `<canvas>` charts, and interactive visualizations outside ChatGPT into **Clean PDF**, **Self-Contained Offline HTML**, and **Markdown**.

## Build & Load in Chrome / Chromium (Edge, Brave, Arc)

1. Build the unpacked extension into `build/`:
   ```bash
   npm run build
   ```
2. Open `chrome://extensions` in your browser.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the `build/` directory.

## How to Use

1. Open any conversation on `chatgpt.com`.
2. Click the **ChatNote Studio** extension icon in the toolbar (or click the floating **Export Notes** button at the bottom-right of the chat):
   - **Export AI Notes Only**: Captures only ChatGPT's responses (skips your prompts).
   - **Export Entire Conversation**: Captures all prompts and answers.
   - **Pick Specific Messages**: Shows checkboxes on every message turn so you can cherry-pick exact blocks.
3. In **Export Studio**, customize the document title, theme (*Paper Light*, *Warm Sepia*, *Midnight Dark*), density, and diagram contrast, then export:
   - **Save PDF**: Opens the print-optimized PDF layout.
   - **HTML**: Downloads a single `.html` file with offline Table of Contents, live search, theme switcher, and interactive `<iframe srcdoc>` visualizations.
   - **Markdown / Copy MD**: Downloads or copies clean GFM Markdown with tables, fenced code blocks, and LaTeX (`$...$` / `$$...$$`) recovered from KaTeX math.

## Scripts

- `npm run typecheck` — Run TypeScript type checking (`tsc --noEmit`).
- `npm run build` — Compile `src/` and package the unpacked Chrome MV3 extension in `build/`.
- `npm test` — Build and run automated tests.
