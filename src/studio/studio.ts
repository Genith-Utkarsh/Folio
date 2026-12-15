import {
  buildDocumentCss,
  buildStandaloneHtmlDocument,
  escapeHtml,
  renderArtifactCardHtml,
  resolveInlineArtifacts,
  slugifyFilename,
  type DiagramMode,
  type StudioDensity,
  type StudioFont,
  type StudioTheme,
} from '../exporters/html.js';
import { buildMarkdownDocument } from '../exporters/markdown.js';
import type { CapturedThread } from '../types/capture.js';

const CUSTOM_FONT_KEY = 'gptext_custom_font';

interface StoredCustomFont {
  name: string;
  dataUrl: string;
}

const titleInput = document.getElementById('doc-title-input') as HTMLInputElement;
const themeSelect = document.getElementById('theme-select') as HTMLSelectElement;
const fontSelect = document.getElementById('font-select') as HTMLSelectElement;
const customFontOption = document.getElementById('custom-font-option') as HTMLOptionElement;
const fontFileInput = document.getElementById('font-file-input') as HTMLInputElement;
const densitySelect = document.getElementById('density-select') as HTMLSelectElement;
const diagramSelect = document.getElementById('diagram-select') as HTMLSelectElement;
const togglePrompts = document.getElementById('toggle-prompts') as HTMLInputElement;
const toggleMdVisuals = document.getElementById('toggle-md-visuals') as HTMLInputElement;
const zoomOutBtn = document.getElementById('btn-zoom-out') as HTMLButtonElement;
const zoomInBtn = document.getElementById('btn-zoom-in') as HTMLButtonElement;
const zoomLabel = document.getElementById('zoom-label')!;
const toggleEditBtn = document.getElementById('btn-toggle-edit') as HTMLButtonElement;
const previewContainer = document.getElementById('studio-preview')!;
const toastEl = document.getElementById('studio-toast')!;

let thread: CapturedThread | null = null;
let excludedIds = new Set<string>();
let customFont: StoredCustomFont | null = null;
let zoomLevel = 1.0;
let editMode = false;
let toastTimer: number | undefined;

function injectDocumentStyles(): void {
  const existing = document.getElementById('gptext-doc-styles');
  const style = existing || document.createElement('style');
  style.id = 'gptext-doc-styles';
  style.textContent = buildDocumentCss(customFont?.dataUrl);
  if (!existing) {
    document.head.appendChild(style);
  }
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

function applyZoom(): void {
  const pct = Math.round(zoomLevel * 100);
  zoomLabel.textContent = `${pct}%`;
  const article = previewContainer.querySelector<HTMLElement>('.doc-article');
  if (article) {
    (article.style as unknown as { zoom: string }).zoom = String(zoomLevel);
  }
}

function syncEditsFromDom(): void {
  if (!thread) return;
  const sections = previewContainer.querySelectorAll<HTMLElement>('.doc-message[data-msg-id]');
  for (const sec of Array.from(sections)) {
    const id = sec.getAttribute('data-msg-id');
    const body = sec.querySelector<HTMLElement>('.doc-body');
    if (!id || !body) continue;
    const msg = thread.messages.find((m) => m.id === id);
    if (msg) {
      msg.html = body.innerHTML;
    }
  }
}

function renderPreview(): void {
  if (!thread) return;

  const docTitle = titleInput.value.trim() || thread.title;
  document.title = `${docTitle} — ChatNote Studio`;

  const theme = themeSelect.value as StudioTheme;
  const font = fontSelect.value as StudioFont;
  const density = densitySelect.value as StudioDensity;
  const diagramMode = diagramSelect.value as DiagramMode;
  const includePrompts = togglePrompts.checked;

  document.body.setAttribute('data-theme', theme);
  document.body.setAttribute('data-font', font);
  document.body.setAttribute('data-density', density);
  document.body.setAttribute('data-diagram-mode', diagramMode);

  const activeMessages = getActiveMessages();
  const visibleMessages = includePrompts
    ? activeMessages
    : activeMessages.filter((m) => m.role !== 'user');

  const consumedArtifactIds = new Set<string>();
  const messageHtml = visibleMessages
    .map((msg) => {
      const resolved = resolveInlineArtifacts(
        msg.html,
        msg.artifacts || [],
        thread!.pageArtifacts
      );
      resolved.consumedIds.forEach((id) => consumedArtifactIds.add(id));
      const roleLabel = msg.role === 'user' ? 'Prompt' : 'Answer';
      return `
        <section class="doc-message" data-role="${msg.role}" data-msg-id="${escapeHtml(msg.id)}">
          <div class="msg-toolbar no-print">
            <span class="doc-role-badge">${roleLabel}</span>
            <button type="button" class="msg-remove-btn" data-remove-id="${escapeHtml(msg.id)}">
              Remove
            </button>
          </div>
          <div class="doc-body"${editMode ? ' contenteditable="true"' : ''}>${resolved.html}</div>
        </section>
      `;
    })
    .join('\n');

  const remainingArtifacts = thread.pageArtifacts.filter((a) => !consumedArtifactIds.has(a.id));
  const artifactsHtml =
    remainingArtifacts.length > 0
      ? `
        <section class="artifacts-section">
          <h2>Visualizations &amp; Artifacts (${remainingArtifacts.length})</h2>
          ${remainingArtifacts.map((art) => renderArtifactCardHtml(art)).join('\n')}
        </section>
      `
      : '';

  previewContainer.innerHTML = `
    <article class="doc-article">
      <header class="doc-header">
        <h1 class="doc-title">${escapeHtml(docTitle)}</h1>
      </header>
      ${
        visibleMessages.length > 0
          ? messageHtml
          : '<div class="loading-state">No blocks selected. Enable Prompts or reload capture.</div>'
      }
      ${artifactsHtml}
    </article>
  `;

  applyZoom();
}

previewContainer.addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-remove-id]');
  if (!btn) return;
  const id = btn.dataset.removeId;
  if (!id) return;
  syncEditsFromDom();
  excludedIds.add(id);
  renderPreview();
  showToast('Section removed from export');
});

previewContainer.addEventListener('input', () => {
  if (editMode) {
    syncEditsFromDom();
  }
});

zoomOutBtn.addEventListener('click', () => {
  zoomLevel = Math.max(0.75, Math.round((zoomLevel - 0.1) * 100) / 100);
  applyZoom();
});

zoomInBtn.addEventListener('click', () => {
  zoomLevel = Math.min(1.6, Math.round((zoomLevel + 0.1) * 100) / 100);
  applyZoom();
});

toggleEditBtn.addEventListener('click', () => {
  syncEditsFromDom();
  editMode = !editMode;
  toggleEditBtn.classList.toggle('is-active', editMode);
  toggleEditBtn.textContent = editMode ? 'Done Editing' : 'Edit Notes';
  renderPreview();
  showToast(editMode ? 'Edit mode ON — click any note text to edit' : 'Edits saved');
});

fontFileInput.addEventListener('change', async () => {
  const file = fontFileInput.files?.[0];
  if (!file) return;

  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () =>
        typeof reader.result === 'string'
          ? resolve(reader.result)
          : reject(new Error('Could not read font file'));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });

    const cleanName = file.name.replace(/\.(ttf|otf|woff2?)$/i, '');
    customFont = { name: cleanName, dataUrl };
    await chrome.storage.local.set({ [CUSTOM_FONT_KEY]: customFont });

    customFontOption.hidden = false;
    customFontOption.textContent = `Custom: ${cleanName}`;
    fontSelect.value = 'custom';

    injectDocumentStyles();
    renderPreview();
    showToast(`Loaded font "${cleanName}"`);
  } catch (err) {
    showToast(`Font error: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    fontFileInput.value = '';
  }
});

document.getElementById('btn-print-pdf')?.addEventListener('click', () => {
  syncEditsFromDom();
  window.print();
});

document.getElementById('btn-download-html')?.addEventListener('click', () => {
  if (!thread) return;
  syncEditsFromDom();
  const docTitle = titleInput.value.trim() || thread.title;
  const html = buildStandaloneHtmlDocument(getActiveMessages(), thread.pageArtifacts, {
    title: docTitle,
    hostTheme: thread.hostTheme,
    theme: themeSelect.value as StudioTheme,
    font: fontSelect.value as StudioFont,
    customFontDataUrl: customFont?.dataUrl,
    density: densitySelect.value as StudioDensity,
    diagramMode: diagramSelect.value as DiagramMode,
    includePrompts: togglePrompts.checked,
    showArtifacts: true,
  });
  downloadTextFile(`${slugifyFilename(docTitle)}.html`, html, 'text/html;charset=utf-8');
  showToast('Downloaded self-contained HTML');
});

document.getElementById('btn-download-md')?.addEventListener('click', () => {
  if (!thread) return;
  syncEditsFromDom();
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
  syncEditsFromDom();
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

[titleInput, themeSelect, fontSelect, densitySelect, diagramSelect, togglePrompts].forEach((el) => {
  el.addEventListener('change', () => {
    syncEditsFromDom();
    renderPreview();
  });
});
titleInput.addEventListener('input', () => {
  if (!thread) return;
  const docTitle = titleInput.value.trim() || thread.title;
  document.title = `${docTitle} — ChatNote Studio`;
  const h1 = previewContainer.querySelector<HTMLElement>('.doc-title');
  if (h1) h1.textContent = docTitle;
});

async function init(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const captureId = params.get('captureId');
  if (!captureId) {
    injectDocumentStyles();
    previewContainer.innerHTML = `<div class="loading-state">Missing captureId parameter.</div>`;
    return;
  }

  const stored = await chrome.storage.local.get<Record<string, any>>([captureId, CUSTOM_FONT_KEY]);
  if (stored[CUSTOM_FONT_KEY]?.dataUrl) {
    customFont = stored[CUSTOM_FONT_KEY] as StoredCustomFont;
    customFontOption.hidden = false;
    customFontOption.textContent = `Custom: ${customFont.name}`;
    fontSelect.value = 'custom';
  }

  injectDocumentStyles();

  const data = stored[captureId] as CapturedThread | undefined;
  if (!data) {
    previewContainer.innerHTML = `<div class="loading-state">Capture not found or expired. Re-export from ChatGPT.</div>`;
    return;
  }

  thread = data;
  titleInput.value = data.title;
  const hasPrompts = data.messages.some((m) => m.role === 'user');
  togglePrompts.checked = hasPrompts;

  renderPreview();
}

init();
