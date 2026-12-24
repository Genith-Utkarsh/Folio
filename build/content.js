(() => {
'use strict';
function cleanTitle(raw) {
    return raw
        .replace(/\s*\|\s*ChatGPT\s*$/i, '')
        .replace(/^ChatGPT\s*[-–|]\s*/i, '')
        .trim();
}
function isDarkRgb(rgb) {
    const m = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
    if (!m)
        return false;
    const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    return luminance < 0.45;
}
function inferRole(turnEl, roleHolder, index) {
    const attr = roleHolder?.getAttribute('data-message-author-role') ??
        turnEl.getAttribute('data-message-author-role');
    if (attr === 'user' || attr === 'assistant' || attr === 'system') {
        return attr;
    }
    const turnAttr = turnEl.getAttribute('data-turn');
    if (turnAttr === 'user' || turnAttr === 'assistant') {
        return turnAttr;
    }
    // Screen-reader / aria labels used in ChatGPT App Shell
    const aria = (turnEl.getAttribute('aria-label') || '').toLowerCase();
    if (aria.includes('you said') || aria.includes('user'))
        return 'user';
    if (aria.includes('chatgpt said') || aria.includes('assistant'))
        return 'assistant';
    const srText = Array.from(turnEl.querySelectorAll('.sr-only, h5, h6'))
        .map((el) => (el.textContent || '').trim().toLowerCase())
        .join(' ');
    if (srText.includes('you said'))
        return 'user';
    if (srText.includes('chatgpt said'))
        return 'assistant';
    if (turnEl.matches('.markdown, .prose, [class*="markdown"]') || turnEl.querySelector('.markdown, .prose')) {
        return 'assistant';
    }
    if (turnEl.querySelector('h1, h2, h3, table, pre, svg, canvas, blockquote, .katex, math') &&
        !turnEl.querySelector('.whitespace-pre-wrap')) {
        return 'assistant';
    }
    if (turnEl.matches('.whitespace-pre-wrap') || turnEl.querySelector('.whitespace-pre-wrap')) {
        return 'user';
    }
    // Fallback: ChatGPT alternates user/assistant turns
    return index % 2 === 0 ? 'user' : 'assistant';
}
function pickContentElement(turnEl, roleHolder) {
    const roots = roleHolder ? [roleHolder, turnEl] : [turnEl];
    for (const root of roots) {
        // If there are multiple markdown blocks or rich siblings (e.g. diagrams/tables alongside text),
        // keep the full message root so nothing after the first block gets dropped.
        const markdownBlocks = root.querySelectorAll('.markdown, .prose, [class*="markdown"]');
        if (markdownBlocks.length > 1) {
            return root;
        }
        if (markdownBlocks.length === 1) {
            const md = markdownBlocks[0];
            const hasRichOutside = Array.from(root.querySelectorAll('svg, canvas, table, img, pre')).some((el) => !md.contains(el));
            if (!hasRichOutside && (md.textContent?.trim() || md.querySelector('img, svg, canvas, iframe'))) {
                return md;
            }
            return root;
        }
        const userBubble = root.matches('.whitespace-pre-wrap')
            ? root
            : root.querySelector('.whitespace-pre-wrap');
        if (userBubble) {
            const bubbleLen = (userBubble.textContent || '').trim().length;
            const rootLen = (root.textContent || '').trim().length;
            if (bubbleLen > 0 && rootLen - bubbleLen < 40 && !root.querySelector('table, pre, svg, canvas')) {
                return userBubble;
            }
        }
    }
    return roleHolder ?? turnEl;
}
function sortByDomOrder(elements) {
    return [...elements].sort((a, b) => {
        if (a === b)
            return 0;
        const pos = a.compareDocumentPosition(b);
        if (pos & Node.DOCUMENT_POSITION_FOLLOWING)
            return -1;
        if (pos & Node.DOCUMENT_POSITION_PRECEDING)
            return 1;
        return 0;
    });
}
function overlapsAny(el, list) {
    return list.some((other) => other === el || other.contains(el) || el.contains(other));
}
function isNonEmptyMessage(el) {
    return Boolean(el.textContent?.trim() || el.querySelector('img, svg, canvas, iframe, table, pre'));
}
function getNonFormTextLen(el) {
    let len = 0;
    const doc = el.ownerDocument;
    const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
        const parent = node.parentElement;
        if (parent &&
            !parent.closest('form, textarea, header, footer, nav, button, .gptext-toolbar, .gptext-fab')) {
            len += (node.textContent || '').trim().length;
        }
        node = walker.nextNode();
    }
    return len;
}
function hasNonFormVisuals(el) {
    const visuals = Array.from(el.querySelectorAll('img, svg, canvas, iframe, table, pre'));
    return visuals.some((v) => !v.closest('form, header, footer, nav, button'));
}
function isPureUiControl(el) {
    if (el.matches('button, [role="button"], svg'))
        return true;
    const text = (el.textContent || '').trim();
    const hasProse = Boolean(el.querySelector('p, h1, h2, h3, h4, table, pre, ul, ol, blockquote, canvas'));
    if (!hasProse && text.length < 40 && el.querySelector('button'))
        return true;
    if (!hasProse && /^ChatGPT can make mistakes/i.test(text) && text.length < 160)
        return true;
    return false;
}
/**
 * Descends down ChatGPT's App Shell wrapper chain inside <main> until reaching the
 * thread list container that holds individual message blocks as direct children.
 */
function findThreadMessageBlocks(mainEl, maxDepth = 35) {
    let current = mainEl;
    for (let depth = 0; depth < maxDepth; depth++) {
        const rawChildren = Array.from(current.children).filter((c) => c instanceof HTMLElement &&
            !c.matches('header, footer, nav, form, textarea, .gptext-toolbar, .gptext-fab') &&
            !isPureUiControl(c) &&
            !isIgnoredChatContainer(c));
        // Keep children that actually hold non-form text or non-form visuals
        const meaningful = rawChildren.filter((c) => getNonFormTextLen(c) > 0 || hasNonFormVisuals(c));
        if (meaningful.length === 1) {
            current = meaningful[0];
            continue;
        }
        if (meaningful.length >= 2) {
            const formBearing = meaningful.filter((c) => Boolean(c.querySelector('form, textarea')));
            const nonForm = meaningful.filter((c) => !c.querySelector('form, textarea'));
            if (nonForm.length === 1 && getNonFormTextLen(nonForm[0]) > 120) {
                current = nonForm[0];
                continue;
            }
            if (formBearing.length >= 1) {
                const best = meaningful.reduce((a, b) => getNonFormTextLen(b) > getNonFormTextLen(a) ? b : a);
                if (best.querySelector('form, textarea') && getNonFormTextLen(best) > 120) {
                    current = best;
                    continue;
                }
            }
            const candidates = nonForm.length >= 2 ? nonForm : meaningful;
            const expanded = [];
            for (const child of candidates) {
                if (child.querySelector('form, textarea') && getNonFormTextLen(child) === 0)
                    continue;
                const bubble = child.querySelector('.whitespace-pre-wrap');
                if (bubble) {
                    const bubbleLen = (bubble.textContent || '').trim().length;
                    const totalLen = getNonFormTextLen(child);
                    if (totalLen - bubbleLen > 40) {
                        const subBlocks = findThreadMessageBlocks(child, 10);
                        if (subBlocks.length >= 2) {
                            expanded.push(...subBlocks);
                            continue;
                        }
                    }
                }
                expanded.push(child);
            }
            if (expanded.length === 1 && expanded[0] !== current) {
                current = expanded[0];
                continue;
            }
            return expanded;
        }
        break;
    }
    return getNonFormTextLen(current) > 0 && !current.querySelector('form, textarea')
        ? [current]
        : [];
}
function isIgnoredChatContainer(el) {
    if (el.closest('form, nav, header, footer, [role="navigation"], .gptext-toolbar, .gptext-fab')) {
        return true;
    }
    const text = (el.textContent || '').trim();
    if (/^ChatGPT can make mistakes/i.test(text) && text.length < 140)
        return true;
    // Only ignore a form-containing element if it has no real message content outside the form
    if (el.querySelector('form, textarea') && getNonFormTextLen(el) === 0 && !hasNonFormVisuals(el)) {
        return true;
    }
    return false;
}
class ChatGPTAdapter {
    id = 'chatgpt';
    matches(url) {
        try {
            const parsed = new URL(url);
            return parsed.hostname === 'chatgpt.com' || parsed.hostname === 'chat.openai.com';
        }
        catch {
            return false;
        }
    }
    getTitle(doc) {
        const activeNav = doc.querySelector('nav a[aria-current="page"]');
        const navText = activeNav?.textContent?.trim();
        if (navText && navText.toLowerCase() !== 'new chat') {
            return navText;
        }
        const headerTitle = doc.querySelector('header h1, [data-testid="conversation-title"]');
        const headerText = headerTitle?.textContent?.trim();
        if (headerText) {
            return cleanTitle(headerText);
        }
        const docTitle = cleanTitle(doc.title || '');
        return docTitle || 'ChatGPT Notes';
    }
    detectTheme(doc) {
        const root = doc.documentElement;
        if (root.classList.contains('dark') || root.getAttribute('data-theme') === 'dark') {
            return 'dark';
        }
        if (root.classList.contains('light') || root.getAttribute('data-theme') === 'light') {
            return 'light';
        }
        if (doc.defaultView) {
            const candidates = [
                doc.querySelector('main'),
                doc.body,
                root,
            ].filter((el) => Boolean(el));
            for (const el of candidates) {
                const cs = doc.defaultView.getComputedStyle(el);
                const bg = cs.backgroundColor;
                if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') {
                    return isDarkRgb(bg) ? 'dark' : 'light';
                }
            }
            const rootScheme = doc.defaultView.getComputedStyle(root).colorScheme;
            if (rootScheme && rootScheme.includes('dark')) {
                return 'dark';
            }
        }
        return 'light';
    }
    getMessages(doc) {
        const queryNonEmpty = (selector) => Array.from(doc.querySelectorAll(selector)).filter((el) => !isIgnoredChatContainer(el) && isNonEmptyMessage(el));
        // 1. Collect semantic message nodes across all known ChatGPT message attributes
        const semanticRaw = queryNonEmpty('[data-message-author-role], [data-message-id], [data-turn="user"], [data-turn="assistant"]');
        // Keep innermost semantic messages so grouped containers don't swallow user + assistant together
        const semanticNodes = semanticRaw.filter((el, i) => !semanticRaw.some((other, j) => i !== j && el.contains(other)));
        const collected = [...semanticNodes];
        // 2. Collect turn wrappers and markdown blocks that do NOT overlap already-found semantic nodes
        //    Filter non-overlapping candidates BEFORE deduplicating nested wrappers so an outer turn
        //    containing a user prompt doesn't swallow a sibling .markdown assistant block inside it.
        const secondaryNonOverlapping = queryNonEmpty('[data-testid*="conversation-turn"], [data-turn-id], main article, [role="article"], main .markdown, main .prose, main [class*="markdown"]').filter((el) => !overlapsAny(el, collected));
        const secondaryDeduped = secondaryNonOverlapping.filter((el, i) => !secondaryNonOverlapping.some((other, j) => i !== j && other.contains(el)));
        collected.push(...secondaryDeduped);
        // 3. If no assistant-looking block was found yet, inspect sibling containers around prompts inside <main>
        const hasNonUser = collected.some((el) => {
            const roleAttr = el.getAttribute('data-message-author-role') ?? el.getAttribute('data-turn');
            return roleAttr !== 'user';
        });
        const mainEl = doc.querySelector('main');
        if (collected.length > 0 && !hasNonUser && mainEl) {
            // Find the scroll/thread parent that holds the user prompts, or walk <main>
            let threadContainer = mainEl;
            if (collected.length > 0) {
                let p = collected[0].parentElement;
                while (p && p !== mainEl && p.children.length < 2) {
                    p = p.parentElement;
                }
                if (p && mainEl.contains(p)) {
                    threadContainer = p;
                }
            }
            const siblingCandidates = Array.from(threadContainer.children).filter((child) => child instanceof HTMLElement &&
                !isIgnoredChatContainer(child) &&
                isNonEmptyMessage(child) &&
                !overlapsAny(child, collected));
            for (const sib of siblingCandidates) {
                collected.push(sib);
            }
        }
        // 4. App Shell structural thread descent fallback when semantic attributes & .markdown are absent
        if (collected.length === 0 && mainEl) {
            const blocks = findThreadMessageBlocks(mainEl);
            if (blocks.length > 0) {
                collected.push(...blocks);
            }
        }
        const orderedTurns = sortByDomOrder(collected);
        const nodes = [];
        const seenIds = new Set();
        orderedTurns.forEach((msgEl, idx) => {
            const outerTurn = msgEl.closest('[data-testid*="conversation-turn"], article');
            const outerShared = outerTurn && outerTurn.querySelectorAll('[data-message-author-role]').length > 1;
            const turnElement = outerTurn && !outerShared ? outerTurn : msgEl;
            const roleHolder = msgEl.hasAttribute('data-message-author-role')
                ? msgEl
                : msgEl.querySelector('[data-message-author-role]');
            let role = inferRole(msgEl, roleHolder, idx);
            // If this block was picked up alongside explicit user prompts without role attrs, treat as assistant
            if (!roleHolder &&
                !msgEl.hasAttribute('data-turn') &&
                !msgEl.matches('.whitespace-pre-wrap') &&
                !msgEl.querySelector('.whitespace-pre-wrap') &&
                hasNonUser === false &&
                collected.some((el) => el.getAttribute('data-message-author-role') === 'user')) {
                role = 'assistant';
            }
            const contentElement = pickContentElement(msgEl, roleHolder);
            if (!isNonEmptyMessage(contentElement)) {
                return;
            }
            const rawId = roleHolder?.getAttribute('data-message-id') ??
                msgEl.getAttribute('data-message-id') ??
                msgEl.getAttribute('data-turn-id') ??
                outerTurn?.getAttribute('data-testid') ??
                `turn-${idx + 1}`;
            let id = rawId;
            let suffix = 1;
            while (seenIds.has(id)) {
                id = `${rawId}-${++suffix}`;
            }
            seenIds.add(id);
            nodes.push({
                id,
                index: nodes.length,
                role,
                turnElement,
                contentElement,
            });
        });
        return nodes;
    }
    getSidePanels(doc) {
        const candidates = [];
        const seen = new Set();
        const selectors = [
            '[data-testid*="canvas"]',
            '[data-testid*="artifact"]',
            'section[aria-label*="Canvas" i]',
            'div[role="dialog"] .markdown',
            'aside .markdown, aside .prose, [role="complementary"] .markdown',
        ];
        for (const selector of selectors) {
            const matches = doc.querySelectorAll(selector);
            matches.forEach((el, i) => {
                if (seen.has(el))
                    return;
                // Ignore if this element is inside an existing conversation turn
                if (el.closest('[data-testid*="conversation-turn"], [data-message-author-role]'))
                    return;
                if (!el.textContent?.trim() && !el.querySelector('svg, canvas, iframe, pre'))
                    return;
                seen.add(el);
                const heading = el.querySelector('h1, h2, header')?.textContent?.trim();
                candidates.push({
                    id: `panel-${candidates.length + i + 1}`,
                    title: heading || `Canvas / Artifact ${candidates.length + 1}`,
                    element: el,
                });
            });
        }
        return candidates;
    }
}
const chatGPTAdapter = new ChatGPTAdapter();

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
async function normalizeElement(liveEl, hostTheme, idPrefix, captureSnapshot, fetchFrameHtml) {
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
async function normalizeMessageNode(node, hostTheme, captureSnapshot, fetchFrameHtml) {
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

})();
