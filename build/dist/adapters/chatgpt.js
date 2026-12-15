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
export class ChatGPTAdapter {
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
export const chatGPTAdapter = new ChatGPTAdapter();
