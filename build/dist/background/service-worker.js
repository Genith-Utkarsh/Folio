const STORAGE_INDEX_KEY = 'gptext_capture_index';
const MAX_STORED_CAPTURES = 5;
async function pruneOldCaptures(keepId) {
    const data = await chrome.storage.local.get(STORAGE_INDEX_KEY);
    const index = Array.isArray(data[STORAGE_INDEX_KEY]) ? data[STORAGE_INDEX_KEY] : [];
    const next = [keepId, ...index.filter((id) => id !== keepId)];
    const toRemove = next.slice(MAX_STORED_CAPTURES);
    const kept = next.slice(0, MAX_STORED_CAPTURES);
    await chrome.storage.local.set({ [STORAGE_INDEX_KEY]: kept });
    if (toRemove.length > 0) {
        await chrome.storage.local.remove(toRemove);
    }
}
/**
 * Executed inside every frame of the active ChatGPT tab to snapshot sandboxed
 * interactive HTML/Canvas/SVG visualizations (e.g., oaiusercontent iframes).
 */
function scrapeFrameVisualization() {
    if (window === window.top) {
        return null;
    }
    if (!document.body) {
        return null;
    }
    const textLen = (document.body.innerText || '').trim().length;
    const hasVisuals = Boolean(document.querySelector('svg, canvas, script, style, table'));
    if (textLen === 0 && !hasVisuals) {
        return null;
    }
    let previewDataUrl;
    const firstCanvas = document.querySelector('canvas');
    if (firstCanvas && firstCanvas.width > 0 && firstCanvas.height > 0) {
        try {
            previewDataUrl = firstCanvas.toDataURL('image/png');
        }
        catch {
            // Tainted canvas; ignore preview snapshot
        }
    }
    // Inline accessible stylesheet rules so sandboxed HTML visualizations stay styled offline
    let collectedCss = '';
    try {
        for (const sheet of Array.from(document.styleSheets)) {
            try {
                for (const rule of Array.from(sheet.cssRules || [])) {
                    collectedCss += `${rule.cssText}\n`;
                }
            }
            catch {
                // Cross-origin stylesheet; skip
            }
        }
    }
    catch {
        // Ignore stylesheet inspection failures
    }
    // Clone and prepare standalone HTML snapshot
    const cloneDoc = document.documentElement.cloneNode(true);
    const head = cloneDoc.querySelector('head') || cloneDoc;
    if (!cloneDoc.querySelector('base') && /^https?:/i.test(window.location.href)) {
        const baseEl = document.createElement('base');
        baseEl.href = window.location.href;
        head.prepend(baseEl);
    }
    if (collectedCss) {
        const styleEl = document.createElement('style');
        styleEl.textContent = collectedCss;
        head.appendChild(styleEl);
    }
    // Decide whether scripts are safe/portable to keep (inline/CDN visualizations)
    // vs internal ChatGPT /assets/ app bundles that wipe #root waiting for host postMessage.
    const externalScripts = Array.from(cloneDoc.querySelectorAll('script[src]'));
    const hasInternalAppBundle = externalScripts.some((s) => {
        const src = s.getAttribute('src') || '';
        return !/(cdn\.jsdelivr\.net|unpkg\.com|cdnjs\.cloudflare\.com|esm\.sh)/i.test(src);
    });
    if (hasInternalAppBundle) {
        cloneDoc.querySelectorAll('script').forEach((s) => s.remove());
    }
    // Only replace <canvas> with static <img> if scripts were stripped; when live JS is kept,
    // leave <canvas> intact so interactive charts/animations keep running!
    const liveCanvases = Array.from(document.querySelectorAll('canvas'));
    const clonedCanvases = Array.from(cloneDoc.querySelectorAll('canvas'));
    liveCanvases.forEach((canvas, idx) => {
        const cloned = clonedCanvases[idx];
        if (!cloned || canvas.width === 0 || canvas.height === 0)
            return;
        try {
            const dataUrl = canvas.toDataURL('image/png');
            cloned.setAttribute('data-gptext-snapshot', dataUrl);
            if (hasInternalAppBundle) {
                const fallbackImg = document.createElement('img');
                fallbackImg.src = dataUrl;
                fallbackImg.alt = 'Canvas visualization snapshot';
                fallbackImg.style.maxWidth = '100%';
                fallbackImg.style.height = 'auto';
                cloned.replaceWith(fallbackImg);
            }
        }
        catch {
            // ignore tainted canvas
        }
    });
    // Inline computed SVG styles inside the iframe so diagrams stay styled offline
    const liveSvgs = Array.from(document.querySelectorAll('svg'));
    const clonedSvgs = Array.from(cloneDoc.querySelectorAll('svg'));
    liveSvgs.forEach((liveSvg, idx) => {
        const clonedSvg = clonedSvgs[idx];
        if (!clonedSvg)
            return;
        const rect = liveSvg.getBoundingClientRect();
        if (!clonedSvg.getAttribute('viewBox') && rect.width > 0 && rect.height > 0) {
            clonedSvg.setAttribute('viewBox', `0 0 ${Math.round(rect.width)} ${Math.round(rect.height)}`);
        }
        clonedSvg.style.maxWidth = '100%';
        clonedSvg.style.height = 'auto';
    });
    return {
        isTop: false,
        url: window.location.href,
        title: document.title || 'Interactive Visualization',
        html: `<!DOCTYPE html>\n${cloneDoc.outerHTML}`,
        previewDataUrl,
    };
}
async function collectSandboxFrames(tabId) {
    try {
        const results = await chrome.scripting.executeScript({
            target: { tabId, allFrames: true },
            func: scrapeFrameVisualization,
        });
        const artifacts = [];
        for (const entry of results) {
            const res = entry.result;
            if (!res || res.isTop)
                continue;
            artifacts.push({
                id: `frame-${entry.frameId}`,
                title: res.title || `Embedded Visualization #${artifacts.length + 1}`,
                kind: 'html-iframe',
                srcdoc: res.html,
                previewDataUrl: res.previewDataUrl,
                sourceUrl: res.url,
            });
        }
        return artifacts;
    }
    catch (err) {
        console.warn('[Folio] Unable to inspect sandbox frames:', err);
        return [];
    }
}
async function fetchFrameHtml(url) {
    if (!/^https?:\/\//i.test(url))
        return null;
    try {
        const res = await fetch(url, { credentials: 'include' });
        if (!res.ok)
            return null;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('text/html') && !ct.includes('xhtml'))
            return null;
        let html = await res.text();
        if (!/<base\b/i.test(html)) {
            html = html.replace(/<head([^>]*)>/i, `<head$1><base href="${url.replace(/"/g, '&quot;')}">`);
        }
        return html;
    }
    catch {
        return null;
    }
}
async function reloadAndAutoCapture(tabId, mode, speed = 'balanced') {
    await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
            chrome.tabs.onUpdated.removeListener(listener);
            reject(new Error('Timed out waiting for ChatGPT to reload.'));
        }, 25000);
        const listener = (updatedTabId, changeInfo) => {
            if (updatedTabId !== tabId || changeInfo.status !== 'complete')
                return;
            clearTimeout(timeout);
            chrome.tabs.onUpdated.removeListener(listener);
            resolve();
        };
        chrome.tabs.onUpdated.addListener(listener);
        chrome.tabs.reload(tabId).catch((err) => {
            clearTimeout(timeout);
            chrome.tabs.onUpdated.removeListener(listener);
            reject(err);
        });
    });
    // Give ChatGPT's SPA a brief moment to hydrate, ensure content script is injected, then start auto-scroll capture
    await new Promise((r) => setTimeout(r, 600));
    try {
        await chrome.scripting.insertCSS({ target: { tabId }, files: ['content/overlay.css'] });
        await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    }
    catch {
        // Already injected by manifest content_scripts
    }
    for (let attempt = 0; attempt < 15; attempt++) {
        try {
            const res = await chrome.tabs.sendMessage(tabId, {
                type: 'AUTO_CAPTURE_THREAD',
                mode,
                speed,
            });
            if (res?.ok)
                return;
        }
        catch {
            // Wait for content script readiness
        }
        await new Promise((r) => setTimeout(r, 200));
    }
    throw new Error('Could not start auto-capture after reload.');
}
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'COLLECT_SANDBOX_FRAMES') {
        const tabId = message.tabId ?? sender.tab?.id;
        if (typeof tabId !== 'number') {
            sendResponse({ ok: true, data: [] });
            return false;
        }
        collectSandboxFrames(tabId)
            .then((artifacts) => sendResponse({ ok: true, data: artifacts }))
            .catch((err) => sendResponse({ ok: false, error: String(err) }));
        return true;
    }
    if (message.type === 'FETCH_FRAME_HTML') {
        fetchFrameHtml(message.url)
            .then((html) => sendResponse({ ok: true, data: html }))
            .catch((err) => sendResponse({ ok: false, error: String(err) }));
        return true;
    }
    if (message.type === 'CAPTURE_VISIBLE_TAB') {
        chrome.tabs
            .captureVisibleTab(sender.tab?.windowId, { format: 'png' })
            .then((dataUrl) => sendResponse({ ok: true, data: dataUrl }))
            .catch((err) => sendResponse({ ok: false, error: String(err) }));
        return true;
    }
    if (message.type === 'RELOAD_AND_AUTO_CAPTURE') {
        reloadAndAutoCapture(message.tabId, message.mode, message.speed || 'balanced')
            .then(() => sendResponse({ ok: true }))
            .catch((err) => sendResponse({ ok: false, error: String(err) }));
        return true;
    }
    if (message.type === 'SAVE_AND_OPEN_STUDIO') {
        const { captureId } = message.payload;
        chrome.storage.local
            .set({ [captureId]: message.payload })
            .then(() => pruneOldCaptures(captureId))
            .then(() => {
            const url = chrome.runtime.getURL(`studio/export.html?captureId=${encodeURIComponent(captureId)}`);
            return chrome.tabs.create({ url, active: true });
        })
            .then(() => sendResponse({ ok: true }))
            .catch((err) => sendResponse({ ok: false, error: String(err) }));
        return true;
    }
    if (message.type === 'OPEN_STUDIO') {
        pruneOldCaptures(message.captureId)
            .then(() => {
            const url = chrome.runtime.getURL(`studio/export.html?captureId=${encodeURIComponent(message.captureId)}`);
            return chrome.tabs.create({ url, active: true });
        })
            .then(() => sendResponse({ ok: true }))
            .catch((err) => sendResponse({ ok: false, error: String(err) }));
        return true;
    }
    return false;
});
export {};
