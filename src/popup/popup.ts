import type { RuntimeRequest, RuntimeResponse, SelectionItemSummary } from '../types/capture.js';

interface ThreadSummaryData {
  title: string;
  totalCount: number;
  assistantCount: number;
  items: SelectionItemSummary[];
}

const container = document.getElementById('app-content')!;

function renderUnsupported(): void {
  container.innerHTML = `
    <div class="status-card">
      <div class="thread-title">Open a ChatGPT conversation</div>
      <div class="thread-meta">
        Navigate to <strong>chatgpt.com</strong> and open any conversation with notes, tables, diagrams, or visualizations to export it to PDF, HTML, or Markdown.
      </div>
    </div>
    <div class="actions">
      <button id="open-chatgpt" class="btn btn-primary" type="button">
        <span>Open ChatGPT</span>
        <span class="btn-hint">chatgpt.com →</span>
      </button>
    </div>
  `;

  document.getElementById('open-chatgpt')?.addEventListener('click', () => {
    chrome.tabs.create({ url: 'https://chatgpt.com/', active: true });
    window.close();
  });
}

function renderError(message: string): void {
  const existing = container.querySelector('.error-text');
  if (existing) {
    existing.textContent = message;
    return;
  }
  const err = document.createElement('div');
  err.className = 'error-text';
  err.textContent = message;
  container.appendChild(err);
}

async function sendToTab<T>(tabId: number, payload: RuntimeRequest): Promise<RuntimeResponse<T>> {
  return chrome.tabs.sendMessage<RuntimeRequest, RuntimeResponse<T>>(tabId, payload);
}

function renderSupported(tabId: number, summary: ThreadSummaryData): void {
  const visualCount = summary.items.filter((i) => i.hasVisuals).length;

  container.innerHTML = `
    <div class="status-card">
      <div class="thread-title"></div>
      <div class="thread-meta">
        ${summary.totalCount} messages (${summary.assistantCount} AI answers${
          visualCount > 0 ? ` • ${visualCount} with visuals/tables/code` : ''
        })
      </div>
    </div>

    <div class="actions">
      <button id="export-assistant" class="btn btn-primary" type="button" ${
        summary.assistantCount === 0 ? 'disabled' : ''
      }>
        <span>Export AI Notes Only</span>
        <span class="btn-hint">${summary.assistantCount} blocks</span>
      </button>

      <button id="export-all" class="btn" type="button" ${
        summary.totalCount === 0 ? 'disabled' : ''
      }>
        <span>Export Entire Conversation</span>
        <span class="btn-hint">${summary.totalCount} blocks</span>
      </button>

      <button id="pick-on-page" class="btn" type="button" ${
        summary.totalCount === 0 ? 'disabled' : ''
      }>
        <span>Pick Specific Messages</span>
        <span class="btn-hint">Select on page</span>
      </button>
    </div>
  `;

  const titleEl = container.querySelector('.thread-title');
  if (titleEl) titleEl.textContent = summary.title;

  const setBusy = (busy: boolean) => {
    container.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      b.disabled = busy;
    });
  };

  document.getElementById('export-assistant')?.addEventListener('click', async () => {
    try {
      setBusy(true);
      const res = await sendToTab(tabId, { type: 'CAPTURE_MESSAGES', mode: 'assistant' });
      if (!res?.ok) throw new Error(res?.error || 'Export failed');
      window.close();
    } catch (err) {
      setBusy(false);
      renderError(err instanceof Error ? err.message : String(err));
    }
  });

  document.getElementById('export-all')?.addEventListener('click', async () => {
    try {
      setBusy(true);
      const res = await sendToTab(tabId, { type: 'CAPTURE_MESSAGES', mode: 'all' });
      if (!res?.ok) throw new Error(res?.error || 'Export failed');
      window.close();
    } catch (err) {
      setBusy(false);
      renderError(err instanceof Error ? err.message : String(err));
    }
  });

  document.getElementById('pick-on-page')?.addEventListener('click', async () => {
    try {
      await sendToTab(tabId, { type: 'TOGGLE_SELECTION_MODE', enabled: true });
      window.close();
    } catch (err) {
      renderError(err instanceof Error ? err.message : String(err));
    }
  });
}

async function ensureContentScriptAndSummarize(tabId: number): Promise<ThreadSummaryData> {
  try {
    const res = await sendToTab<ThreadSummaryData>(tabId, { type: 'GET_THREAD_SUMMARY' });
    if (res?.ok && res.data) {
      return res.data;
    }
  } catch {
    // Tab was probably already open before extension install/reload — inject dynamically
  }

  await chrome.scripting.insertCSS({
    target: { tabId },
    files: ['content/overlay.css'],
  });
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ['content.js'],
  });

  const retry = await sendToTab<ThreadSummaryData>(tabId, { type: 'GET_THREAD_SUMMARY' });
  if (!retry?.ok || !retry.data) {
    throw new Error(retry?.error || 'Could not read messages on this ChatGPT page.');
  }
  return retry.data;
}

async function init(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url || '';
  const isChatGpt = /^https:\/\/(chatgpt\.com|chat\.openai\.com)\//i.test(url);

  if (!tab?.id || !isChatGpt) {
    renderUnsupported();
    return;
  }

  try {
    const summary = await ensureContentScriptAndSummarize(tab.id);
    renderSupported(tab.id, summary);
  } catch (err) {
    renderUnsupported();
    renderError(
      `Could not connect to the ChatGPT page (${
        err instanceof Error ? err.message : String(err)
      }). Try reloading the tab.`
    );
  }
}

init();
