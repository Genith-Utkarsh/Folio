# Folio

**Turn AI conversations into documents worth keeping.**

Folio is a local-first, open-source browser extension that captures ChatGPT conversations and turns them into clean, editable, portable documents. Unlike ordinary copy-and-paste workflows, Folio is designed to preserve the rich content in AI conversations: code, mathematical equations, tables, diagrams, charts, and visualizations.

[![License: MIT](https://img.shields.io/badge/License-MIT-f59e0b.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-0.1.0-0ea5e9.svg)](CHANGELOG.md)
[![GitHub stars](https://img.shields.io/github/stars/Genith-Utkarsh/Folio?style=flat)](https://github.com/Genith-Utkarsh/Folio/stargazers)
[![GitHub forks](https://img.shields.io/github/forks/Genith-Utkarsh/Folio?style=flat)](https://github.com/Genith-Utkarsh/Folio/forks)
[![Last commit](https://img.shields.io/github/last-commit/Genith-Utkarsh/Folio)](https://github.com/Genith-Utkarsh/Folio/commits/main)

[Installation](#installation) · [Usage](#usage) · [Example output](#example-output) · [Contributing](#contributing) · [Report a bug](https://github.com/Genith-Utkarsh/Folio/issues)

---

## Why Folio?

AI conversations often contain more than just text. A single thread may include programming examples, interactive charts, mathematical derivations, study material, or engineering diagrams. Copying that conversation into an ordinary document can lose formatting, visuals, and useful context.

Folio makes it easier to keep that material in a reusable format, without requiring a separate Folio account, hosted backend, or API key.

| Use case | What Folio helps you do |
| --- | --- |
| Students | Turn explanations, equations, and practice questions into revision notes. |
| Developers | Preserve technical discussions, code snippets, and architecture diagrams. |
| Researchers and writers | Archive selected conversations and organize them into portable documents. |
| Educators | Prepare editable learning material from AI-assisted discussions. |

## Features

### Intelligent conversation capture

- Capture a full ChatGPT conversation, only assistant responses, or individually selected messages.
- Automatically scroll through long, lazy-loaded conversations.
- Choose **Slow**, **Balanced**, or **Fast** capture presets.
- Wait for DOM changes, loading indicators, and visual content before continuing.
- Use history re-checks and a final DOM sweep to reduce missing content.

### Rich content preservation

| Content | Capture strategy |
| --- | --- |
| Text and headings | Structured document content |
| Code blocks | Code formatting and language labels |
| Equations | MathML for HTML/PDF and LaTeX where available for Markdown |
| Tables | Structured rows and columns, including supported ARIA tables |
| SVG and Mermaid diagrams | Inline SVG with computed styling and contrast adjustments |
| Canvas charts | PNG snapshots, with screenshot fallback where possible |
| Interactive artifacts | Sandboxed iframe content where available, or static snapshots |
| Visual cards and widgets | Supported grid/flex layouts and background styles |

Capture fidelity depends on the source conversation and browser access. Some interactive or remotely hosted visuals may fall back to static images.

### Folio Studio

Review and customize captured content before exporting:

- Edit the document title and notes.
- Remove individual sections.
- Adjust reading zoom from 75% to 160%.
- Choose from five Crayon Sketchbook themes:
  - Warm Sketchbook
  - Mint Notebook
  - Lavender Sketch
  - Peach & Honey
  - Chalkboard (Dark)
- Upload a custom local font (TTF, OTF, WOFF, or WOFF2).

### Export formats

| Format | Best for | Notes |
| --- | --- | --- |
| PDF | Printing, sharing, and revision | Uses the browser's print-to-PDF workflow. |
| HTML | Rich, portable documents | Packages supported content in a standalone HTML file; some interactive artifacts may still need network access. |
| Markdown | GitHub, notes, and documentation | Includes structured text, fenced code blocks, tables, and supported math. |

Markdown can also be copied directly from the Studio.

## Installation

Folio is currently an early-stage extension distributed through this repository. Install it as an unpacked extension.

### Option 1: Use the included build

1. Clone or download the repository from GitHub.
2. Open the extensions page:
   - Chrome, Brave, or Arc: `chrome://extensions`
   - Microsoft Edge: `edge://extensions`
3. Enable **Developer mode**.
4. Select **Load unpacked**.
5. Choose the repository's `build/` directory.
6. Open or refresh a ChatGPT conversation.

The checked-in build is useful for trying Folio directly. To ensure you are using the latest source, rebuild it using Option 2.

### Option 2: Build from source

**Prerequisites**

- Chromium-based browser with Manifest V3 support.
- Node.js 20 or later.
- TypeScript compiler available as `tsc`.

```bash
git clone https://github.com/Genith-Utkarsh/Folio.git
cd Folio

# Install the compiler if tsc is not already available
npm install -g typescript

# Compile and bundle the extension
npm run build
```

Load the generated `build/` folder as an unpacked extension using the steps above.

### Updating Folio

```bash
git pull --ff-only
npm run build
```

Reload Folio from the browser's extensions page, then refresh any previously opened ChatGPT tabs.

## Usage

### 1. Capture a conversation

Open a conversation on `chatgpt.com` or `chat.openai.com`. Click the Folio toolbar icon or the **Folio • Export** button on the chat page.

Select one of the available capture modes:

| Mode | Description |
| --- | --- |
| Refresh & Auto-Capture All | Refreshes the page and captures the full conversation with auto-scroll. |
| Auto-Capture AI Answers | Captures only assistant responses. |
| Auto-Capture Full Chat (No Refresh) | Captures the current conversation without reloading. |
| Pick Specific Messages | Selects individual turns before capture. |

For long conversations with many diagrams or late-loading messages, use the **Slow** preset. For ordinary chats, start with **Balanced**.

### 2. Customize in Folio Studio

Review the captured messages, correct the document title, remove unwanted sections, or use **Edit Notes** to edit the content. Choose a theme, font, and zoom level that suit the document.

### 3. Export

- **Save PDF:** Opens the browser's print dialog. Choose **Save as PDF**. Enable **Background graphics** if you want the theme colors and diagram backgrounds included.
- **HTML:** Downloads a portable HTML document with the supported embedded visuals and theme switcher.
- **Markdown:** Downloads structured Markdown. Use **Copy MD** to copy it directly to the clipboard.

## Example output

Explore a sample of Folio's Markdown output:

**[NEET Mole Concept — exported study notes](examples/neet-moleconcept.md)**

This example demonstrates a multi-section study conversation, practice questions, and captured visualization sections. It is intended to show the export structure and formatting.

## How it works

```
ChatGPT conversation
        |
        v
DOM adapter + auto-scroll capture
        |
        v
Content normalization
(text, code, math, tables, visuals)
        |
        v
Local capture storage
        |
        v
Folio Studio
        |
        +--------+--------+
        |        |        |
       PDF      HTML    Markdown
```

Folio is written in TypeScript and JavaScript using Chrome's Manifest V3 extension APIs. A site-specific adapter identifies conversation content, the capture engine collects it, and the normalizer prepares rich content for the exporters.

### Project structure

```text
Folio/
├── public/manifest.json       # Browser extension manifest
├── scripts/build.mjs          # TypeScript compilation, bundling, icons
├── src/
│   ├── adapters/              # ChatGPT DOM adapter
│   ├── background/            # Capture coordination and storage handoff
│   ├── content/               # Auto-scroll and in-page capture UI
│   ├── core/                  # Rich content normalization
│   ├── exporters/             # HTML and Markdown generation
│   ├── popup/                 # Extension toolbar interface
│   ├── studio/                # Editing, preview, and export interface
│   └── types/                 # Shared TypeScript types
├── tests/                     # Unit and Chromium DOM integration tests
├── examples/                  # Example exported documents
├── build/                     # Generated browser extension
├── CONTRIBUTING.md
├── CHANGELOG.md
└── LICENSE
```

## Privacy and browser permissions

Folio processes conversations in the browser and does not require a Folio-operated server. Its local-first architecture is intended to keep the capture and editing workflow on your device.

- Captures are stored in `chrome.storage.local`; the background worker retains up to five recent captures.
- The extension requests storage, active-tab, tab, scripting, and supported host permissions for capture, screenshots, and export coordination.
- Some images, frames, or interactive visualizations may require requests to their original hosts, including authenticated resources where supported.
- Exported HTML may contain links, iframes, or scripts originating from captured content. Do not assume every export is completely offline or safe to open from an untrusted source.
- Review exports before sharing, particularly when conversations contain personal, confidential, or account-related information.

## Development and testing

```bash
npm run typecheck
npm run build
npm test
```

The test suite includes manifest and bundle checks, exporter helper tests, and headless Chromium DOM integration tests for different conversation layouts and visual types.

The current integration test suite expects Chromium at `/usr/bin/chromium`. Install Chromium or adjust that path for your development environment if necessary.

## Current status and limitations

Folio is at **v0.1.0**, an early development version.

- ChatGPT is the currently supported conversation platform.
- Changes to ChatGPT's interface can affect capture behavior.
- Some very long conversations, protected media, or complex artifacts may not capture completely.
- HTML exports support offline viewing of embedded content; remote resources and interactive artifacts may need network access.
- PDF fidelity depends on browser print settings.
- Browser compatibility beyond the tested development environment is not guaranteed.

## Roadmap

The following are proposed improvements, not currently shipped features:

- [ ] Expand capture reliability across changing ChatGPT layouts.
- [ ] Add a safer static HTML export mode and stricter artifact isolation.
- [ ] Add a clear-capture-data option and improve privacy controls.
- [ ] Automate builds and tests with GitHub Actions.
- [ ] Make the test and build toolchain more reproducible.
- [ ] Publish packaged, versioned extension releases.
- [ ] Explore additional conversation adapters, such as Claude and Gemini.

Suggestions and feedback are welcome.

## Troubleshooting

| Problem | What to try |
| --- | --- |
| Folio reports that the extension was reloaded | Refresh the ChatGPT tab and retry. |
| Some messages are missing | Switch to Slow capture and try Refresh & Auto-Capture All. |
| PDF loses theme backgrounds | Enable Background graphics in the browser's print dialog. |
| A visualization is not interactive in HTML | Check whether it requires network access or was captured as a static fallback. |
| TypeScript compiler not found | Install TypeScript and verify that `tsc -v` runs. |
| Chromium integration tests fail to launch | Check that Chromium is installed at the expected executable path. |

## Contributing

Folio is maintained in the open. Bug reports, documentation fixes, compatibility improvements, and test contributions are all welcome.

1. Check [existing issues](https://github.com/Genith-Utkarsh/Folio/issues) before opening a new one.
2. Fork the repository and create a focused feature or fix branch.
3. Run the type check and tests.
4. Open a pull request describing the problem, the change, and how you verified it.

See [CONTRIBUTING.md](CONTRIBUTING.md) for more details.

When reporting capture bugs, include your browser version, capture mode, scroll preset, export format, and reproduction steps. Remove private conversation data from any screenshots or debug output before sharing.

## License

Folio is available under the [MIT License](LICENSE).

Copyright © 2026 Genith-Utkarsh.

Folio is an independent open-source project and is not affiliated with or endorsed by OpenAI.

---

Maintained by [Utkarsh](https://github.com/Genith-Utkarsh). If Folio is useful to you, consider sharing feedback or contributing to its development.
