import type { CapturedArtifact, CapturedMessage } from '../types/capture.js';

export type StudioTheme =
  | 'crayon-cream'
  | 'crayon-mint'
  | 'crayon-lavender'
  | 'crayon-peach'
  | 'crayon-chalk';

export type StudioFont = 'quicksand' | 'google-sans' | 'handwritten' | 'custom';
export type StudioDensity = 'standard' | 'compact';
export type DiagramMode = 'original' | 'light-paper';

export interface HtmlExportOptions {
  title: string;
  hostTheme: 'light' | 'dark';
  theme: StudioTheme;
  font: StudioFont;
  customFontDataUrl?: string;
  density: StudioDensity;
  diagramMode: DiagramMode;
  includePrompts: boolean;
  showArtifacts: boolean;
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function slugifyFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || 'chatgpt-notes';
}

export function renderArtifactCardHtml(art: CapturedArtifact): string {
  const hasHttpsSrc = Boolean(art.sourceUrl && /^https?:\/\//i.test(art.sourceUrl));
  const body = art.srcdoc
    ? `<iframe class="artifact-frame${art.previewDataUrl ? ' has-print-fallback' : ''}" sandbox="allow-scripts allow-forms allow-popups" srcdoc="${escapeHtml(
        art.srcdoc
      )}" title="${escapeHtml(art.title)}"></iframe>${
        art.previewDataUrl
          ? `<img class="artifact-print-snapshot" src="${art.previewDataUrl}" alt="${escapeHtml(art.title)}" />`
          : ''
      }`
    : hasHttpsSrc
    ? `<iframe class="artifact-frame${art.previewDataUrl ? ' has-print-fallback' : ''}" sandbox="allow-scripts allow-same-origin allow-forms" src="${escapeHtml(
        art.sourceUrl!
      )}" title="${escapeHtml(art.title)}"></iframe>${
        art.previewDataUrl
          ? `<img class="artifact-print-snapshot" src="${art.previewDataUrl}" alt="${escapeHtml(art.title)}" />`
          : ''
      }`
    : art.previewDataUrl
    ? `<img class="artifact-snapshot-img" src="${art.previewDataUrl}" alt="${escapeHtml(art.title)}" />`
    : `<pre><code>${escapeHtml(art.sourceCode || '')}</code></pre>`;

  return `
    <div class="artifact-card">
      <div class="artifact-card-header">
        <span>${escapeHtml(art.title)}</span>
        <span class="artifact-kind-pill">${escapeHtml(art.kind)}</span>
      </div>
      ${body}
    </div>
  `;
}

export function resolveInlineArtifacts(
  html: string,
  msgArtifacts: CapturedArtifact[],
  pageArtifacts: CapturedArtifact[]
): { html: string; consumedIds: Set<string> } {
  const all = [...msgArtifacts, ...pageArtifacts];
  const consumedIds = new Set<string>();
  if (all.length === 0 || !html.includes('gptext-artifact-placeholder')) {
    return { html, consumedIds };
  }

  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild || doc.body;
  const placeholders = Array.from(root.querySelectorAll<HTMLElement>('.gptext-artifact-placeholder'));

  for (const ph of placeholders) {
    const artId = ph.getAttribute('data-artifact-id') || '';
    const frameSrc = ph.getAttribute('data-frame-src') || '';
    const directMatch = all.find((a) => a.id === artId);
    const frameMatch =
      (frameSrc ? pageArtifacts.find((a) => a.sourceUrl === frameSrc) : undefined) ||
      pageArtifacts.find((a) => !consumedIds.has(a.id) && a.kind === 'html-iframe');

    // Merge interactive srcdoc from background frame scraper with local screenshot snapshot if available
    const merged: CapturedArtifact | undefined =
      directMatch && frameMatch && directMatch !== frameMatch
        ? {
            ...directMatch,
            srcdoc: directMatch.srcdoc || frameMatch.srcdoc,
            previewDataUrl: directMatch.previewDataUrl || frameMatch.previewDataUrl,
            title:
              frameMatch.title && frameMatch.title !== 'Interactive Visualization'
                ? frameMatch.title
                : directMatch.title,
          }
        : directMatch || frameMatch;

    if (merged) {
      consumedIds.add(merged.id);
      if (frameMatch) consumedIds.add(frameMatch.id);
      const wrap = doc.createElement('div');
      wrap.innerHTML = renderArtifactCardHtml(merged);
      if (wrap.firstElementChild) {
        ph.replaceWith(wrap.firstElementChild);
      }
    }
  }

  return { html: root.innerHTML, consumedIds };
}

export function buildFontCss(customFontDataUrl?: string): string {
  const customRule = customFontDataUrl
    ? `
    @font-face {
      font-family: "CrayonCustomFont";
      src: url("${customFontDataUrl}");
      font-display: swap;
    }`
    : '';

  return `${customRule}
    body[data-font="quicksand"] .doc-article {
      font-family: "Quicksand", "Google Sans", "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    body[data-font="google-sans"] .doc-article {
      font-family: "Google Sans", "Product Sans", "Inter", "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    body[data-font="handwritten"] .doc-article {
      font-family: "Comic Sans MS", "Chalkboard SE", "Segoe Print", "Quicksand", cursive, sans-serif;
    }
    body[data-font="custom"] .doc-article {
      font-family: "CrayonCustomFont", "Quicksand", "Google Sans", "Inter", sans-serif;
    }
  `;
}

export function buildDocumentCss(customFontDataUrl?: string): string {
  return `
    ${buildFontCss(customFontDataUrl)}

    :root,
    body[data-theme="crayon-cream"] {
      --bg: #fbf8f1;
      --dot-color: #e6dfd1;
      --surface: #ffffff;
      --surface-2: #f4ece0;
      --header-bg: #fef7e5;
      --header-shadow: #f3c6a5;
      --card-shadow: #e9e0cf;
      --text: #1f2937;
      --muted: #57534e;
      --border: #334155;
      --dashed-border: #d6c7b2;
      --accent: #e07a5f;
      --hl: rgba(251, 191, 36, 0.34);
      --badge-bg: #fef08a;
      --badge-text: #713f12;
      --badge-border: #ca8a04;
      --prompt-bg: #eef4ff;
      --prompt-border: #4f46e5;
      --prompt-shadow: #c7d2fe;
      --prompt-badge-bg: #dbeafe;
      --prompt-badge-text: #1e3a8a;
      --table-head-bg: #e6f4ea;
      --table-head-text: #14532d;
      --table-stripe: #fdfaf4;
      --quote-bg: #f5f3ff;
      --quote-border: #7c3aed;
      --quote-text: #3b0764;
      --code-bg: #1e293b;
      --code-text: #f8fafc;
      --inline-code-bg: #fef3c7;
      --inline-code-text: #78350f;
      --btn-hover-bg: #f4ece0;
      --btn-hover-text: #1f2937;
      --btn-active-bg: #eef4ff;
      --btn-active-border: #4f46e5;
      --btn-active-text: #1e3a8a;
    }

    body[data-theme="crayon-mint"] {
      --bg: #f2fbf6;
      --dot-color: #cce8d8;
      --surface: #ffffff;
      --surface-2: #e6f6ed;
      --header-bg: #dcfce7;
      --header-shadow: #86efac;
      --card-shadow: #cbe8d7;
      --text: #132a23;
      --muted: #3f6257;
      --border: #115e59;
      --dashed-border: #99d5c9;
      --accent: #0d9488;
      --hl: rgba(52, 211, 153, 0.32);
      --badge-bg: #a7f3d0;
      --badge-text: #064e3b;
      --badge-border: #059669;
      --prompt-bg: #fefce8;
      --prompt-border: #ca8a04;
      --prompt-shadow: #fde047;
      --prompt-badge-bg: #fef08a;
      --prompt-badge-text: #713f12;
      --table-head-bg: #ccfbf1;
      --table-head-text: #134e4a;
      --table-stripe: #f5fcf8;
      --quote-bg: #fff1f2;
      --quote-border: #e11d48;
      --quote-text: #881337;
      --code-bg: #0f2922;
      --code-text: #ecfdf5;
      --inline-code-bg: #d1fae5;
      --inline-code-text: #064e3b;
      --btn-hover-bg: #e6f6ed;
      --btn-hover-text: #132a23;
      --btn-active-bg: #fefce8;
      --btn-active-border: #ca8a04;
      --btn-active-text: #713f12;
    }

    body[data-theme="crayon-lavender"] {
      --bg: #f9f6ff;
      --dot-color: #e4d8fb;
      --surface: #ffffff;
      --surface-2: #f1e9fe;
      --header-bg: #ede9fe;
      --header-shadow: #c4b5fd;
      --card-shadow: #dfd3f8;
      --text: #1e1b4b;
      --muted: #5b557a;
      --border: #4c1d95;
      --dashed-border: #c4b5fd;
      --accent: #9333ea;
      --hl: rgba(216, 180, 254, 0.45);
      --badge-bg: #fbcfe8;
      --badge-text: #831843;
      --badge-border: #db2777;
      --prompt-bg: #eff6ff;
      --prompt-border: #2563eb;
      --prompt-shadow: #bfdbfe;
      --prompt-badge-bg: #dbeafe;
      --prompt-badge-text: #1e3a8a;
      --table-head-bg: #fae8ff;
      --table-head-text: #701a75;
      --table-stripe: #fcfaff;
      --quote-bg: #ecfeff;
      --quote-border: #0891b2;
      --quote-text: #164e63;
      --code-bg: #1e1b3a;
      --code-text: #f5f3ff;
      --inline-code-bg: #f3e8ff;
      --inline-code-text: #581c87;
      --btn-hover-bg: #f1e9fe;
      --btn-hover-text: #1e1b4b;
      --btn-active-bg: #eff6ff;
      --btn-active-border: #2563eb;
      --btn-active-text: #1e3a8a;
    }

    body[data-theme="crayon-peach"] {
      --bg: #fff8f1;
      --dot-color: #f4dcc6;
      --surface: #ffffff;
      --surface-2: #ffedd5;
      --header-bg: #ffedd5;
      --header-shadow: #fdba74;
      --card-shadow: #f5d0b5;
      --text: #292018;
      --muted: #6b5344;
      --border: #7c2d12;
      --dashed-border: #fdba74;
      --accent: #ea580c;
      --hl: rgba(251, 146, 60, 0.30);
      --badge-bg: #fde68a;
      --badge-text: #78350f;
      --badge-border: #d97706;
      --prompt-bg: #ecfdf5;
      --prompt-border: #059669;
      --prompt-shadow: #a7f3d0;
      --prompt-badge-bg: #d1fae5;
      --prompt-badge-text: #065f46;
      --table-head-bg: #fed7aa;
      --table-head-text: #7c2d12;
      --table-stripe: #fffbf6;
      --quote-bg: #fef9c3;
      --quote-border: #ca8a04;
      --quote-text: #713f12;
      --code-bg: #271c19;
      --code-text: #fff7ed;
      --inline-code-bg: #ffedd5;
      --inline-code-text: #9a3412;
      --btn-hover-bg: #ffedd5;
      --btn-hover-text: #292018;
      --btn-active-bg: #ecfdf5;
      --btn-active-border: #059669;
      --btn-active-text: #065f46;
    }

    body[data-theme="crayon-chalk"] {
      --bg: #151b23;
      --dot-color: #263140;
      --surface: #1d2530;
      --surface-2: #263140;
      --header-bg: #202a36;
      --header-shadow: #38bdf8;
      --card-shadow: #0b0f14;
      --text: #f3f4f6;
      --muted: #cbd5e1;
      --border: #94a3b8;
      --dashed-border: #475569;
      --accent: #fbbf24;
      --hl: rgba(250, 204, 21, 0.24);
      --badge-bg: #fde047;
      --badge-text: #111827;
      --badge-border: #facc15;
      --prompt-bg: #1e293b;
      --prompt-border: #38bdf8;
      --prompt-shadow: #0284c7;
      --prompt-badge-bg: #7dd3fc;
      --prompt-badge-text: #082f49;
      --table-head-bg: #14532d;
      --table-head-text: #dcfce7;
      --table-stripe: #222c38;
      --quote-bg: #2e1065;
      --quote-border: #c084fc;
      --quote-text: #f3e8ff;
      --code-bg: #0d1117;
      --code-text: #e2e8f0;
      --inline-code-bg: #334155;
      --inline-code-text: #fde68a;
      --btn-hover-bg: #334155;
      --btn-hover-text: #ffffff;
      --btn-active-bg: #0284c7;
      --btn-active-border: #7dd3fc;
      --btn-active-text: #ffffff;
    }

    body {
      background-color: var(--bg);
      background-image: radial-gradient(var(--dot-color) 1.15px, transparent 1.15px);
      background-size: 20px 20px;
      color: var(--text);
    }

    .doc-article {
      color: var(--text);
      line-height: 1.74;
      font-size: 15.5px;
      font-weight: 500;
      max-width: 880px;
      margin: 0 auto;
    }

    body[data-density="compact"] .doc-article {
      font-size: 13.8px;
      line-height: 1.56;
    }

    /* Crayon Header Card with Masking-Tape Accent */
    .doc-header {
      position: relative;
      margin: 8px 0 26px;
      padding: 20px 24px;
      background: var(--header-bg);
      border: 2.5px solid var(--border);
      border-radius: 18px 235px 15px 215px / 215px 15px 235px 18px;
      box-shadow: 6px 6px 0 var(--header-shadow);
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    .doc-header::before {
      content: "";
      position: absolute;
      top: -10px;
      left: 28px;
      width: 88px;
      height: 18px;
      background: var(--hl);
      border: 1.5px dashed var(--border);
      border-radius: 4px;
      transform: rotate(-2deg);
    }

    .doc-title {
      margin: 0;
      font-size: 28px;
      line-height: 1.25;
      font-weight: 800;
      letter-spacing: -0.015em;
      color: var(--text);
    }

    /* Crayon Sketchbook Message Cards */
    .doc-message {
      margin-bottom: 24px;
      padding: 20px 24px;
      background: var(--surface);
      border: 2.5px solid var(--border);
      border-radius: 16px 225px 14px 205px / 205px 14px 225px 16px;
      box-shadow: 5px 5px 0 var(--card-shadow);
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    .doc-message[data-role="user"] {
      background: var(--prompt-bg);
      border-color: var(--prompt-border);
      box-shadow: 5px 5px 0 var(--prompt-shadow);
      border-radius: 210px 14px 225px 16px / 14px 210px 16px 225px;
    }

    .doc-role-badge {
      display: inline-block;
      margin-bottom: 10px;
      padding: 3px 11px;
      border-radius: 12px 4px 10px 5px;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      background: var(--badge-bg);
      color: var(--badge-text);
      border: 1.5px solid var(--badge-border);
      transform: rotate(-0.6deg);
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    .doc-message[data-role="user"] .doc-role-badge {
      background: var(--prompt-badge-bg);
      color: var(--prompt-badge-text);
      border-color: var(--prompt-border);
    }

    .doc-body h1, .doc-body h2, .doc-body h3, .doc-body h4 {
      display: table;
      margin-top: 1.35em;
      margin-bottom: 0.55em;
      line-height: 1.32;
      font-weight: 800;
      letter-spacing: -0.01em;
      color: var(--text);
      background: linear-gradient(104deg, transparent 0%, var(--hl) 3%, var(--hl) 96%, transparent 99%);
      padding: 2px 10px 3px 4px;
      border-radius: 6px;
      break-after: avoid;
      page-break-after: avoid;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    .doc-body h1:first-child, .doc-body h2:first-child, .doc-body p:first-child {
      margin-top: 0;
    }

    .doc-body p, .doc-body li, .doc-body td, .doc-body th, .doc-body a {
      overflow-wrap: anywhere;
    }

    .doc-body p {
      margin: 0.72em 0;
    }

    .doc-body a {
      color: var(--accent);
      text-decoration: underline wavy;
      text-underline-offset: 3px;
    }

    .doc-body hr {
      border: 0;
      border-top: 2px dashed var(--dashed-border);
      margin: 1.4em 0;
    }

    .doc-body ul, .doc-body ol {
      padding-left: 1.5em;
      margin: 0.65em 0;
    }

    .doc-body ul > li::marker {
      content: "✦ ";
      color: var(--accent);
      font-weight: 800;
    }

    .doc-body li {
      margin: 0.35em 0;
    }

    .doc-body blockquote {
      margin: 1.1em 0;
      padding: 10px 16px;
      border-left: 5px solid var(--quote-border);
      border-top: 1.5px dashed var(--quote-border);
      border-right: 1.5px dashed var(--quote-border);
      border-bottom: 1.5px dashed var(--quote-border);
      background: var(--quote-bg);
      border-radius: 4px 16px 14px 4px;
      color: var(--quote-text);
      break-inside: avoid;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    .doc-body code {
      font-family: "JetBrains Mono", "Google Sans Code", ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 0.86em;
      background: var(--inline-code-bg);
      color: var(--inline-code-text);
      padding: 2px 6px;
      border-radius: 6px;
      border: 1px dashed var(--dashed-border);
    }

    .doc-body pre {
      position: relative;
      margin: 1.1em 0;
      padding: 15px 17px;
      border-radius: 14px 6px 16px 8px;
      border: 2.5px solid var(--border);
      box-shadow: 4px 4px 0 var(--card-shadow);
      background: var(--code-bg);
      color: var(--code-text);
      overflow-x: auto;
      white-space: pre-wrap;
      word-break: break-word;
      break-inside: avoid;
      page-break-inside: avoid;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    .doc-body pre[data-lang]::before {
      content: attr(data-lang);
      display: inline-block;
      font-size: 10.5px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #0f172a;
      background: #fde68a;
      padding: 1px 8px;
      border-radius: 6px;
      margin-bottom: 10px;
    }

    .doc-body pre code {
      background: transparent;
      color: inherit;
      padding: 0;
      border: 0;
      font-size: 13px;
      line-height: 1.55;
    }

    .doc-body table {
      width: 100%;
      border-collapse: separate;
      border-spacing: 0;
      margin: 1.1em 0;
      font-size: 0.92em;
      border: 2px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
      box-shadow: 4px 4px 0 var(--card-shadow);
    }

    .doc-body th, .doc-body td {
      border-right: 1px solid var(--dashed-border);
      border-bottom: 1px solid var(--dashed-border);
      padding: 9px 11px;
      text-align: left;
      vertical-align: top;
    }

    .doc-body th:last-child, .doc-body td:last-child {
      border-right: 0;
    }

    .doc-body tr:last-child td {
      border-bottom: 0;
    }

    .doc-body th {
      background: var(--table-head-bg);
      color: var(--table-head-text);
      font-weight: 800;
      border-bottom: 2px solid var(--border);
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    .doc-body tr:nth-child(even) td {
      background: var(--table-stripe);
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    .doc-body img, .doc-body svg {
      max-width: 100%;
      height: auto;
      display: block;
      margin: 1.1em auto;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    /* Protect dark-mode SVGs from turning invisible on light crayon paper */
    body[data-diagram-mode="original"] .doc-body svg[data-gptext-host-theme="dark"] {
      background: #111827;
      padding: 16px;
      border-radius: 14px;
      border: 2px solid var(--border);
      box-shadow: 4px 4px 0 var(--card-shadow);
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    body[data-diagram-mode="light-paper"] .doc-body svg[data-gptext-host-theme="dark"] {
      background: #ffffff;
      padding: 12px;
      border-radius: 12px;
      border: 2px solid var(--border);
      filter: invert(0.92) hue-rotate(180deg);
    }

    .gptext-math-block {
      display: block;
      margin: 1em 0;
      text-align: center;
      overflow-x: auto;
      break-inside: avoid;
    }

    .doc-body math {
      font-size: 1.08em;
    }

    .gptext-artifact-placeholder {
      margin: 1em 0;
      padding: 12px 14px;
      border-radius: 10px;
      border: 2px dashed var(--accent);
      background: var(--surface-2);
      font-size: 13px;
      color: var(--muted);
    }

    .artifacts-section {
      margin-top: 30px;
      padding-top: 18px;
      border-top: 2px dashed var(--dashed-border);
    }

    .artifact-card {
      margin: 16px 0;
      border: 2.5px solid var(--border);
      border-radius: 14px 200px 14px 180px / 180px 14px 200px 14px;
      overflow: hidden;
      background: var(--surface);
      box-shadow: 5px 5px 0 var(--card-shadow);
      break-inside: avoid;
    }

    .artifact-card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px 16px;
      background: var(--surface-2);
      border-bottom: 2px dashed var(--border);
      font-weight: 800;
      font-size: 13.5px;
    }

    .artifact-kind-pill {
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1.5px solid var(--border);
      background: var(--badge-bg);
      color: var(--badge-text);
    }

    .artifact-frame {
      width: 100%;
      min-height: 380px;
      border: 0;
      background: #ffffff;
      display: block;
    }

    .artifact-snapshot-img,
    .artifact-print-snapshot {
      max-width: 100%;
      height: auto;
      display: block;
      margin: 0 auto;
    }

    .artifact-print-snapshot {
      display: none;
    }

    @media print {
      @page {
        size: A4;
        margin: 12mm 12mm 14mm 12mm;
      }
      body {
        background-color: var(--bg) !important;
        background-image: none !important;
        print-color-adjust: exact;
        -webkit-print-color-adjust: exact;
      }
      .no-print {
        display: none !important;
      }
      .doc-article {
        max-width: none !important;
      }
      .doc-header {
        margin-top: 6px;
        padding: 14px 18px;
      }
      .doc-message {
        margin-bottom: 16px;
        padding: 14px 18px;
      }
      .doc-body img, .doc-body svg {
        max-height: 220mm;
        width: auto;
        max-width: 100%;
      }
      .artifact-frame.has-print-fallback {
        display: none !important;
      }
      .artifact-print-snapshot {
        display: block !important;
      }
      .doc-body thead {
        display: table-header-group;
      }
      .doc-body tr {
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .doc-body table {
        break-inside: auto;
        page-break-inside: auto;
      }
    }
  `;
}

export function buildStandaloneHtmlDocument(
  messages: CapturedMessage[],
  artifacts: CapturedArtifact[],
  options: HtmlExportOptions
): string {
  const visibleMessages = options.includePrompts
    ? messages
    : messages.filter((m) => m.role !== 'user');

  const consumedArtifactIds = new Set<string>();
  const messageBlocks = visibleMessages
    .map((msg, idx) => {
      const resolved = resolveInlineArtifacts(msg.html, msg.artifacts || [], artifacts);
      resolved.consumedIds.forEach((id) => consumedArtifactIds.add(id));
      const roleBadge = options.includePrompts
        ? `<div class="doc-role-badge">${msg.role === 'user' ? 'Prompt' : 'Answer'}</div>`
        : '';
      return `
        <section class="doc-message" data-role="${msg.role}" id="section-${idx + 1}">
          ${roleBadge}
          <div class="doc-body">${resolved.html}</div>
        </section>
      `;
    })
    .join('\n');

  const remainingArtifacts = artifacts.filter((a) => !consumedArtifactIds.has(a.id));
  const artifactsHtml =
    options.showArtifacts && remainingArtifacts.length > 0
      ? `
        <section class="artifacts-section">
          <h2>Interactive Visualizations &amp; Artifacts</h2>
          ${remainingArtifacts.map((art) => renderArtifactCardHtml(art)).join('\n')}
        </section>
      `
      : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(options.title)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background-color: var(--bg);
      color: var(--text);
    }
    .offline-topbar {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      padding: 10px 20px;
      background: var(--surface);
      border-bottom: 2px dashed var(--border);
    }
    .offline-topbar-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }
    .offline-btn {
      padding: 5px 10px;
      border-radius: 10px 4px 10px 5px;
      border: 1.5px solid var(--border);
      background: var(--surface-2);
      color: var(--text);
      cursor: pointer;
      font-size: 12px;
      font-weight: 700;
    }
    .offline-shell {
      max-width: 940px;
      margin: 0 auto;
      padding: 24px 20px 60px;
    }
    ${buildDocumentCss(options.customFontDataUrl)}
  </style>
</head>
<body data-theme="${options.theme}" data-font="${options.font}" data-density="${options.density}" data-diagram-mode="${options.diagramMode}">
  <div class="offline-topbar no-print">
    <strong>${escapeHtml(options.title)}</strong>
    <div class="offline-topbar-actions">
      <button class="offline-btn" type="button" onclick="setTheme('crayon-cream')">Cream</button>
      <button class="offline-btn" type="button" onclick="setTheme('crayon-mint')">Mint</button>
      <button class="offline-btn" type="button" onclick="setTheme('crayon-lavender')">Lavender</button>
      <button class="offline-btn" type="button" onclick="setTheme('crayon-peach')">Peach</button>
      <button class="offline-btn" type="button" onclick="setTheme('crayon-chalk')">Chalk</button>
      <button class="offline-btn" type="button" onclick="window.print()">Print / PDF</button>
    </div>
  </div>
  <div class="offline-shell">
    <article class="doc-article">
      <header class="doc-header">
        <h1 class="doc-title">${escapeHtml(options.title)}</h1>
      </header>
      ${messageBlocks}
      ${artifactsHtml}
    </article>
  </div>
  <script>
    function setTheme(theme) {
      document.body.setAttribute('data-theme', theme);
    }
  </script>
</body>
</html>`;
}
