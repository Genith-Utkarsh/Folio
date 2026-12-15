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
    <button type="button" class="gptext-btn gptext-btn-accent" data-action="auto">Auto-Scroll Capture</button>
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
            else if (action === 'auto') {
                await autoCaptureThread('all');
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
    const snippet = (node.contentElement.textContent || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
    return `${node.role}:${snippet}`;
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
async function autoCaptureThread(mode) {
    if (isExporting) {
        throw new Error('Capture already in progress');
    }
    isExporting = true;
    let cancelled = false;
    let finishEarly = false;
    const progressPill = document.createElement('div');
    progressPill.className = 'gptext-progress-pill';
    progressPill.innerHTML = `
    <span class="gptext-progress-dot"></span>
    <span class="gptext-progress-text">Folio: Preparing auto-capture…</span>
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
        for (let waitIdx = 0; waitIdx < 24; waitIdx++) {
            if (cancelled)
                throw new Error('Auto-capture cancelled');
            if (chatGPTAdapter.getMessages(document).length > 0)
                break;
            setProgress('Folio: Waiting for ChatGPT thread…');
            await new Promise((r) => setTimeout(r, 220));
        }
        const hostTheme = chatGPTAdapter.detectTheme(document);
        const scroller = findScrollableContainer();
        const originalScrollTop = scroller.scrollTop;
        const snapshotter = createCachedSnapshotter();
        const capturedMap = new Map();
        const signatureMap = new Map();
        const orderedKeys = [];
        // Scroll to very top first
        scroller.scrollTo({ top: 0, behavior: 'auto' });
        await new Promise((r) => setTimeout(r, 220));
        const maxScroll = () => Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        const stepSize = Math.max(360, Math.round((scroller.clientHeight || window.innerHeight) * 0.88));
        let currentTop = 0;
        let safetySteps = 0;
        while (!cancelled && !finishEarly && safetySteps < 200) {
            safetySteps++;
            scroller.scrollTo({ top: currentTop, behavior: 'auto' });
            await new Promise((r) => setTimeout(r, 110));
            const allVisible = chatGPTAdapter.getMessages(document).filter((node) => {
                const rect = node.turnElement.getBoundingClientRect();
                return rect.bottom > -80 && rect.top < window.innerHeight + 80;
            });
            const targetNodes = mode === 'assistant' ? allVisible.filter((n) => n.role === 'assistant') : allVisible;
            const nodesToCapture = targetNodes.filter((n) => {
                const key = stableNodeKey(n);
                return signatureMap.get(key) !== liveNodeSignature(n);
            });
            if (nodesToCapture.length > 0) {
                const hasRichVisuals = nodesToCapture.some((n) => Boolean(n.contentElement.querySelector('svg, canvas, iframe, table, img')));
                if (hasRichVisuals) {
                    setProgress(`Folio: Capturing diagrams & visuals… (${capturedMap.size} blocks)`);
                    await waitForVisibleMedia(nodesToCapture, 750);
                    await new Promise((r) => setTimeout(r, 340));
                }
                else {
                    const pct = maxScroll() > 0 ? Math.round((currentTop / maxScroll()) * 100) : 100;
                    setProgress(`Folio: Capturing… ${Math.min(100, pct)}% (${capturedMap.size} blocks)`);
                }
                for (const node of nodesToCapture) {
                    if (cancelled || finishEarly)
                        break;
                    const key = stableNodeKey(node);
                    const normalized = await normalizeMessageNode(node, hostTheme, snapshotter, fetchFrameHtmlFromBg);
                    const existing = capturedMap.get(key);
                    signatureMap.set(key, liveNodeSignature(node));
                    if (!existing) {
                        orderedKeys.push(key);
                        capturedMap.set(key, normalized);
                    }
                    else if (messageRichness(normalized) >= messageRichness(existing)) {
                        capturedMap.set(key, { ...normalized, index: existing.index });
                    }
                }
            }
            else {
                const pct = maxScroll() > 0 ? Math.round((currentTop / maxScroll()) * 100) : 100;
                setProgress(`Folio: Scanning… ${Math.min(100, pct)}% (${capturedMap.size} blocks)`);
            }
            const endTop = maxScroll();
            if (currentTop >= endTop)
                break;
            currentTop = Math.min(endTop, currentTop + stepSize);
        }
        if (cancelled) {
            throw new Error('Auto-capture cancelled.');
        }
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
        await chrome.storage.local.set({ [captureId]: payload });
        const openRes = await chrome.runtime.sendMessage({
            type: 'OPEN_STUDIO',
            captureId,
        });
        if (!openRes?.ok) {
            throw new Error(openRes?.error || 'Could not open Folio Studio tab.');
        }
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
    if (message.type === 'AUTO_CAPTURE_THREAD') {
        autoCaptureThread(message.mode)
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
