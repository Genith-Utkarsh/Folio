import { chatGPTAdapter } from '../adapters/chatgpt.js';
import { normalizeElement, normalizeMessageNode } from '../core/normalizer.js';
const SCROLL_SPEED_KEY = 'folio_scroll_speed';
const SCROLL_PRESETS = {
    slow: {
        label: 'Slow',
        stepRatio: 0.55,
        minWaitMs: 380,
        quietMs: 480,
        maxWaitMs: 4500,
        visualDwellMs: 950,
        mediaTimeoutMs: 2500,
        topSettleMs: 750,
        maxTopRetries: 5,
        bottomSettleMs: 700,
        bottomRetries: 3,
        maxSteps: 360,
    },
    balanced: {
        label: 'Balanced',
        stepRatio: 0.72,
        minWaitMs: 200,
        quietMs: 280,
        maxWaitMs: 2800,
        visualDwellMs: 550,
        mediaTimeoutMs: 1400,
        topSettleMs: 450,
        maxTopRetries: 3,
        bottomSettleMs: 450,
        bottomRetries: 2,
        maxSteps: 260,
    },
    fast: {
        label: 'Fast',
        stepRatio: 0.88,
        minWaitMs: 90,
        quietMs: 140,
        maxWaitMs: 1200,
        visualDwellMs: 250,
        mediaTimeoutMs: 700,
        topSettleMs: 220,
        maxTopRetries: 1,
        bottomSettleMs: 250,
        bottomRetries: 1,
        maxSteps: 200,
    },
};
let currentScrollSpeed = 'balanced';
function assertExtensionContext() {
    if (typeof chrome === 'undefined' || !chrome.runtime?.id) {
        throw new Error('Folio was reloaded — please refresh this ChatGPT tab (Ctrl+R) and try again.');
    }
}
async function saveAndOpenStudio(payload) {
    assertExtensionContext();
    if (chrome.storage?.local) {
        await chrome.storage.local.set({ [payload.captureId]: payload });
        const openRes = await chrome.runtime.sendMessage({
            type: 'OPEN_STUDIO',
            captureId: payload.captureId,
        });
        if (!openRes?.ok) {
            throw new Error(openRes?.error || 'Could not open Folio Studio tab.');
        }
        return;
    }
    // Fallback if content-script storage API is unavailable
    const fallbackRes = await chrome.runtime.sendMessage({
        type: 'SAVE_AND_OPEN_STUDIO',
        payload,
    });
    if (!fallbackRes?.ok) {
        throw new Error(fallbackRes?.error || 'Could not save and open Folio Studio tab.');
    }
}
async function loadSavedScrollSpeed() {
    try {
        if (typeof chrome === 'undefined' || !chrome.runtime?.id || !chrome.storage?.local) {
            return currentScrollSpeed;
        }
        const stored = await chrome.storage.local.get(SCROLL_SPEED_KEY);
        const val = stored[SCROLL_SPEED_KEY];
        if (val === 'slow' || val === 'balanced' || val === 'fast') {
            currentScrollSpeed = val;
        }
    }
    catch {
        // ignore storage errors
    }
    return currentScrollSpeed;
}
let selectionMode = false;
const selectedIds = new Set();
let currentUrl = window.location.href;
let fabEl = null;
let toolbarEl = null;
let isExporting = false;
function getBadgeList(el) {
    const badges = [];
    const svgs = el.querySelectorAll('svg').length;
    const canvases = el.querySelectorAll('canvas').length;
    const tables = el.querySelectorAll('table').length;
    const code = el.querySelectorAll('pre').length;
    const math = el.querySelectorAll('.katex').length;
    const imgs = el.querySelectorAll('img').length;
    if (svgs > 0 || canvases > 0)
        badges.push('Visuals');
    if (tables > 0)
        badges.push(`${tables} table${tables > 1 ? 's' : ''}`);
    if (math > 0)
        badges.push('Math');
    if (code > 0)
        badges.push('Code');
    if (imgs > 0)
        badges.push('Images');
    return badges;
}
function getThreadSummary() {
    const nodes = chatGPTAdapter.getMessages(document);
    const items = nodes.map((node) => {
        const badges = getBadgeList(node.contentElement);
        const rawText = (node.contentElement.textContent || '').replace(/\s+/g, ' ').trim();
        return {
            id: node.id,
            index: node.index,
            role: node.role,
            textPreview: rawText.length > 90 ? `${rawText.slice(0, 89)}…` : rawText || '(Visual content)',
            hasVisuals: badges.length > 0,
            visualBadges: badges,
        };
    });
    return {
        title: chatGPTAdapter.getTitle(document),
        totalCount: nodes.length,
        assistantCount: nodes.filter((n) => n.role === 'assistant').length,
        items,
    };
}
function clearTurnMarkers() {
    document.querySelectorAll('.gptext-turn-checkbox-wrap').forEach((el) => el.remove());
    document.querySelectorAll('.gptext-turn-selected').forEach((el) => el.classList.remove('gptext-turn-selected'));
    document.querySelectorAll('.gptext-turn-host').forEach((el) => el.classList.remove('gptext-turn-host'));
}
function collectDomDiagnostics() {
    const main = document.querySelector('main');
    const summarizeTree = (el, depth = 0) => {
        const kids = Array.from(el.children);
        const maxChildLen = Math.max(0, ...kids.map((k) => (k.textContent || '').trim().length));
        return {
            tag: el.tagName.toLowerCase(),
            testId: el.getAttribute('data-testid'),
            roleAttr: el.getAttribute('data-message-author-role'),
            cls: typeof el.className === 'string' ? el.className.slice(0, 70) : '',
            textLen: (el.textContent || '').trim().length,
            hasForm: Boolean(el.querySelector('form, textarea')),
            children: depth < 9
                ? kids
                    .filter((k) => depth < 4 || (k.textContent || '').trim().length >= Math.min(20, maxChildLen))
                    .slice(0, 8)
                    .map((c) => summarizeTree(c, depth + 1))
                : kids.length,
        };
    };
    const info = {
        url: window.location.href,
        hasMain: Boolean(main),
        counts: {
            conversationTurn: document.querySelectorAll('[data-testid*="conversation-turn"]').length,
            authorRole: document.querySelectorAll('[data-message-author-role]').length,
            markdown: document.querySelectorAll('.markdown, .prose, [class*="markdown"]').length,
            articles: document.querySelectorAll('main article').length,
            iframes: document.querySelectorAll('iframe').length,
        },
        mainTree: main ? summarizeTree(main, 0) : null,
    };
    return JSON.stringify(info, null, 2);
}
function setToolbarStatus(msg, showDebugButton = false) {
    if (!toolbarEl)
        return;
    const statusEl = toolbarEl.querySelector('.gptext-toolbar-status');
    if (!statusEl)
        return;
    if (!msg) {
        statusEl.hidden = true;
        statusEl.innerHTML = '';
    }
    else {
        statusEl.hidden = false;
        statusEl.textContent = msg;
        if (showDebugButton) {
            const dbg = document.createElement('button');
            dbg.type = 'button';
            dbg.className = 'gptext-btn';
            dbg.style.marginLeft = '8px';
            dbg.style.padding = '2px 8px';
            dbg.textContent = 'Copy DOM Debug';
            dbg.addEventListener('click', async (ev) => {
                ev.stopPropagation();
                const dump = collectDomDiagnostics();
                console.info('[Folio] DOM Diagnostics:\n', dump);
                try {
                    await navigator.clipboard.writeText(dump);
                    dbg.textContent = 'Copied!';
                }
                catch {
                    dbg.textContent = 'Logged in Console';
                }
            });
            statusEl.appendChild(dbg);
        }
    }
}
function syncToolbarState(nodes) {
    if (!toolbarEl)
        return;
    const countEl = toolbarEl.querySelector('.gptext-toolbar-count');
    const exportBtn = toolbarEl.querySelector('[data-action="export"]');
    const validSelected = nodes.filter((n) => selectedIds.has(n.id)).length;
    const promptCount = nodes.filter((n) => n.role === 'user').length;
    const answerCount = nodes.filter((n) => n.role === 'assistant').length;
    if (countEl) {
        countEl.textContent =
            nodes.length === 0
                ? '0 messages detected'
                : `${validSelected} of ${nodes.length} selected (${promptCount} prompts, ${answerCount} answers)`;
    }
    if (exportBtn) {
        exportBtn.disabled = validSelected === 0 || isExporting;
        exportBtn.textContent = isExporting ? 'Capturing…' : `Export Selected (${validSelected})`;
    }
    if (nodes.length === 0) {
        setToolbarStatus('No chat messages detected yet. Scroll the thread or reload ChatGPT.', true);
    }
    else if (promptCount > 0 && answerCount === 0 && !isExporting) {
        setToolbarStatus('Only prompts detected — AI output may use a custom layout.', true);
    }
    else if (!isExporting) {
        setToolbarStatus(null);
    }
}
function renderSelectionMarkers() {
    clearTurnMarkers();
    if (!selectionMode)
        return;
    const nodes = chatGPTAdapter.getMessages(document);
    for (const node of nodes) {
        const turn = node.turnElement;
        turn.classList.add('gptext-turn-host');
        const label = document.createElement('label');
        label.className = 'gptext-turn-checkbox-wrap';
        label.addEventListener('click', (e) => e.stopPropagation());
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.checked = selectedIds.has(node.id);
        if (checkbox.checked) {
            turn.classList.add('gptext-turn-selected');
        }
        checkbox.addEventListener('change', () => {
            if (checkbox.checked) {
                selectedIds.add(node.id);
                turn.classList.add('gptext-turn-selected');
            }
            else {
                selectedIds.delete(node.id);
                turn.classList.remove('gptext-turn-selected');
            }
            syncToolbarState(nodes);
        });
        const text = document.createElement('span');
        text.textContent = node.role === 'user' ? 'Prompt' : 'Answer';
        label.append(checkbox, text);
        turn.prepend(label);
    }
    syncToolbarState(nodes);
}
function removeToolbar() {
    toolbarEl?.remove();
    toolbarEl = null;
}
function ensureToolbar() {
    if (toolbarEl)
        return;
    const bar = document.createElement('div');
    bar.className = 'gptext-toolbar';
    bar.innerHTML = `
    <span class="gptext-toolbar-count">0 selected</span>
    <button type="button" class="gptext-btn" data-action="all">Select All</button>
    <button type="button" class="gptext-btn" data-action="assistant">AI Answers Only</button>
    <button type="button" class="gptext-btn" data-action="clear">Clear</button>
    <select class="gptext-speed-select" data-role="speed" title="Auto-scroll speed (use Slow for very long chats)">
      <option value="slow">Slow</option>
      <option value="balanced" selected>Balanced</option>
      <option value="fast">Fast</option>
    </select>
    <button type="button" class="gptext-btn gptext-btn-accent" data-action="auto">Auto-Scroll Capture</button>
    <button type="button" class="gptext-btn gptext-btn-primary" data-action="export">Export Selected</button>
    <button type="button" class="gptext-btn" data-action="close">Exit</button>
    <div class="gptext-toolbar-status" hidden></div>
  `;
    const speedSelect = bar.querySelector('select[data-role="speed"]');
    if (speedSelect) {
        speedSelect.value = currentScrollSpeed;
        loadSavedScrollSpeed().then((s) => {
            speedSelect.value = s;
        });
        speedSelect.addEventListener('change', (ev) => {
            ev.stopPropagation();
            const val = speedSelect.value;
            if (val === 'slow' || val === 'balanced' || val === 'fast') {
                currentScrollSpeed = val;
                if (typeof chrome !== 'undefined' && chrome.runtime?.id && chrome.storage?.local) {
                    chrome.storage.local.set({ [SCROLL_SPEED_KEY]: val }).catch(() => { });
                }
            }
        });
    }
    bar.addEventListener('click', async (e) => {
        e.stopPropagation();
        const target = e.target.closest('button[data-action]');
        if (!target)
            return;
        e.preventDefault();
        const action = target.dataset.action;
        try {
            const nodes = chatGPTAdapter.getMessages(document);
            if (action === 'all') {
                selectedIds.clear();
                nodes.forEach((n) => selectedIds.add(n.id));
                renderSelectionMarkers();
            }
            else if (action === 'assistant') {
                selectedIds.clear();
                nodes.filter((n) => n.role === 'assistant').forEach((n) => selectedIds.add(n.id));
                renderSelectionMarkers();
            }
            else if (action === 'clear') {
                selectedIds.clear();
                renderSelectionMarkers();
            }
            else if (action === 'close') {
                setSelectionMode(false);
            }
            else if (action === 'auto') {
                await autoCaptureThread('all', currentScrollSpeed);
            }
            else if (action === 'export') {
                const picked = nodes.filter((n) => selectedIds.has(n.id)).map((n) => n.id);
                if (picked.length === 0) {
                    setToolbarStatus('Select at least one message first.');
                    return;
                }
                await captureAndOpenStudio('selected', picked);
            }
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            console.error('[Folio] Toolbar action failed:', err);
            setToolbarStatus(`Export error: ${msg}`);
        }
    });
    document.body.appendChild(bar);
    toolbarEl = bar;
}
function setSelectionMode(enabled) {
    selectionMode = enabled;
    if (fabEl) {
        fabEl.style.display = enabled ? 'none' : 'inline-flex';
    }
    if (enabled) {
        const nodes = chatGPTAdapter.getMessages(document);
        if (selectedIds.size === 0) {
            // Pre-select AI answers by default since users usually want study notes
            nodes.filter((n) => n.role === 'assistant').forEach((n) => selectedIds.add(n.id));
            if (selectedIds.size === 0) {
                nodes.forEach((n) => selectedIds.add(n.id));
            }
        }
        ensureToolbar();
        renderSelectionMarkers();
    }
    else {
        removeToolbar();
        clearTurnMarkers();
    }
}
function ensureFloatingButton() {
    if (fabEl || !document.body)
        return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gptext-fab';
    btn.title = 'Open Folio selection mode';
    btn.innerHTML = `<span class="gptext-fab-dot"></span><span>Folio • Export</span>`;
    btn.addEventListener('click', () => {
        setSelectionMode(true);
    });
    document.body.appendChild(btn);
    fabEl = btn;
}
async function fetchFrameHtmlFromBg(url) {
    try {
        const res = await chrome.runtime.sendMessage({
            type: 'FETCH_FRAME_HTML',
            url,
        });
        return res?.ok ? res.data ?? null : null;
    }
    catch {
        return null;
    }
}
function createCachedSnapshotter() {
    const cache = new WeakMap();
    return async (el) => {
        const hit = cache.get(el);
        if (hit)
            return hit;
        const snap = await captureRegionSnapshot(el);
        if (snap)
            cache.set(el, snap);
        return snap;
    };
}
async function captureRegionSnapshot(el) {
    const initialRect = el.getBoundingClientRect();
    if (initialRect.width < 10 || initialRect.height < 10)
        return null;
    const prevToolbarDisplay = toolbarEl?.style.display || '';
    const prevFabDisplay = fabEl?.style.display || '';
    const checkboxes = Array.from(document.querySelectorAll('.gptext-turn-checkbox-wrap'));
    try {
        el.scrollIntoView({ block: 'center', inline: 'nearest' });
        if (toolbarEl)
            toolbarEl.style.display = 'none';
        if (fabEl)
            fabEl.style.display = 'none';
        checkboxes.forEach((c) => (c.style.visibility = 'hidden'));
        await new Promise((r) => setTimeout(r, 140));
        const rect = el.getBoundingClientRect();
        if (rect.width < 10 || rect.height < 10)
            return null;
        const res = await chrome.runtime.sendMessage({
            type: 'CAPTURE_VISIBLE_TAB',
        });
        if (!res?.ok || !res.data)
            return null;
        const img = await new Promise((resolve, reject) => {
            const i = new Image();
            i.onload = () => resolve(i);
            i.onerror = reject;
            i.src = res.data;
        });
        const dpr = window.devicePixelRatio || 1;
        const sx = Math.max(0, Math.round(rect.left * dpr));
        const sy = Math.max(0, Math.round(rect.top * dpr));
        const sw = Math.min(img.width - sx, Math.round(rect.width * dpr));
        const sh = Math.min(img.height - sy, Math.round(rect.height * dpr));
        if (sw < 10 || sh < 10)
            return null;
        const canvas = document.createElement('canvas');
        canvas.width = sw;
        canvas.height = sh;
        const ctx = canvas.getContext('2d');
        if (!ctx)
            return null;
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
        return canvas.toDataURL('image/png');
    }
    catch {
        return null;
    }
    finally {
        if (toolbarEl)
            toolbarEl.style.display = prevToolbarDisplay;
        if (fabEl)
            fabEl.style.display = prevFabDisplay;
        checkboxes.forEach((c) => (c.style.visibility = ''));
    }
}
function findScrollableContainer() {
    const main = document.querySelector('main') || document.body;
    const candidates = [main, ...Array.from(main.querySelectorAll('div, section'))];
    let best = null;
    let bestScore = 0;
    for (const el of candidates) {
        const cs = window.getComputedStyle(el);
        const scrollable = cs.overflowY === 'auto' || cs.overflowY === 'scroll' || cs.overflowY === 'overlay';
        const diff = el.scrollHeight - el.clientHeight;
        if (scrollable && diff > 40 && el.clientHeight > 180) {
            const score = diff + el.clientHeight;
            if (score > bestScore) {
                bestScore = score;
                best = el;
            }
        }
    }
    return best || document.scrollingElement || document.documentElement;
}
function stableNodeKey(node) {
    if (!node.id.startsWith('turn-')) {
        return node.id;
    }
    const normalized = (node.contentElement.textContent || '').replace(/\s+/g, ' ').trim();
    const start = normalized.slice(0, 64);
    const end = normalized.length > 64 ? normalized.slice(-40) : '';
    const visuals = node.contentElement.querySelectorAll('svg, canvas, iframe, table, img').length;
    return `${node.role}:${normalized.length}:${visuals}:${start}|${end}`;
}
function isSkeletonNode(node) {
    const el = node.contentElement;
    if (el.querySelector('[aria-busy="true"], [class*="skeleton"]')) {
        const textLen = (el.textContent || '').replace(/\s+/g, ' ').trim().length;
        if (textLen < 40 && !el.querySelector('svg, canvas, iframe, table, img')) {
            return true;
        }
    }
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (/^(loading|thinking|searching|generating)[\s.…]*$/i.test(text) &&
        !el.querySelector('svg, canvas, iframe, table, img')) {
        return true;
    }
    return false;
}
function hasActiveLoaders(scroller) {
    const selectors = [
        '[aria-busy="true"]',
        '[role="progressbar"]',
        '[data-testid*="loading" i]',
        '[data-testid*="spinner" i]',
        '[class*="animate-spin"]',
        '[class*="animate-pulse"]',
        '[class*="skeleton"]',
    ].join(', ');
    const matches = scroller.querySelectorAll(selectors);
    for (const el of Array.from(matches)) {
        if (el.closest('.gptext-progress-pill, .gptext-toolbar, .gptext-fab'))
            continue;
        const rect = el.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
            return true;
        }
    }
    return false;
}
/**
 * Waits until ChatGPT stops mutating DOM / growing scrollHeight and active loaders clear,
 * bounded by preset.maxWaitMs so we never stall forever on a spinning animation.
 */
async function waitForContentToSettle(scroller, preset, isStopped, onWaiting) {
    const start = Date.now();
    let lastActivityAt = start;
    let lastHeight = scroller.scrollHeight;
    let sawActivity = false;
    const observer = new MutationObserver(() => {
        lastActivityAt = Date.now();
        sawActivity = true;
    });
    observer.observe(scroller, {
        childList: true,
        subtree: true,
        characterData: true,
    });
    try {
        while (!isStopped()) {
            const now = Date.now();
            const elapsed = now - start;
            const curHeight = scroller.scrollHeight;
            if (curHeight !== lastHeight) {
                lastHeight = curHeight;
                lastActivityAt = now;
                sawActivity = true;
            }
            const loading = hasActiveLoaders(scroller);
            if (loading) {
                lastActivityAt = now;
                sawActivity = true;
                onWaiting?.();
            }
            if (elapsed >= preset.minWaitMs && !loading && now - lastActivityAt >= preset.quietMs) {
                break;
            }
            if (elapsed >= preset.maxWaitMs) {
                break;
            }
            await new Promise((r) => setTimeout(r, 90));
        }
    }
    finally {
        observer.disconnect();
    }
    return sawActivity;
}
/**
 * Inserts a newly discovered message key into orderedKeys preserving actual DOM order
 * relative to any already-captured keys currently present in the DOM.
 */
function insertKeyInOrder(orderedKeys, key, allCurrentKeys) {
    if (orderedKeys.includes(key))
        return;
    const domIdx = allCurrentKeys.indexOf(key);
    if (domIdx === -1) {
        orderedKeys.push(key);
        return;
    }
    // Find the first already-captured key that appears AFTER this node in the live DOM
    for (let j = domIdx + 1; j < allCurrentKeys.length; j++) {
        const nextExistingIdx = orderedKeys.indexOf(allCurrentKeys[j]);
        if (nextExistingIdx !== -1) {
            orderedKeys.splice(nextExistingIdx, 0, key);
            return;
        }
    }
    // Otherwise place it right after the last already-captured key that appears BEFORE it
    for (let j = domIdx - 1; j >= 0; j--) {
        const prevExistingIdx = orderedKeys.indexOf(allCurrentKeys[j]);
        if (prevExistingIdx !== -1) {
            orderedKeys.splice(prevExistingIdx + 1, 0, key);
            return;
        }
    }
    orderedKeys.push(key);
}
async function waitForVisibleMedia(nodes, timeoutMs = 1100) {
    const pendingImgs = nodes.flatMap((n) => Array.from(n.contentElement.querySelectorAll('img')).filter((img) => !img.complete));
    if (pendingImgs.length === 0)
        return;
    await Promise.race([
        Promise.all(pendingImgs.map((img) => new Promise((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true });
            img.addEventListener('error', () => resolve(), { once: true });
        }))),
        new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
}
function messageRichness(msg) {
    return (msg.html.length +
        msg.stats.svgs * 500 +
        msg.stats.canvases * 500 +
        msg.stats.tables * 300 +
        msg.stats.images * 300 +
        msg.artifacts.length * 600);
}
function liveNodeSignature(node) {
    const el = node.contentElement;
    const textLen = (el.textContent || '').trim().length;
    const visuals = el.querySelectorAll('svg, canvas, iframe, table, img').length;
    return `${textLen}:${visuals}`;
}
async function autoCaptureThread(mode, speed) {
    assertExtensionContext();
    if (isExporting) {
        throw new Error('Capture already in progress');
    }
    const resolvedSpeed = speed === 'slow' || speed === 'balanced' || speed === 'fast'
        ? speed
        : await loadSavedScrollSpeed();
    const preset = SCROLL_PRESETS[resolvedSpeed];
    isExporting = true;
    let cancelled = false;
    let finishEarly = false;
    const isStopped = () => cancelled || finishEarly;
    const progressPill = document.createElement('div');
    progressPill.className = 'gptext-progress-pill';
    progressPill.innerHTML = `
    <span class="gptext-progress-dot"></span>
    <span class="gptext-progress-text">Folio (${preset.label}): Preparing auto-capture…</span>
    <button type="button" class="gptext-btn" data-p-action="finish">Export Now</button>
    <button type="button" class="gptext-btn" data-p-action="cancel">Cancel</button>
  `;
    progressPill.addEventListener('click', (e) => {
        e.stopPropagation();
        const btn = e.target.closest('button[data-p-action]');
        if (!btn)
            return;
        if (btn.dataset.pAction === 'cancel')
            cancelled = true;
        if (btn.dataset.pAction === 'finish')
            finishEarly = true;
    });
    document.body.appendChild(progressPill);
    const setProgress = (msg) => {
        const t = progressPill.querySelector('.gptext-progress-text');
        if (t)
            t.textContent = msg;
    };
    const prevFabDisplay = fabEl?.style.display || '';
    if (fabEl)
        fabEl.style.display = 'none';
    if (toolbarEl)
        toolbarEl.style.display = 'none';
    try {
        // Wait briefly if the page just reloaded and ChatGPT is still mounting messages
        for (let waitIdx = 0; waitIdx < 30; waitIdx++) {
            if (cancelled)
                throw new Error('Auto-capture cancelled');
            if (chatGPTAdapter.getMessages(document).length > 0)
                break;
            setProgress(`Folio (${preset.label}): Waiting for ChatGPT thread…`);
            await new Promise((r) => setTimeout(r, 250));
        }
        const hostTheme = chatGPTAdapter.detectTheme(document);
        const scroller = findScrollableContainer();
        const originalScrollTop = scroller.scrollTop;
        const snapshotter = createCachedSnapshotter();
        const capturedMap = new Map();
        const signatureMap = new Map();
        const orderedKeys = [];
        const captureNodeList = async (nodes, orderedDomKeys, waitVisuals) => {
            const targetNodes = mode === 'assistant' ? nodes.filter((n) => n.role === 'assistant') : nodes;
            const nodesToCapture = targetNodes.filter((n) => {
                if (isSkeletonNode(n))
                    return false;
                const key = stableNodeKey(n);
                return signatureMap.get(key) !== liveNodeSignature(n);
            });
            if (nodesToCapture.length === 0)
                return;
            if (waitVisuals) {
                const visibleVisualNodes = nodesToCapture.filter((n) => {
                    const rect = n.turnElement.getBoundingClientRect();
                    const inView = rect.bottom > -80 && rect.top < window.innerHeight + 80;
                    return (inView &&
                        Boolean(n.contentElement.querySelector('svg, canvas, iframe, table, img')));
                });
                if (visibleVisualNodes.length > 0) {
                    setProgress(`Folio (${preset.label}): Waiting for diagrams & visuals… (${capturedMap.size} blocks)`);
                    await waitForVisibleMedia(visibleVisualNodes, preset.mediaTimeoutMs);
                    await new Promise((r) => setTimeout(r, preset.visualDwellMs));
                }
            }
            for (const node of nodesToCapture) {
                if (isStopped())
                    break;
                const key = stableNodeKey(node);
                const normalized = await normalizeMessageNode(node, hostTheme, snapshotter, fetchFrameHtmlFromBg);
                const existing = capturedMap.get(key);
                signatureMap.set(key, liveNodeSignature(node));
                if (!existing) {
                    insertKeyInOrder(orderedKeys, key, orderedDomKeys);
                    capturedMap.set(key, normalized);
                }
                else if (messageRichness(normalized) >= messageRichness(existing)) {
                    capturedMap.set(key, { ...normalized, index: existing.index });
                }
            }
        };
        // 1. Scroll to very top and wait if ChatGPT prepends older messages lazily
        let prevTopHeight = scroller.scrollHeight;
        for (let topTry = 0; topTry < preset.maxTopRetries && !isStopped(); topTry++) {
            setProgress(`Folio (${preset.label}): Loading top of chat…`);
            scroller.scrollTo({ top: 0, behavior: 'auto' });
            await new Promise((r) => setTimeout(r, preset.topSettleMs));
            await waitForContentToSettle(scroller, preset, isStopped, () => {
                setProgress(`Folio (${preset.label}): Waiting for older messages to load…`);
            });
            const nextHeight = scroller.scrollHeight;
            if (nextHeight <= prevTopHeight + 40)
                break;
            prevTopHeight = nextHeight;
        }
        const maxScroll = () => Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        const stepSize = Math.max(240, Math.round((scroller.clientHeight || window.innerHeight) * preset.stepRatio));
        let currentTop = 0;
        let safetySteps = 0;
        let bottomChecks = 0;
        // 2. Step down carefully, pausing whenever ChatGPT loads new content or height grows
        while (!isStopped() && safetySteps < preset.maxSteps) {
            safetySteps++;
            const heightBeforeStep = scroller.scrollHeight;
            scroller.scrollTo({ top: currentTop, behavior: 'auto' });
            await waitForContentToSettle(scroller, preset, isStopped, () => {
                setProgress(`Folio (${preset.label}): Waiting for chat part to load… (${capturedMap.size} blocks)`);
            });
            const allMounted = chatGPTAdapter.getMessages(document);
            const allMountedKeys = allMounted.map((n) => stableNodeKey(n));
            const pct = maxScroll() > 0 ? Math.round((currentTop / maxScroll()) * 100) : 100;
            setProgress(`Folio (${preset.label}): Capturing… ${Math.min(100, pct)}% (${capturedMap.size} blocks)`);
            // Capture ALL mounted nodes (not just viewport-clipped ones) so no turn gets jumped past,
            // while dwelling extra on visible diagrams/tables/visualizations.
            await captureNodeList(allMounted, allMountedKeys, true);
            const heightAfterStep = scroller.scrollHeight;
            const endTop = maxScroll();
            // If ChatGPT dynamically grew the scrollHeight while loading this section,
            // stay near the same area (or step conservatively) so newly loaded parts aren't skipped!
            if (heightAfterStep > heightBeforeStep + 120) {
                bottomChecks = 0;
                if (currentTop === 0) {
                    // Content was likely prepended at top; re-check top once before advancing
                    currentTop = Math.min(endTop, Math.round(stepSize * 0.5));
                    continue;
                }
            }
            if (currentTop >= endTop - 4) {
                bottomChecks++;
                if (bottomChecks > preset.bottomRetries)
                    break;
                setProgress(`Folio (${preset.label}): Verifying end of chat… (${capturedMap.size} blocks)`);
                await new Promise((r) => setTimeout(r, preset.bottomSettleMs));
                await waitForContentToSettle(scroller, preset, isStopped, () => {
                    setProgress(`Folio (${preset.label}): Waiting for remaining parts…`);
                });
                const newEndTop = maxScroll();
                if (newEndTop > endTop + 40) {
                    bottomChecks = 0;
                    currentTop = Math.min(newEndTop, currentTop + stepSize);
                    continue;
                }
            }
            else {
                bottomChecks = 0;
                currentTop = Math.min(endTop, currentTop + stepSize);
            }
        }
        if (cancelled) {
            throw new Error('Auto-capture cancelled.');
        }
        // 3. Final sweep to catch anything that finished hydrating late
        setProgress(`Folio (${preset.label}): Finalizing sweep… (${capturedMap.size} blocks)`);
        const finalMounted = chatGPTAdapter.getMessages(document);
        await captureNodeList(finalMounted, finalMounted.map((n) => stableNodeKey(n)), false);
        // Restore user's scroll position
        scroller.scrollTo({ top: originalScrollTop, behavior: 'auto' });
        const capturedMessages = orderedKeys
            .map((k, i) => {
            const msg = capturedMap.get(k);
            return msg ? { ...msg, index: i } : null;
        })
            .filter((m) => Boolean(m));
        if (capturedMessages.length === 0) {
            throw new Error('No messages found during auto-capture.');
        }
        setProgress('Folio: Packaging dynamic visuals & opening Studio…');
        const pageArtifacts = [];
        const sidePanels = chatGPTAdapter.getSidePanels(document);
        for (const panel of sidePanels) {
            const normalizedPanel = await normalizeElement(panel.element, hostTheme, panel.id, snapshotter, fetchFrameHtmlFromBg);
            pageArtifacts.push({
                id: panel.id,
                title: panel.title,
                kind: 'code-canvas',
                srcdoc: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;padding:24px;line-height:1.6;max-width:900px;margin:auto;}pre{overflow:auto;padding:12px;background:#0f172a;color:#e2e8f0;border-radius:8px;}table{border-collapse:collapse;width:100%;}th,td{border:1px solid #cbd5e1;padding:6px 10px;}</style></head><body>${normalizedPanel.html}</body></html>`,
                sourceCode: normalizedPanel.html,
            });
            pageArtifacts.push(...normalizedPanel.artifacts);
        }
        try {
            const frameRes = await chrome.runtime.sendMessage({
                type: 'COLLECT_SANDBOX_FRAMES',
            });
            if (frameRes?.ok && Array.isArray(frameRes.data)) {
                pageArtifacts.push(...frameRes.data);
            }
        }
        catch {
            // Non-fatal
        }
        const captureId = `capture_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const payload = {
            captureId,
            platform: 'chatgpt',
            title: chatGPTAdapter.getTitle(document),
            sourceUrl: window.location.href,
            capturedAt: new Date().toISOString(),
            hostTheme,
            messages: capturedMessages,
            pageArtifacts,
        };
        await saveAndOpenStudio(payload);
        if (selectionMode) {
            setSelectionMode(false);
        }
        return { captureId, messageCount: capturedMessages.length };
    }
    finally {
        progressPill.remove();
        isExporting = false;
        if (fabEl)
            fabEl.style.display = selectionMode ? 'none' : prevFabDisplay || 'inline-flex';
        if (toolbarEl)
            toolbarEl.style.display = '';
        syncToolbarState(chatGPTAdapter.getMessages(document));
    }
}
async function captureAndOpenStudio(mode, messageIds) {
    assertExtensionContext();
    if (isExporting) {
        throw new Error('Capture already in progress');
    }
    isExporting = true;
    const nodes = chatGPTAdapter.getMessages(document);
    syncToolbarState(nodes);
    try {
        const hostTheme = chatGPTAdapter.detectTheme(document);
        let targetNodes;
        if (mode === 'assistant') {
            targetNodes = nodes.filter((n) => n.role === 'assistant');
        }
        else if (mode === 'selected' && messageIds && messageIds.length > 0) {
            const idSet = new Set(messageIds);
            targetNodes = nodes.filter((n) => idSet.has(n.id));
        }
        else {
            targetNodes = nodes;
        }
        if (targetNodes.length === 0) {
            throw new Error('No messages found to export on this page.');
        }
        const snapshotter = createCachedSnapshotter();
        const capturedMessages = [];
        for (const node of targetNodes) {
            capturedMessages.push(await normalizeMessageNode(node, hostTheme, snapshotter, fetchFrameHtmlFromBg));
        }
        // Collect open Canvas / Artifact side panels
        const pageArtifacts = [];
        const sidePanels = chatGPTAdapter.getSidePanels(document);
        for (const panel of sidePanels) {
            const normalizedPanel = await normalizeElement(panel.element, hostTheme, panel.id, snapshotter, fetchFrameHtmlFromBg);
            pageArtifacts.push({
                id: panel.id,
                title: panel.title,
                kind: 'code-canvas',
                srcdoc: `<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{font-family:system-ui,sans-serif;padding:24px;line-height:1.6;max-width:900px;margin:auto;}pre{overflow:auto;padding:12px;background:#0f172a;color:#e2e8f0;border-radius:8px;}table{border-collapse:collapse;width:100%;}th,td{border:1px solid #cbd5e1;padding:6px 10px;}</style></head><body>${normalizedPanel.html}</body></html>`,
                sourceCode: normalizedPanel.html,
            });
            pageArtifacts.push(...normalizedPanel.artifacts);
        }
        // Ask background worker to inspect sandboxed iframes (e.g., oaiusercontent charts)
        try {
            const frameRes = await chrome.runtime.sendMessage({
                type: 'COLLECT_SANDBOX_FRAMES',
            });
            if (frameRes?.ok && Array.isArray(frameRes.data)) {
                pageArtifacts.push(...frameRes.data);
            }
        }
        catch {
            // Non-fatal if sandbox frames are unavailable
        }
        const captureId = `capture_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const payload = {
            captureId,
            platform: 'chatgpt',
            title: chatGPTAdapter.getTitle(document),
            sourceUrl: window.location.href,
            capturedAt: new Date().toISOString(),
            hostTheme,
            messages: capturedMessages,
            pageArtifacts,
        };
        await saveAndOpenStudio(payload);
        if (selectionMode) {
            setSelectionMode(false);
        }
        return { captureId, messageCount: capturedMessages.length };
    }
    finally {
        isExporting = false;
        syncToolbarState(chatGPTAdapter.getMessages(document));
    }
}
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === 'PING') {
        sendResponse({ ok: true, data: { platform: 'chatgpt' } });
        return false;
    }
    if (message.type === 'GET_THREAD_SUMMARY') {
        try {
            sendResponse({ ok: true, data: getThreadSummary() });
        }
        catch (err) {
            sendResponse({ ok: false, error: String(err) });
        }
        return false;
    }
    if (message.type === 'TOGGLE_SELECTION_MODE') {
        const next = typeof message.enabled === 'boolean' ? message.enabled : !selectionMode;
        setSelectionMode(next);
        sendResponse({ ok: true, data: { selectionMode } });
        return false;
    }
    if (message.type === 'CAPTURE_MESSAGES') {
        captureAndOpenStudio(message.mode, message.messageIds)
            .then((res) => sendResponse({ ok: true, data: res }))
            .catch((err) => sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }));
        return true;
    }
    if (message.type === 'AUTO_CAPTURE_THREAD') {
        autoCaptureThread(message.mode, message.speed)
            .then((res) => sendResponse({ ok: true, data: res }))
            .catch((err) => sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }));
        return true;
    }
    return false;
});
function init() {
    const g = window;
    if (g.__gptextInitialized)
        return;
    g.__gptextInitialized = true;
    if (!chatGPTAdapter.matches(window.location.href))
        return;
    ensureFloatingButton();
    // Reset selection when navigating between chats in ChatGPT's SPA
    const observer = new MutationObserver(() => {
        if (window.location.href !== currentUrl) {
            currentUrl = window.location.href;
            selectedIds.clear();
            if (selectionMode) {
                setSelectionMode(false);
            }
        }
        if (!fabEl && document.body) {
            ensureFloatingButton();
        }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
}
init();
