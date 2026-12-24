import type {
  RuntimeRequest,
  RuntimeResponse,
  ScrollSpeed,
  SelectionItemSummary,
} from '../types/capture.js';

const SCROLL_SPEED_KEY = 'folio_scroll_speed';

const SPEED_DESCRIPTIONS: Record<ScrollSpeed, string> = {
  slow: 'Best for huge chats',
  balanced: 'Wait + steady scroll',
  fast: 'Quick capture',
};

interface ThreadSummaryData {
  title: string;
  totalCount: number;
  assistantCount: number;
  items: SelectionItemSummary[];
}

const container = document.getElementById('app-content')!;
let selectedSpeed: ScrollSpeed = 'balanced';

function renderUnsupported(): void {
  container.innerHTML = `
    <div class="status-card">
      <div class="thread-title">Open a ChatGPT conversation</div>
      <div class="thread-meta">
        Open any thread on <strong>chatgpt.com</strong> to auto-capture notes, tables, diagrams, and visualizations into your Crayon Sketchbook.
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
        ${summary.totalCount} blocks (${summary.assistantCount} AI answers${
          visualCount > 0 ? ` • ${visualCount} with visuals/tables` : ''
        })
      </div>
    </div>

    <div class="speed-card">
      <div class="speed-header">
        <span class="speed-label">Scroll Speed</span>
        <span id="speed-hint" class="speed-hint">${SPEED_DESCRIPTIONS[selectedSpeed]}</span>
      </div>
      <div class="speed-pills" role="group" aria-label="Auto-scroll speed">
        <button type="button" class="speed-pill${selectedSpeed === 'slow' ? ' is-active' : ''}" data-speed="slow">Slow</button>
        <button type="button" class="speed-pill${selectedSpeed === 'balanced' ? ' is-active' : ''}" data-speed="balanced">Balanced</button>
        <button type="button" class="speed-pill${selectedSpeed === 'fast' ? ' is-active' : ''}" data-speed="fast">Fast</button>
      </div>
    </div>

    <div class="actions">
      <button id="reload-auto-capture" class="btn btn-primary" type="button">
        <span>Refresh &amp; Auto-Capture All</span>
        <span class="btn-hint">Scroll + Diagrams</span>
      </button>

      <button id="auto-capture-assistant" class="btn btn-secondary" type="button">
        <span>Auto-Capture AI Answers</span>
        <span class="btn-hint">Scroll + Fetch</span>
      </button>

      <button id="auto-capture-current" class="btn" type="button">
        <span>Auto-Capture Full Chat (No Refresh)</span>
        <span class="btn-hint">Scroll Now</span>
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

  const speedHintEl = container.querySelector('#speed-hint');
  container.querySelectorAll<HTMLButtonElement>('.speed-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      const val = pill.dataset.speed;
      if (val !== 'slow' && val !== 'balanced' && val !== 'fast') return;
      selectedSpeed = val;
      if (chrome.storage?.local) {
        chrome.storage.local.set({ [SCROLL_SPEED_KEY]: val }).catch(() => {});
      }
      container.querySelectorAll('.speed-pill').forEach((p) => p.classList.remove('is-active'));
      pill.classList.add('is-active');
      if (speedHintEl) speedHintEl.textContent = SPEED_DESCRIPTIONS[val];
    });
  });

  const setBusy = (busy: boolean) => {
    container.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      b.disabled = busy;
    });
  };

  document.getElementById('reload-auto-capture')?.addEventListener('click', async () => {
    try {
      setBusy(true);
      // Fire-and-forget to service worker so popup can close while tab reloads and auto-scrolls
      chrome.runtime.sendMessage<RuntimeRequest, RuntimeResponse>({
        type: 'RELOAD_AND_AUTO_CAPTURE',
        tabId,
        mode: 'all',
        speed: selectedSpeed,
      });
      window.close();
    } catch (err) {
      setBusy(false);
      renderError(err instanceof Error ? err.message : String(err));
    }
  });

  document.getElementById('auto-capture-assistant')?.addEventListener('click', async () => {
    try {
      setBusy(true);
      sendToTab(tabId, {
        type: 'AUTO_CAPTURE_THREAD',
        mode: 'assistant',
        speed: selectedSpeed,
      }).catch(() => {});
      window.close();
    } catch (err) {
      setBusy(false);
      renderError(err instanceof Error ? err.message : String(err));
    }
  });

  document.getElementById('auto-capture-current')?.addEventListener('click', async () => {
    try {
      setBusy(true);
      sendToTab(tabId, {
        type: 'AUTO_CAPTURE_THREAD',
        mode: 'all',
        speed: selectedSpeed,
      }).catch(() => {});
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
    // Tab was already open before extension install/reload — inject dynamically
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
  try {
    if (chrome.storage?.local) {
      const stored = await chrome.storage.local.get<{ [SCROLL_SPEED_KEY]?: ScrollSpeed }>(
        SCROLL_SPEED_KEY
      );
      const val = stored[SCROLL_SPEED_KEY];
      if (val === 'slow' || val === 'balanced' || val === 'fast') {
        selectedSpeed = val;
      }
    }
  } catch {
    // ignore storage errors
  }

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
