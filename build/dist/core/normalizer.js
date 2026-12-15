const SVG_PAINT_TAGS = 'svg, g, path, rect, circle, ellipse, line, polyline, polygon, text, tspan, foreignObject';
const NOISE_SELECTORS = [
    '.gptext-turn-checkbox-wrap',
    '.gptext-toolbar',
    '.gptext-fab',
    'button',
    '[role="button"]',
    '.sr-only',
    '[data-testid*="copy"]',
    '[data-testid*="action"]',
    '[data-testid*="feedback"]',
    '[aria-label*="Copy" i]',
];
function parseRgba(color) {
    const m = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([0-9.]+))?/);
    if (!m)
        return null;
    const a = m[4] !== undefined ? Number(m[4]) : 1;
    if (a < 0.06)
        return null;
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
}
function compositeOverBase(c, hostTheme) {
    const base = hostTheme === 'dark' ? 33 : 255;
    const r = Math.round(c.r * c.a + base * (1 - c.a));
    const g = Math.round(c.g * c.a + base * (1 - c.a));
    const b = Math.round(c.b * c.a + base * (1 - c.a));
    return { r, g, b, css: `rgb(${r}, ${g}, ${b})` };
}
function parseColorLuminance(color, hostTheme = 'light') {
    const parsed = parseRgba(color);
    if (!parsed)
        return null;
    const { r, g, b } = parsed.a < 0.98 ? compositeOverBase(parsed, hostTheme) : parsed;
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}
function detectSvgSurfaceTheme(liveSvg, fallbackTheme) {
    const view = liveSvg.ownerDocument.defaultView;
    if (!view)
        return fallbackTheme;
    // Walk up ancestors to check the actual painted background behind this SVG
    let cur = liveSvg;
    while (cur) {
        const lum = parseColorLuminance(view.getComputedStyle(cur).backgroundColor, fallbackTheme);
        if (lum !== null) {
            return lum < 0.45 ? 'dark' : 'light';
        }
        cur = cur.parentElement;
    }
    // Also check if the SVG contains bright/white text or strokes (indicating dark-mode SVG)
    const nodes = Array.from(liveSvg.querySelectorAll('text, tspan, path, rect, line'));
    for (const node of nodes) {
        const cs = view.getComputedStyle(node);
        const candidates = node.matches('text, tspan') ? [cs.fill, cs.color] : [cs.stroke];
        for (const c of candidates) {
            const lum = parseColorLuminance(c, 'light');
            if (lum !== null && lum > 0.62) {
                return 'dark';
            }
        }
    }
    return fallbackTheme;
}
function createPreviewText(el, maxLen = 140) {
    const raw = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!raw)
        return '(Visual / diagram response)';
    return raw.length > maxLen ? `${raw.slice(0, maxLen - 1)}…` : raw;
}
function inlineSvgStyles(liveSvg, clonedSvg, hostTheme) {
    const view = liveSvg.ownerDocument.defaultView;
    const rect = liveSvg.getBoundingClientRect();
    if (!clonedSvg.getAttribute('viewBox') && rect.width > 0 && rect.height > 0) {
        clonedSvg.setAttribute('viewBox', `0 0 ${Math.round(rect.width)} ${Math.round(rect.height)}`);
    }
    if (!clonedSvg.getAttribute('width') && rect.width > 0) {
        clonedSvg.setAttribute('width', String(Math.round(rect.width)));
    }
    if (!clonedSvg.getAttribute('height') && rect.height > 0) {
        clonedSvg.setAttribute('height', String(Math.round(rect.height)));
    }
    const effectiveTheme = detectSvgSurfaceTheme(liveSvg, hostTheme);
    clonedSvg.setAttribute('data-gptext-svg', 'true');
    clonedSvg.setAttribute('data-gptext-host-theme', effectiveTheme);
    clonedSvg.style.maxWidth = '100%';
    clonedSvg.style.height = 'auto';
    if (!view)
        return;
    const liveNodes = [liveSvg, ...Array.from(liveSvg.querySelectorAll(SVG_PAINT_TAGS))];
    const clonedNodes = [clonedSvg, ...Array.from(clonedSvg.querySelectorAll(SVG_PAINT_TAGS))];
    for (let i = 0; i < liveNodes.length; i++) {
        const live = liveNodes[i];
        const cloned = clonedNodes[i];
        if (!live || !cloned)
            continue;
        const cs = view.getComputedStyle(live);
        const props = [
            'fill',
            'fill-opacity',
            'stroke',
            'stroke-opacity',
            'stroke-width',
            'stroke-dasharray',
            'opacity',
            'color',
            'font-family',
            'font-size',
            'font-weight',
            'text-anchor',
            'dominant-baseline',
        ];
        for (const prop of props) {
            const val = cs.getPropertyValue(prop);
            if (val && val !== 'none' && val !== 'normal' && val !== '') {
                // Avoid setting default black fill on container elements unless explicit
                if (prop === 'fill' && (live.tagName.toLowerCase() === 'svg' || live.tagName.toLowerCase() === 'g')) {
                    if (!live.hasAttribute('fill'))
                        continue;
                }
                cloned.style.setProperty(prop, val);
            }
            else if (prop === 'fill' && val === 'none') {
                cloned.style.setProperty('fill', 'none');
            }
        }
    }
    // Inline HTML styles inside <foreignObject> (used by Mermaid & rich SVG diagram labels)
    const liveForeignEls = Array.from(liveSvg.querySelectorAll('foreignObject *'));
    const clonedForeignEls = Array.from(clonedSvg.querySelectorAll('foreignObject *'));
    for (let i = 0; i < liveForeignEls.length; i++) {
        const liveHtml = liveForeignEls[i];
        const clonedHtml = clonedForeignEls[i];
        if (!liveHtml || !clonedHtml)
            continue;
        const cs = view.getComputedStyle(liveHtml);
        clonedHtml.style.color = cs.color;
        clonedHtml.style.fontFamily = cs.fontFamily;
        clonedHtml.style.fontSize = cs.fontSize;
        clonedHtml.style.fontWeight = cs.fontWeight;
        clonedHtml.style.textAlign = cs.textAlign;
        clonedHtml.style.lineHeight = cs.lineHeight;
        if (cs.backgroundColor && cs.backgroundColor !== 'transparent' && cs.backgroundColor !== 'rgba(0, 0, 0, 0)') {
            clonedHtml.style.backgroundColor = cs.backgroundColor;
        }
        if (cs.display === 'flex' || cs.display === 'inline-flex') {
            clonedHtml.style.display = cs.display;
            clonedHtml.style.alignItems = cs.alignItems;
            clonedHtml.style.justifyContent = cs.justifyContent;
        }
    }
}
function normalizeCodeBlocks(root) {
    const pres = Array.from(root.querySelectorAll('pre'));
    let count = 0;
    for (const pre of pres) {
        const code = pre.querySelector('code');
        if (!code)
            continue;
        count++;
        let lang = '';
        const langMatch = code.className.match(/language-([a-z0-9_+-]+)/i);
        if (langMatch) {
            lang = langMatch[1].toLowerCase();
        }
        // ChatGPT renders a header bar inside <pre> with the language name
        const firstChild = pre.firstElementChild;
        if (firstChild && firstChild !== code && !firstChild.contains(code)) {
            const headerText = (firstChild.textContent || '').replace(/copy code/gi, '').trim();
            if (!lang && headerText && headerText.length <= 24) {
                lang = headerText.toLowerCase();
            }
            firstChild.remove();
        }
        if (lang) {
            pre.setAttribute('data-lang', lang);
            if (!code.className.includes(`language-${lang}`)) {
                code.classList.add(`language-${lang}`);
            }
        }
    }
    return count;
}
function normalizeMathBlocks(root) {
    const katexNodes = Array.from(root.querySelectorAll('.katex'));
    let count = 0;
    for (const katexEl of katexNodes) {
        count++;
        const isDisplay = Boolean(katexEl.closest('.katex-display'));
        const texAnnotation = katexEl.querySelector('annotation[encoding="application/x-tex"]');
        const tex = texAnnotation?.textContent?.trim() || '';
        const mathEl = katexEl.querySelector('math');
        if (mathEl) {
            const wrapper = katexEl.ownerDocument.createElement(isDisplay ? 'div' : 'span');
            wrapper.className = isDisplay ? 'gptext-math gptext-math-block' : 'gptext-math gptext-math-inline';
            if (tex) {
                wrapper.setAttribute('data-tex', tex);
            }
            if (isDisplay) {
                mathEl.setAttribute('display', 'block');
            }
            else {
                mathEl.removeAttribute('display');
            }
            wrapper.appendChild(mathEl.cloneNode(true));
            const replaceTarget = isDisplay ? katexEl.closest('.katex-display') || katexEl : katexEl;
            replaceTarget.replaceWith(wrapper);
        }
        else if (tex) {
            katexEl.setAttribute('data-tex', tex);
        }
    }
    return count;
}
async function toDataUrlWithTimeout(src, timeoutMs = 1500) {
    if (!src || src.startsWith('data:'))
        return src || null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(src, { signal: controller.signal, credentials: 'include' });
        if (!res.ok)
            return null;
        const blob = await res.blob();
        return await new Promise((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
        });
    }
    catch {
        return null;
    }
    finally {
        clearTimeout(timer);
    }
}
async function inlineImages(liveRoot, clonedRoot) {
    const liveImgs = Array.from(liveRoot.querySelectorAll('img'));
    const clonedImgs = Array.from(clonedRoot.querySelectorAll('img'));
    let count = 0;
    await Promise.all(clonedImgs.map(async (img, idx) => {
        const liveImg = liveImgs[idx];
        const src = liveImg?.currentSrc || liveImg?.src || img.getAttribute('src') || '';
        if (!src)
            return;
        count++;
        // Skip small UI avatars/icons if marked
        if (img.classList.contains('gptext-canvas-img'))
            return;
        const dataUrl = await toDataUrlWithTimeout(src);
        if (dataUrl) {
            img.setAttribute('src', dataUrl);
        }
        else if (liveImg && liveImg.complete && liveImg.naturalWidth > 0) {
            try {
                const c = liveRoot.ownerDocument.createElement('canvas');
                c.width = liveImg.naturalWidth;
                c.height = liveImg.naturalHeight;
                const ctx = c.getContext('2d');
                if (ctx) {
                    ctx.drawImage(liveImg, 0, 0);
                    img.setAttribute('src', c.toDataURL('image/png'));
                }
            }
            catch {
                // Cross-origin image without CORS; leave original src
            }
        }
        img.removeAttribute('srcset');
        img.style.maxWidth = '100%';
        img.style.height = 'auto';
    }));
    return count;
}
/**
 * Snapshot computed layout/visual styles onto custom CSS cards, grids, ARIA tables,
 * and CSS-based charts (e.g. bar charts, solver comparison cards) so they don't collapse
 * when moved outside ChatGPT's Tailwind stylesheet.
 */
function inlineRichWidgetStyles(liveRoot, clonedRoot, hostTheme) {
    const view = liveRoot.ownerDocument.defaultView;
    if (!view)
        return;
    const liveEls = Array.from(liveRoot.querySelectorAll('div, section, span'));
    const clonedEls = Array.from(clonedRoot.querySelectorAll('div, section, span'));
    for (let i = 0; i < liveEls.length; i++) {
        const live = liveEls[i];
        const cloned = clonedEls[i];
        if (!live || !cloned)
            continue;
        if (live.closest('button, [role="button"], pre, .katex, svg, math'))
            continue;
        if (live.matches('.markdown, .prose, .whitespace-pre-wrap'))
            continue;
        const cs = view.getComputedStyle(live);
        const role = live.getAttribute('role') || '';
        const isAriaTable = role === 'table' || role === 'row' || role === 'cell' || role === 'columnheader';
        const isGrid = cs.display === 'grid' || cs.display === 'inline-grid';
        const bgLum = parseColorLuminance(cs.backgroundColor, hostTheme);
        const isFlexVisual = (cs.display === 'flex' || cs.display === 'inline-flex') &&
            live.children.length >= 2 &&
            !live.querySelector('h1, h2, h3, p + p') &&
            (parseFloat(cs.gap) > 0 ||
                parseFloat(cs.borderTopWidth) > 0 ||
                bgLum !== null ||
                Boolean(live.querySelector('svg, canvas, [role="progressbar"]')));
        const hasCardBox = bgLum !== null &&
            parseFloat(cs.borderRadius) >= 4 &&
            !live.querySelector('h1, h2, h3, p + p');
        const isStyledEmptyBar = live.children.length === 0 &&
            !(live.textContent || '').trim() &&
            (bgLum !== null || parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderLeftWidth) > 0);
        if (!isAriaTable && !isGrid && !isFlexVisual && !hasCardBox && !isStyledEmptyBar) {
            continue;
        }
        cloned.setAttribute('data-gptext-visual', '1');
        if (isGrid) {
            cloned.style.display = cs.display;
            cloned.style.gridTemplateColumns = cs.gridTemplateColumns;
            cloned.style.gap = cs.gap;
            cloned.style.alignItems = cs.alignItems;
        }
        if (isFlexVisual) {
            cloned.style.display = cs.display;
            cloned.style.flexDirection = cs.flexDirection;
            cloned.style.flexWrap = cs.flexWrap;
            cloned.style.gap = cs.gap;
            cloned.style.alignItems = cs.alignItems;
            cloned.style.justifyContent = cs.justifyContent;
        }
        if (isAriaTable) {
            cloned.style.display = cs.display;
            if (cs.gridTemplateColumns && cs.gridTemplateColumns !== 'none') {
                cloned.style.gridTemplateColumns = cs.gridTemplateColumns;
            }
            cloned.style.border = cs.border;
            cloned.style.padding = cs.padding;
        }
        if (hasCardBox || isStyledEmptyBar) {
            if (bgLum !== null) {
                const parsedBg = parseRgba(cs.backgroundColor);
                const solidBg = parsedBg && parsedBg.a < 0.95
                    ? compositeOverBase(parsedBg, hostTheme).css
                    : cs.backgroundColor;
                cloned.style.backgroundColor = solidBg;
                if (bgLum < 0.45) {
                    cloned.style.color = '#f8fafc';
                }
                else {
                    cloned.style.color = '#0f172a';
                }
            }
            if (parseFloat(cs.borderTopWidth) > 0) {
                cloned.style.border = cs.border;
            }
            if (parseFloat(cs.borderRadius) > 0) {
                cloned.style.borderRadius = cs.borderRadius;
            }
            if (parseFloat(cs.paddingTop) > 0 || parseFloat(cs.paddingLeft) > 0) {
                cloned.style.padding = cs.padding;
            }
        }
        if (isStyledEmptyBar) {
            const rect = live.getBoundingClientRect();
            if (rect.width > 0)
                cloned.style.width = `${Math.round(rect.width)}px`;
            if (rect.height > 0)
                cloned.style.height = `${Math.round(rect.height)}px`;
            cloned.style.display = cs.display === 'inline' ? 'inline-block' : cs.display;
        }
    }
}
function stripNoise(root) {
    for (const selector of NOISE_SELECTORS) {
        const els = Array.from(root.querySelectorAll(selector));
        for (const el of els) {
            // Do not remove elements inside math or SVG diagrams
            if (el.closest('.katex, math, svg'))
                continue;
            // Never delete an interactive container that wraps prose, tables, code, or visuals
            if (!el.classList.contains('gptext-turn-checkbox-wrap') &&
                el.tagName.toLowerCase() !== 'button' &&
                el.querySelector('p, pre, table, svg, canvas, img, h1, h2, h3, ul, ol, [data-gptext-visual]')) {
                continue;
            }
            el.remove();
        }
    }
    // Remove ChatGPT accessibility/prefix labels and disclaimer footers
    const labelCandidates = Array.from(root.querySelectorAll('h5, h6, p, span, div'));
    for (const el of labelCandidates) {
        if (el.children.length > 0 || el.hasAttribute('data-gptext-visual'))
            continue;
        const t = (el.textContent || '').trim();
        if (/^(You said|ChatGPT said):?$/i.test(t) || /^ChatGPT can make mistakes/i.test(t)) {
            el.remove();
        }
    }
    // Strip App Shell viewport-trapping styles & invisible light inline colors on generic text
    const styledEls = Array.from(root.querySelectorAll('div, span, section, article, p, td, th, li, h1, h2, h3, h4, strong, em, a'));
    for (const el of styledEls) {
        if (el.closest('svg, math, pre, .gptext-math, [data-gptext-visual]'))
            continue;
        if (el.hasAttribute('data-gptext-visual'))
            continue;
        if (el.style.color) {
            const colorLum = parseColorLuminance(el.style.color, 'light');
            if (colorLum !== null && colorLum > 0.62) {
                el.style.removeProperty('color');
            }
        }
        const pos = el.style.position;
        if (pos === 'fixed' || pos === 'sticky' || pos === 'absolute') {
            el.style.removeProperty('position');
            el.style.removeProperty('top');
            el.style.removeProperty('left');
            el.style.removeProperty('right');
            el.style.removeProperty('bottom');
        }
        if (el.style.height.includes('vh') || el.style.height === '100%') {
            el.style.removeProperty('height');
        }
        if (el.style.maxHeight.includes('vh') || el.style.maxHeight === '100%') {
            el.style.removeProperty('max-height');
        }
        if (el.style.overflow === 'hidden' || el.style.overflowY === 'auto' || el.style.overflowY === 'scroll') {
            el.style.removeProperty('overflow');
            el.style.removeProperty('overflow-y');
        }
        if (!el.getAttribute('style')?.trim()) {
            el.removeAttribute('style');
        }
    }
    // Remove empty unstyled wrapper divs left over from toolbars (preserve styled visual bars/dots)
    const divs = Array.from(root.querySelectorAll('div, span'));
    for (const el of divs) {
        if (el.children.length === 0 &&
            !(el.textContent || '').trim() &&
            !el.hasAttribute('data-gptext-visual') &&
            !el.getAttribute('style')?.trim() &&
            !el.closest('svg, math, pre, td, th')) {
            el.remove();
        }
    }
    // Flatten redundant single-child generic div wrappers from App Shell nesting
    let changed = true;
    let passes = 0;
    while (changed && passes < 10) {
        changed = false;
        passes++;
        const wrappers = Array.from(root.querySelectorAll('div'));
        for (const div of wrappers) {
            if (div.parentElement &&
                div.children.length === 1 &&
                !div.hasAttribute('data-gptext-svg') &&
                !div.hasAttribute('data-gptext-visual') &&
                !div.getAttribute('style')?.trim() &&
                !div.classList.contains('gptext-math') &&
                !div.classList.contains('gptext-artifact-placeholder')) {
                const hasDirectText = Array.from(div.childNodes).some((n) => n.nodeType === 3 && (n.textContent || '').trim().length > 0);
                if (!hasDirectText) {
                    div.replaceWith(div.firstElementChild);
                    changed = true;
                }
            }
        }
    }
}
function isCanvasBlank(canvas) {
    try {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx)
            return false; // WebGL canvas: cannot inspect easily via 2D getImageData
        const w = Math.min(canvas.width, 64);
        const h = Math.min(canvas.height, 64);
        const data = ctx.getImageData(0, 0, w, h).data;
        for (let i = 3; i < data.length; i += 16) {
            if (data[i] !== 0)
                return false;
        }
        return true;
    }
    catch {
        return false;
    }
}
export async function normalizeElement(liveEl, hostTheme, idPrefix, captureSnapshot, fetchFrameHtml) {
    const clone = liveEl.cloneNode(true);
    const artifacts = [];
    // 0. Snapshot computed layout & card colors on custom HTML visualizations/grids
    //    BEFORE replacing canvases/iframes/SVGs so element indices stay 1:1.
    inlineRichWidgetStyles(liveEl, clone, hostTheme);
    // 1. Snapshot live canvases BEFORE stripping/modifying DOM
    const liveCanvases = Array.from(liveEl.querySelectorAll('canvas'));
    const clonedCanvases = Array.from(clone.querySelectorAll('canvas'));
    let canvasCount = 0;
    for (let idx = 0; idx < liveCanvases.length; idx++) {
        const liveCanvas = liveCanvases[idx];
        const clonedCanvas = clonedCanvases[idx];
        if (!clonedCanvas)
            continue;
        if (liveCanvas.width === 0 || liveCanvas.height === 0) {
            clonedCanvas.remove();
            continue;
        }
        canvasCount++;
        let dataUrl = null;
        try {
            if (!isCanvasBlank(liveCanvas)) {
                dataUrl = liveCanvas.toDataURL('image/png');
            }
        }
        catch {
            dataUrl = null;
        }
        if (!dataUrl && captureSnapshot) {
            dataUrl = await captureSnapshot(liveCanvas);
        }
        if (dataUrl) {
            const img = clone.ownerDocument.createElement('img');
            img.className = 'gptext-canvas-img';
            img.src = dataUrl;
            img.alt = `Canvas Visualization ${canvasCount}`;
            img.style.maxWidth = '100%';
            img.style.height = 'auto';
            clonedCanvas.replaceWith(img);
        }
        else {
            const note = clone.ownerDocument.createElement('div');
            note.className = 'gptext-artifact-placeholder';
            note.textContent = '[Canvas visualization could not be rasterized]';
            clonedCanvas.replaceWith(note);
        }
    }
    // 2. Inline computed styles on live SVGs (excluding tiny UI icons inside buttons)
    const liveSvgs = Array.from(liveEl.querySelectorAll('svg'));
    const clonedSvgs = Array.from(clone.querySelectorAll('svg'));
    let svgCount = 0;
    liveSvgs.forEach((liveSvg, idx) => {
        const clonedSvg = clonedSvgs[idx];
        if (!clonedSvg)
            return;
        if (liveSvg.closest('button, [role="button"]'))
            return;
        // Sprite <use> icons break outside ChatGPT's document and must be removed
        const hasOnlyUse = clonedSvg.querySelector('use') !== null &&
            clonedSvg.querySelector('path, rect, circle, ellipse, polygon, polyline, line, text') === null;
        if (hasOnlyUse) {
            clonedSvg.remove();
            return;
        }
        const rect = liveSvg.getBoundingClientRect();
        // Tiny UI icons (<= 28px) should either be removed or kept explicitly inline-sized
        // so they never blow up to full page width in Export Studio / PDF.
        const isTinyIcon = rect.width > 0 &&
            rect.width <= 28 &&
            rect.height > 0 &&
            rect.height <= 28 &&
            !liveSvg.closest('.mermaid, figure, [class*="diagram"], [class*="chart"]');
        if (isTinyIcon) {
            clonedSvg.remove();
            return;
        }
        svgCount++;
        inlineSvgStyles(liveSvg, clonedSvg, hostTheme);
    });
    // 3. Handle inline iframes (same-origin / srcdoc / screenshot fallback)
    const liveIframes = Array.from(liveEl.querySelectorAll('iframe'));
    const clonedIframes = Array.from(clone.querySelectorAll('iframe'));
    for (let idx = 0; idx < liveIframes.length; idx++) {
        const liveFrame = liveIframes[idx];
        const clonedFrame = clonedIframes[idx];
        if (!clonedFrame)
            continue;
        let srcdoc = liveFrame.getAttribute('srcdoc') || '';
        if (!srcdoc) {
            try {
                if (liveFrame.contentDocument?.documentElement) {
                    srcdoc = `<!DOCTYPE html>\n${liveFrame.contentDocument.documentElement.outerHTML}`;
                }
            }
            catch {
                // Cross-origin frame: collected separately by background script or screenshot fallback
            }
        }
        const artifactId = `${idPrefix}-iframe-${idx + 1}`;
        const title = liveFrame.title || `Interactive Visualization ${idx + 1}`;
        const frameSrc = liveFrame.src || '';
        // Try fetching blob: or remote HTML source directly so dynamic JS visualizations stay interactive
        if (!srcdoc && frameSrc) {
            if (frameSrc.startsWith('blob:')) {
                try {
                    const res = await fetch(frameSrc);
                    if (res.ok) {
                        srcdoc = await res.text();
                    }
                }
                catch {
                    // ignore blob fetch failures
                }
            }
            else if (/^https?:\/\//i.test(frameSrc) && fetchFrameHtml) {
                try {
                    const fetched = await fetchFrameHtml(frameSrc);
                    if (fetched)
                        srcdoc = fetched;
                }
                catch {
                    // ignore remote fetch failures
                }
            }
        }
        let previewDataUrl;
        if (captureSnapshot && (!srcdoc || liveFrame.getBoundingClientRect().height > 20)) {
            const snap = await captureSnapshot(liveFrame);
            if (snap)
                previewDataUrl = snap;
        }
        if (srcdoc || /^https?:\/\//i.test(frameSrc) || previewDataUrl) {
            artifacts.push({
                id: artifactId,
                title,
                kind: 'html-iframe',
                srcdoc: srcdoc || undefined,
                previewDataUrl,
                sourceUrl: frameSrc || undefined,
            });
        }
        const placeholder = clone.ownerDocument.createElement('div');
        placeholder.className = 'gptext-artifact-placeholder';
        placeholder.setAttribute('data-artifact-id', artifactId);
        if (frameSrc) {
            placeholder.setAttribute('data-frame-src', frameSrc);
        }
        placeholder.textContent = srcdoc
            ? `Interactive Visualization: ${title}`
            : previewDataUrl
                ? `Visualization Snapshot: ${title}`
                : `Embedded Visualization: ${title}`;
        clonedFrame.replaceWith(placeholder);
    }
    // 4. Strip chat buttons/noise, then normalize math, code blocks, and images
    stripNoise(clone);
    const mathBlocks = normalizeMathBlocks(clone);
    const codeBlocks = normalizeCodeBlocks(clone);
    const images = await inlineImages(liveEl, clone);
    const tables = clone.querySelectorAll('table').length;
    return {
        html: clone.innerHTML.trim(),
        textPreview: createPreviewText(clone),
        stats: {
            svgs: svgCount,
            canvases: canvasCount,
            images,
            tables,
            codeBlocks,
            mathBlocks,
        },
        artifacts,
    };
}
export async function normalizeMessageNode(node, hostTheme, captureSnapshot, fetchFrameHtml) {
    const result = await normalizeElement(node.contentElement, hostTheme, node.id, captureSnapshot, fetchFrameHtml);
    return {
        id: node.id,
        index: node.index,
        role: node.role,
        html: result.html,
        textPreview: result.textPreview,
        stats: result.stats,
        artifacts: result.artifacts,
    };
}
