import {
  assignHeadingAnchors,
  buildDocumentCss,
  buildStandaloneHtmlDocument,
  escapeHtml,
  renderArtifactCardHtml,
  resolveInlineArtifacts,
  slugifyFilename,
  type DiagramMode,
  type StudioDensity,
  type StudioTheme,
  type TocEntry,
} from '../exporters/html.js';
import { buildMarkdownDocument } from '../exporters/markdown.js';
import type { CapturedThread } from '../types/capture.js';

const titleInput = document.getElementById('doc-title-input') as HTMLInputElement;
const themeSelect = document.getElementById('theme-select') as HTMLSelectElement;
const densitySelect = document.getElementById('density-select') as HTMLSelectElement;
const diagramSelect = document.getElementById('diagram-select') as HTMLSelectElement;
const togglePrompts = document.getElementById('toggle-prompts') as HTMLInputElement;
const toggleToc = document.getElementById('toggle-toc') as HTMLInputElement;
const toggleMdVisuals = document.getElementById('toggle-md-visuals') as HTMLInputElement;
const tocContainer = document.getElementById('studio-toc')!;
const previewContainer = document.getElementById('studio-preview')!;
const toastEl = document.getElementById('studio-toast')!;

let thread: CapturedThread | null = null;
let excludedIds = new Set<string>();
let toastTimer: number | undefined;

function injectDocumentStyles(): void {
  const style = document.createElement('style');
  style.id = 'gptext-doc-styles';
  style.textContent = buildDocumentCss();
  document.head.appendChild(style);
}

function showToast(msg: string): void {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.hidden = true;
  }, 2400);
}

function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getActiveMessages() {
  if (!thread) return [];
  return thread.messages.filter((m) => !excludedIds.has(m.id));
}

function renderPreview(): void {
  if (!thread) return;

  const docTitle = titleInput.value.trim() || thread.title;
  document.title = `${docTitle} — ChatNote Studio`;

  const theme = themeSelect.value as StudioTheme;
  const density = densitySelect.value as StudioDensity;
  const diagramMode = diagramSelect.value as DiagramMode;
  const includePrompts = togglePrompts.checked;
  const showToc = toggleToc.checked;

  document.body.setAttribute('data-theme', theme);
  document.body.setAttribute('data-density', density);
  document.body.setAttribute('data-diagram-mode', diagramMode);

  const activeMessages = getActiveMessages();
  const visibleMessages = includePrompts
    ? activeMessages
    : activeMessages.filter((m) => m.role !== 'user');

  const allToc: TocEntry[] = [];
  const consumedArtifactIds = new Set<string>();
  const messageHtml = visibleMessages
    .map((msg, idx) => {
      const resolved = resolveInlineArtifacts(
        msg.html,
        msg.artifacts || [],
        thread!.pageArtifacts
      );
      resolved.consumedIds.forEach((id) => consumedArtifactIds.add(id));
      const { html, toc } = assignHeadingAnchors(resolved.html, `studio-m-${idx + 1}`);
      allToc.push(...toc);
      const roleLabel = msg.role === 'user' ? 'Prompt' : 'Answer';
      return `
        <section class="doc-message" data-role="${msg.role}" data-msg-id="${escapeHtml(msg.id)}">
          <div class="msg-toolbar no-print">
            <span class="doc-role-badge">${roleLabel}</span>
            <button type="button" class="msg-remove-btn" data-remove-id="${escapeHtml(msg.id)}">
              Remove
            </button>
          </div>
          <div class="doc-body">${html}</div>
        </section>
      `;
    })
    .join('\n');

  const remainingArtifacts = thread.pageArtifacts.filter((a) => !consumedArtifactIds.has(a.id));
  const artifactsHtml =
    remainingArtifacts.length > 0
      ? `
        <section class="artifacts-section">
          <h2>Interactive Visualizations &amp; Artifacts (${remainingArtifacts.length})</h2>
          ${remainingArtifacts.map((art) => renderArtifactCardHtml(art)).join('\n')}
        </section>
      `
      : '';

  previewContainer.innerHTML = `
    <article class="doc-article">
      <header class="doc-header">
        <h1 class="doc-title">${escapeHtml(docTitle)}</h1>
        <div class="doc-meta">
          <span>Captured: ${escapeHtml(new Date(thread.capturedAt).toLocaleString())}</span>
          <span>Blocks: ${visibleMessages.length}</span>
          <span>Source: <a href="${escapeHtml(thread.sourceUrl)}" target="_blank" rel="noreferrer">${escapeHtml(thread.sourceUrl)}</a></span>
        </div>
      </header>
      ${
        visibleMessages.length > 0
          ? messageHtml
          : '<div class="loading-state">No blocks selected. Enable Prompts or reload capture.</div>'
      }
      ${artifactsHtml}
    </article>
  `;

  if (showToc && allToc.length > 0) {
    tocContainer.hidden = false;
    tocContainer.innerHTML = `
      <div class="toc-title">Table of Contents</div>
      <nav>
        ${allToc
          .map(
            (t) =>
              `<a class="toc-link toc-l${t.level}" href="#${escapeHtml(t.id)}">${escapeHtml(
                t.text
              )}</a>`
          )
          .join('')}
      </nav>
    `;
  } else {
    tocContainer.hidden = true;
    tocContainer.innerHTML = '';
  }
}

previewContainer.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-remove-id]');
  if (!btn) return;
  const id = btn.dataset.removeId;
  if (!id) return;
  excludedIds.add(id);
  renderPreview();
  showToast('Section removed from export');
});

document.getElementById('btn-print-pdf')?.addEventListener('click', () => {
  window.print();
});

document.getElementById('btn-download-html')?.addEventListener('click', () => {
  if (!thread) return;
  const docTitle = titleInput.value.trim() || thread.title;
  const html = buildStandaloneHtmlDocument(getActiveMessages(), thread.pageArtifacts, {
    title: docTitle,
    sourceUrl: thread.sourceUrl,
    capturedAt: thread.capturedAt,
    hostTheme: thread.hostTheme,
    theme: themeSelect.value as StudioTheme,
    density: densitySelect.value as StudioDensity,
    diagramMode: diagramSelect.value as DiagramMode,
    includePrompts: togglePrompts.checked,
    showToc: toggleToc.checked,
    showArtifacts: true,
  });
  downloadTextFile(`${slugifyFilename(docTitle)}.html`, html, 'text/html;charset=utf-8');
  showToast('Downloaded self-contained HTML');
});

document.getElementById('btn-download-md')?.addEventListener('click', () => {
  if (!thread) return;
  const docTitle = titleInput.value.trim() || thread.title;
  const md = buildMarkdownDocument(getActiveMessages(), thread.pageArtifacts, {
    title: docTitle,
    sourceUrl: thread.sourceUrl,
    capturedAt: thread.capturedAt,
    includePrompts: togglePrompts.checked,
    embedVisuals: toggleMdVisuals.checked,
  });
  downloadTextFile(`${slugifyFilename(docTitle)}.md`, md, 'text/markdown;charset=utf-8');
  showToast('Downloaded Markdown file');
});

document.getElementById('btn-copy-md')?.addEventListener('click', async () => {
  if (!thread) return;
  const docTitle = titleInput.value.trim() || thread.title;
  const md = buildMarkdownDocument(getActiveMessages(), thread.pageArtifacts, {
    title: docTitle,
    sourceUrl: thread.sourceUrl,
    capturedAt: thread.capturedAt,
    includePrompts: togglePrompts.checked,
    embedVisuals: toggleMdVisuals.checked,
  });
  await navigator.clipboard.writeText(md);
  showToast('Markdown copied to clipboard');
});

[titleInput, themeSelect, densitySelect, diagramSelect, togglePrompts, toggleToc].forEach((el) => {
  el.addEventListener('change', renderPreview);
});
titleInput.addEventListener('input', renderPreview);

async function init(): Promise<void> {
  injectDocumentStyles();

  const params = new URLSearchParams(window.location.search);
  const captureId = params.get('captureId');
  if (!captureId) {
    previewContainer.innerHTML = `<div class="loading-state">Missing captureId parameter.</div>`;
    return;
  }

  const stored = await chrome.storage.local.get<Record<string, CapturedThread>>(captureId);
  const data = stored[captureId];
  if (!data) {
    previewContainer.innerHTML = `<div class="loading-state">Capture not found or expired. Re-export from ChatGPT.</div>`;
    return;
  }

  thread = data;
  titleInput.value = data.title;
  // Default: if user only captured assistant turns, uncheck Prompts toggle automatically
  const hasPrompts = data.messages.some((m) => m.role === 'user');
  togglePrompts.checked = hasPrompts;

  renderPreview();
}

init();
