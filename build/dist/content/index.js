import { chatGPTAdapter } from '../adapters/chatgpt.js';
import { normalizeElement, normalizeMessageNode } from '../core/normalizer.js';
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
                console.info('[ChatNote Studio] DOM Diagnostics:\n', dump);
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
    <button type="button" class="gptext-btn gptext-btn-primary" data-action="export">Export Selected</button>
    <button type="button" class="gptext-btn" data-action="close">Exit</button>
    <div class="gptext-toolbar-status" hidden></div>
  `;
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
            console.error('[ChatNote Studio] Toolbar action failed:', err);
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
    btn.title = 'Open ChatNote Studio selection mode';
    btn.innerHTML = `<span class="gptext-fab-dot"></span><span>Export Notes</span>`;
    btn.addEventListener('click', () => {
        setSelectionMode(true);
    });
    document.body.appendChild(btn);
    fabEl = btn;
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
async function captureAndOpenStudio(mode, messageIds) {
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
        const capturedMessages = [];
        for (const node of targetNodes) {
            capturedMessages.push(await normalizeMessageNode(node, hostTheme, captureRegionSnapshot));
        }
        // Collect open Canvas / Artifact side panels
        const pageArtifacts = [];
        const sidePanels = chatGPTAdapter.getSidePanels(document);
        for (const panel of sidePanels) {
            const normalizedPanel = await normalizeElement(panel.element, hostTheme, panel.id, captureRegionSnapshot);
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
        await chrome.storage.local.set({ [captureId]: payload });
        const openRes = await chrome.runtime.sendMessage({
            type: 'OPEN_STUDIO',
            captureId,
        });
        if (!openRes?.ok) {
            throw new Error(openRes?.error || 'Could not open Export Studio tab.');
        }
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
