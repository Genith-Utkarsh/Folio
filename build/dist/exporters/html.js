export function escapeHtml(str) {
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
export function slugifyFilename(title) {
    const slug = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60);
    return slug || 'chatgpt-notes';
}
export function assignHeadingAnchors(html, prefix) {
    const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
    const root = doc.body.firstElementChild || doc.body;
    const toc = [];
    const headings = Array.from(root.querySelectorAll('h1, h2, h3'));
    headings.forEach((h, i) => {
        const text = (h.textContent || '').trim();
        if (!text)
            return;
        const id = `${prefix}-h-${i + 1}`;
        h.id = id;
        toc.push({
            id,
            text,
            level: Number(h.tagName.slice(1)),
        });
    });
    return { html: root.innerHTML, toc };
}
export function renderArtifactCardHtml(art) {
    const body = art.srcdoc
        ? `<iframe class="artifact-frame${art.previewDataUrl ? ' has-print-fallback' : ''}" sandbox="allow-scripts" srcdoc="${escapeHtml(art.srcdoc)}" title="${escapeHtml(art.title)}"></iframe>${art.previewDataUrl
            ? `<img class="artifact-print-snapshot" src="${art.previewDataUrl}" alt="${escapeHtml(art.title)}" />`
            : ''}`
        : art.previewDataUrl
            ? `<img src="${art.previewDataUrl}" alt="${escapeHtml(art.title)}" />`
            : art.sourceUrl
                ? `<iframe class="artifact-frame" sandbox="allow-scripts allow-same-origin" src="${escapeHtml(art.sourceUrl)}" title="${escapeHtml(art.title)}"></iframe>`
                : `<pre><code>${escapeHtml(art.sourceCode || '')}</code></pre>`;
    return `
    <div class="artifact-card">
      <div class="artifact-card-header">
        <span>${escapeHtml(art.title)}</span>
        <span>${escapeHtml(art.kind)}</span>
      </div>
      ${body}
    </div>
  `;
}
export function resolveInlineArtifacts(html, msgArtifacts, pageArtifacts) {
    const all = [...msgArtifacts, ...pageArtifacts];
    const consumedIds = new Set();
    if (all.length === 0 || !html.includes('gptext-artifact-placeholder')) {
        return { html, consumedIds };
    }
    const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
    const root = doc.body.firstElementChild || doc.body;
    const placeholders = Array.from(root.querySelectorAll('.gptext-artifact-placeholder'));
    for (const ph of placeholders) {
        const artId = ph.getAttribute('data-artifact-id') || '';
        const frameSrc = ph.getAttribute('data-frame-src') || '';
        const match = all.find((a) => a.id === artId) ||
            (frameSrc ? all.find((a) => a.sourceUrl === frameSrc) : undefined) ||
            pageArtifacts.find((a) => !consumedIds.has(a.id) && a.kind === 'html-iframe');
        if (match) {
            consumedIds.add(match.id);
            const wrap = doc.createElement('div');
            wrap.innerHTML = renderArtifactCardHtml(match);
            if (wrap.firstElementChild) {
                ph.replaceWith(wrap.firstElementChild);
            }
        }
    }
    return { html: root.innerHTML, consumedIds };
}
export function buildDocumentCss() {
    return `
    :root {
      --bg: #ffffff;
      --surface: #f8fafc;
      --surface-2: #f1f5f9;
      --text: #0f172a;
      --muted: #475569;
      --border: #cbd5e1;
      --accent: #2563eb;
      --code-bg: #0f172a;
      --code-text: #e2e8f0;
      --inline-code-bg: #e2e8f0;
      --inline-code-text: #0f172a;
      --prompt-bg: #eff6ff;
      --prompt-border: #93c5fd;
    }

    body[data-theme="crayon"] {
      --bg: #faf8f5;
      --surface: #ffffff;
      --surface-2: #f4ede2;
      --text: #1e293b;
      --muted: #57534e;
      --border: #3d405b;
      --accent: #e07a5f;
      --code-bg: #1e293b;
      --code-text: #f8fafc;
      --inline-code-bg: #fef3c7;
      --inline-code-text: #78350f;
      --prompt-bg: #eef2ff;
      --prompt-border: #6366f1;
    }

    body[data-theme="sepia"] {
      --bg: #fbf7ef;
      --surface: #f4ecdc;
      --surface-2: #ece0c9;
      --text: #292118;
      --muted: #6b5b47;
      --border: #d6c5a9;
      --accent: #9a3412;
      --inline-code-bg: #eadcc4;
      --inline-code-text: #292118;
      --prompt-bg: #f3e8d2;
      --prompt-border: #d4b483;
    }

    body[data-theme="dark"] {
      --bg: #0b1120;
      --surface: #111827;
      --surface-2: #1e293b;
      --text: #f1f5f9;
      --muted: #94a3b8;
      --border: #334155;
      --accent: #38bdf8;
      --code-bg: #020617;
      --code-text: #e2e8f0;
      --inline-code-bg: #1e293b;
      --inline-code-text: #e2e8f0;
      --prompt-bg: #172554;
      --prompt-border: #1d4ed8;
    }

    .doc-article {
      color: var(--text);
      line-height: 1.72;
      font-size: 15.5px;
      font-family: "Google Sans", "Product Sans", "Plus Jakarta Sans", "Inter", "DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }

    body[data-density="compact"] .doc-article {
      font-size: 13.5px;
      line-height: 1.52;
    }

    .doc-header {
      border-bottom: 2px solid var(--border);
      padding-bottom: 16px;
      margin-bottom: 24px;
    }

    .doc-title {
      margin: 0 0 8px;
      font-size: 28px;
      line-height: 1.25;
      font-weight: 800;
      color: var(--text);
    }

    .doc-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      font-size: 12.5px;
      color: var(--muted);
    }

    .doc-meta a {
      color: var(--accent);
      text-decoration: none;
    }

    .doc-message {
      margin-bottom: 22px;
      padding: 16px 20px;
      border-radius: 12px;
      background: var(--surface);
      border: 1px solid var(--border);
    }

    .doc-message[data-role="user"] {
      background: var(--prompt-bg);
      border-color: var(--prompt-border);
    }

    .doc-role-badge {
      display: inline-block;
      margin-bottom: 10px;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      background: var(--surface-2);
      color: var(--muted);
    }

    .doc-body h1, .doc-body h2, .doc-body h3, .doc-body h4 {
      margin-top: 1.3em;
      margin-bottom: 0.5em;
      line-height: 1.3;
      color: var(--text);
      break-after: avoid;
      page-break-after: avoid;
    }

    .doc-body h1:first-child, .doc-body h2:first-child, .doc-body p:first-child {
      margin-top: 0;
    }

    .doc-body p, .doc-body li, .doc-body td, .doc-body th, .doc-body a {
      overflow-wrap: anywhere;
    }

    .doc-body p {
      margin: 0.7em 0;
    }

    .doc-body ul, .doc-body ol {
      padding-left: 1.5em;
      margin: 0.6em 0;
    }

    .doc-body li {
      margin: 0.3em 0;
    }

    .doc-body blockquote {
      margin: 1em 0;
      padding: 8px 14px;
      border-left: 4px solid var(--accent);
      background: var(--surface-2);
      border-radius: 0 8px 8px 0;
      color: var(--muted);
      break-inside: avoid;
    }

    .doc-body code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.88em;
      background: var(--inline-code-bg);
      color: var(--inline-code-text);
      padding: 2px 5px;
      border-radius: 5px;
    }

    .doc-body pre {
      position: relative;
      margin: 1em 0;
      padding: 14px 16px;
      border-radius: 10px;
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
      display: block;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #94a3b8;
      margin-bottom: 8px;
    }

    .doc-body pre code {
      background: transparent;
      color: inherit;
      padding: 0;
      font-size: 13px;
      line-height: 1.5;
    }

    .doc-body table {
      width: 100%;
      border-collapse: collapse;
      margin: 1em 0;
      font-size: 0.92em;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .doc-body th, .doc-body td {
      border: 1px solid var(--border);
      padding: 8px 10px;
      text-align: left;
      vertical-align: top;
    }

    .doc-body th {
      background: var(--surface-2);
      font-weight: 700;
    }

    .doc-body img, .doc-body svg {
      max-width: 100%;
      height: auto;
      display: block;
      margin: 1em auto;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    /* Protect dark-mode SVGs from turning invisible on white paper */
    body[data-diagram-mode="original"] .doc-body svg[data-gptext-host-theme="dark"] {
      background: #111827;
      padding: 16px;
      border-radius: 12px;
      border: 1.5px solid #334155;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    body[data-diagram-mode="light-paper"] .doc-body svg[data-gptext-host-theme="dark"] {
      background: #ffffff;
      padding: 12px;
      border-radius: 10px;
      filter: invert(0.92) hue-rotate(180deg);
    }

    .artifact-print-snapshot {
      display: none;
      max-width: 100%;
      height: auto;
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
      border-radius: 8px;
      border: 1px dashed var(--accent);
      background: var(--surface-2);
      font-size: 13px;
      color: var(--muted);
    }

    .artifacts-section {
      margin-top: 32px;
      padding-top: 20px;
      border-top: 2px solid var(--border);
    }

    .artifact-card {
      margin: 16px 0;
      border: 1px solid var(--border);
      border-radius: 12px;
      overflow: hidden;
      background: var(--surface);
      break-inside: avoid;
    }

    .artifact-card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px 14px;
      background: var(--surface-2);
      border-bottom: 1px solid var(--border);
      font-weight: 600;
      font-size: 13.5px;
    }

    .artifact-frame {
      width: 100%;
      min-height: 380px;
      border: 0;
      background: #ffffff;
      display: block;
    }

    /* Crayon Sketchbook Theme — Warm Editorial Paper & Clean Pastel Accents */
    body[data-theme="crayon"] {
      background-image: radial-gradient(#e7e2d8 1px, transparent 1px);
      background-size: 22px 22px;
    }

    body[data-theme="crayon"] .doc-article {
      font-family: "Google Sans", "Product Sans", "Plus Jakarta Sans", "Inter", "Nunito", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }

    body[data-theme="crayon"] .doc-header {
      padding: 18px 22px;
      background: #f4ede2;
      border: 2px solid #3d405b;
      border-radius: 16px 220px 14px 200px / 200px 14px 220px 16px;
      box-shadow: 5px 5px 0 #e6ccb2;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    body[data-theme="crayon"] .doc-title {
      letter-spacing: -0.015em;
      color: #1e293b;
    }

    body[data-theme="crayon"] .doc-message {
      background: #ffffff;
      border: 2px solid #3d405b;
      border-radius: 14px 210px 12px 190px / 190px 12px 210px 14px;
      box-shadow: 4px 4px 0 #e7e0d3;
      padding: 20px 24px;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    body[data-theme="crayon"] .doc-message[data-role="user"] {
      background: #eef2ff;
      border-color: #4f46e5;
      box-shadow: 4px 4px 0 #c7d2fe;
    }

    body[data-theme="crayon"] .doc-role-badge {
      background: #fef3c7;
      color: #78350f;
      border: 1.5px solid #d97706;
      border-radius: 10px 4px 9px 4px;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    body[data-theme="crayon"] .doc-message[data-role="user"] .doc-role-badge {
      background: #e0e7ff;
      color: #3730a3;
      border-color: #4f46e5;
    }

    body[data-theme="crayon"] .doc-body h1,
    body[data-theme="crayon"] .doc-body h2,
    body[data-theme="crayon"] .doc-body h3 {
      display: table;
      color: #1e293b;
      letter-spacing: -0.01em;
      background: linear-gradient(transparent 62%, rgba(244, 162, 97, 0.36) 62%, rgba(244, 162, 97, 0.36) 94%, transparent 94%);
      padding: 1px 6px 2px 2px;
      border-radius: 4px;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    body[data-theme="crayon"] .doc-body blockquote {
      background: #f5f3ff;
      border-left: 5px solid #7c3aed;
      border-top: 1.5px dashed #c4b5fd;
      border-right: 1.5px dashed #c4b5fd;
      border-bottom: 1.5px dashed #c4b5fd;
      border-radius: 4px 14px 12px 4px;
      color: #3b0764;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    body[data-theme="crayon"] .doc-body table {
      border: 2px solid #3d405b;
      border-radius: 10px;
      overflow: hidden;
    }

    body[data-theme="crayon"] .doc-body th {
      background: #e6f4ea;
      color: #14532d;
      border-color: #3d405b;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    body[data-theme="crayon"] .doc-body td {
      background: #ffffff;
      border-color: #cbd5e1;
    }

    body[data-theme="crayon"] .doc-body tr:nth-child(even) td {
      background: #fcfaf7;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    body[data-theme="crayon"] .doc-body pre {
      border: 2px solid #3d405b;
      border-radius: 12px 6px 14px 8px;
      box-shadow: 4px 4px 0 #cbd5e1;
    }

    @media print {
      @page {
        size: A4;
        margin: 13mm 12mm 14mm 12mm;
      }
      body {
        background: #ffffff !important;
      }
      body[data-theme="crayon"] {
        background: #faf8f5 !important;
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
      .doc-message {
        margin-bottom: 14px;
        padding: 14px 18px;
        border: 1px solid var(--border);
        border-radius: 10px;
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
      body[data-theme="paper"] .doc-message {
        background: #ffffff !important;
        border-color: #e2e8f0;
      }
      body[data-theme="paper"] .doc-message[data-role="user"] {
        background: #f1f5f9 !important;
        border-left: 4px solid #2563eb;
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
export function buildStandaloneHtmlDocument(messages, artifacts, options) {
    const visibleMessages = options.includePrompts
        ? messages
        : messages.filter((m) => m.role !== 'user');
    const allToc = [];
    const consumedArtifactIds = new Set();
    const messageBlocks = visibleMessages
        .map((msg, idx) => {
        const resolved = resolveInlineArtifacts(msg.html, msg.artifacts || [], artifacts);
        resolved.consumedIds.forEach((id) => consumedArtifactIds.add(id));
        const { html, toc } = assignHeadingAnchors(resolved.html, `msg-${idx + 1}`);
        allToc.push(...toc);
        const roleBadge = options.includePrompts
            ? `<div class="doc-role-badge">${msg.role === 'user' ? 'Prompt' : 'Answer'}</div>`
            : '';
        return `
        <section class="doc-message" data-role="${msg.role}" id="section-${idx + 1}">
          ${roleBadge}
          <div class="doc-body">${html}</div>
        </section>
      `;
    })
        .join('\n');
    const tocHtml = options.showToc && allToc.length > 0
        ? `
        <aside class="offline-toc no-print">
          <div class="toc-heading">Contents</div>
          <input id="offline-search" class="offline-search" type="search" placeholder="Filter notes…" />
          <nav>
            ${allToc
            .map((t) => `<a class="toc-link toc-l${t.level}" href="#${escapeHtml(t.id)}">${escapeHtml(t.text)}</a>`)
            .join('')}
          </nav>
        </aside>
      `
        : '';
    const remainingArtifacts = artifacts.filter((a) => !consumedArtifactIds.has(a.id));
    const artifactsHtml = options.showArtifacts && remainingArtifacts.length > 0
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
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .offline-topbar {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 10px 20px;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
    }
    .offline-topbar-actions {
      display: flex;
      gap: 8px;
      align-items: center;
    }
    .offline-btn {
      padding: 6px 10px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--surface-2);
      color: var(--text);
      cursor: pointer;
      font-size: 12px;
      font-weight: 600;
    }
    .offline-shell {
      display: flex;
      max-width: 1260px;
      margin: 0 auto;
      gap: 24px;
      padding: 24px 20px 60px;
    }
    .offline-toc {
      width: 260px;
      flex-shrink: 0;
      position: sticky;
      top: 64px;
      align-self: flex-start;
      max-height: calc(100vh - 84px);
      overflow-y: auto;
      padding: 14px;
      border-radius: 12px;
      background: var(--surface);
      border: 1px solid var(--border);
    }
    .toc-heading {
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
      margin-bottom: 8px;
    }
    .offline-search {
      width: 100%;
      padding: 6px 9px;
      margin-bottom: 10px;
      border-radius: 7px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
      font-size: 12.5px;
    }
    .toc-link {
      display: block;
      padding: 4px 0;
      font-size: 12.5px;
      color: var(--muted);
      text-decoration: none;
    }
    .toc-link:hover { color: var(--accent); }
    .toc-l2 { padding-left: 10px; }
    .toc-l3 { padding-left: 20px; font-size: 12px; }
    .doc-article { flex: 1; min-width: 0; max-width: 860px; margin: 0 auto; }
    @media (max-width: 900px) {
      .offline-shell { flex-direction: column; }
      .offline-toc { width: 100%; position: static; max-height: none; }
    }
    ${buildDocumentCss()}
  </style>
</head>
<body data-theme="${options.theme}" data-density="${options.density}" data-diagram-mode="${options.diagramMode}">
  <div class="offline-topbar no-print">
    <strong>${escapeHtml(options.title)}</strong>
    <div class="offline-topbar-actions">
      <button class="offline-btn" type="button" onclick="setTheme('crayon')">Crayon</button>
      <button class="offline-btn" type="button" onclick="setTheme('paper')">Paper</button>
      <button class="offline-btn" type="button" onclick="setTheme('sepia')">Sepia</button>
      <button class="offline-btn" type="button" onclick="setTheme('dark')">Dark</button>
      <button class="offline-btn" type="button" onclick="window.print()">Print / PDF</button>
    </div>
  </div>
  <div class="offline-shell">
    ${tocHtml}
    <article class="doc-article">
      <header class="doc-header">
        <h1 class="doc-title">${escapeHtml(options.title)}</h1>
        <div class="doc-meta">
          <span>Captured: ${escapeHtml(new Date(options.capturedAt).toLocaleString())}</span>
          <span>Source: <a href="${escapeHtml(options.sourceUrl)}" target="_blank" rel="noreferrer">${escapeHtml(options.sourceUrl)}</a></span>
        </div>
      </header>
      ${messageBlocks}
      ${artifactsHtml}
    </article>
  </div>
  <script>
    function setTheme(theme) {
      document.body.setAttribute('data-theme', theme);
    }
    const searchInput = document.getElementById('offline-search');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        const q = searchInput.value.trim().toLowerCase();
        document.querySelectorAll('.doc-message').forEach((sec) => {
          sec.style.display = !q || sec.textContent.toLowerCase().includes(q) ? '' : 'none';
        });
      });
    }
  </script>
</body>
</html>`;
}
