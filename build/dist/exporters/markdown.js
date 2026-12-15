function defaultParseHtml(html) {
    return new DOMParser().parseFromString(html, 'text/html');
}
function escapeTableCell(text) {
    return text.replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();
}
function fenceForCode(code) {
    let maxRun = 2;
    const matches = code.match(/`+/g);
    if (matches) {
        for (const m of matches) {
            if (m.length > maxRun)
                maxRun = m.length;
        }
    }
    return '`'.repeat(Math.max(3, maxRun + 1));
}
function serializeTable(table, parseInline) {
    const rows = Array.from(table.querySelectorAll('tr'));
    if (rows.length === 0)
        return '';
    const matrix = rows.map((tr) => Array.from(tr.querySelectorAll('th, td')).map((cell) => escapeTableCell(parseInline(cell))));
    const colCount = Math.max(...matrix.map((r) => r.length), 1);
    const normalizeRow = (row) => {
        const padded = [...row];
        while (padded.length < colCount)
            padded.push('');
        return `| ${padded.join(' | ')} |`;
    };
    const lines = [
        normalizeRow(matrix[0]),
        `| ${Array(colCount).fill('---').join(' | ')} |`,
        ...matrix.slice(1).map(normalizeRow),
    ];
    return `\n${lines.join('\n')}\n\n`;
}
function nodeToMarkdown(node, options, listDepth = 0) {
    if (node.nodeType === 3) {
        // Text node
        return (node.textContent || '').replace(/\s+/g, ' ');
    }
    if (node.nodeType !== 1)
        return '';
    const el = node;
    const tag = el.tagName.toLowerCase();
    // Math blocks normalized by normalizer.ts
    if (el.classList.contains('gptext-math')) {
        const tex = el.getAttribute('data-tex') || '';
        if (tex) {
            return el.classList.contains('gptext-math-block') ? `\n$$\n${tex}\n$$\n\n` : `$${tex}$`;
        }
    }
    if (tag === 'math') {
        const tex = el.querySelector('annotation[encoding="application/x-tex"]')?.textContent?.trim();
        if (tex) {
            return el.getAttribute('display') === 'block' ? `\n$$\n${tex}\n$$\n\n` : `$${tex}$`;
        }
    }
    // Inline SVG diagram
    if (tag === 'svg') {
        if (!options.embedVisuals) {
            return '\n> [Diagram / SVG visual]\n\n';
        }
        const cleanSvg = el.outerHTML.replace(/\s+/g, ' ').trim();
        return `\n${cleanSvg}\n\n`;
    }
    if (tag === 'img') {
        const alt = el.getAttribute('alt') || 'Visualization';
        const src = el.getAttribute('src') || '';
        if (!src)
            return '';
        if (!options.embedVisuals && src.startsWith('data:')) {
            return `\n> [Image: ${alt}]\n\n`;
        }
        return `\n![${alt}](${src})\n\n`;
    }
    if (el.classList.contains('gptext-artifact-placeholder')) {
        const label = (el.textContent || 'Interactive visualization').trim();
        return `\n> **${label}**\n\n`;
    }
    const childrenText = (depth = listDepth) => Array.from(el.childNodes)
        .map((child) => nodeToMarkdown(child, options, depth))
        .join('');
    switch (tag) {
        case 'h1':
        case 'h2':
        case 'h3':
        case 'h4':
        case 'h5':
        case 'h6': {
            const level = Number(tag.slice(1));
            const text = childrenText().trim();
            return text ? `\n${'#'.repeat(level)} ${text}\n\n` : '';
        }
        case 'p': {
            const text = childrenText().trim();
            return text ? `${text}\n\n` : '';
        }
        case 'br':
            return '  \n';
        case 'hr':
            return '\n---\n\n';
        case 'strong':
        case 'b': {
            const text = childrenText().trim();
            return text ? `**${text}**` : '';
        }
        case 'em':
        case 'i': {
            const text = childrenText().trim();
            return text ? `*${text}*` : '';
        }
        case 'del':
        case 's': {
            const text = childrenText().trim();
            return text ? `~~${text}~~` : '';
        }
        case 'code': {
            if (el.parentElement?.tagName.toLowerCase() === 'pre') {
                return el.textContent || '';
            }
            const raw = (el.textContent || '').trim();
            return raw ? `\`${raw.replace(/`/g, '\\`')}\`` : '';
        }
        case 'pre': {
            const codeEl = el.querySelector('code');
            const lang = el.getAttribute('data-lang') ||
                codeEl?.className.match(/language-([a-z0-9_+-]+)/i)?.[1] ||
                '';
            const rawCode = (codeEl ? codeEl.textContent : el.textContent) || '';
            const trimmed = rawCode.replace(/\n+$/, '');
            const fence = fenceForCode(trimmed);
            return `\n${fence}${lang}\n${trimmed}\n${fence}\n\n`;
        }
        case 'a': {
            const href = el.getAttribute('href') || '';
            const text = childrenText().trim() || href;
            return href ? `[${text}](${href})` : text;
        }
        case 'blockquote': {
            const inner = childrenText().trim();
            if (!inner)
                return '';
            const quoted = inner
                .split('\n')
                .map((line) => `> ${line}`)
                .join('\n');
            return `\n${quoted}\n\n`;
        }
        case 'ul':
        case 'ol': {
            const isOrdered = tag === 'ol';
            const items = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'li');
            const indent = '  '.repeat(listDepth);
            const rendered = items
                .map((li, idx) => {
                const marker = isOrdered ? `${idx + 1}.` : '-';
                const inner = Array.from(li.childNodes)
                    .map((child) => nodeToMarkdown(child, options, listDepth + 1))
                    .join('')
                    .trim()
                    .replace(/\n{2,}/g, `\n${indent}  `);
                return `${indent}${marker} ${inner}`;
            })
                .join('\n');
            return listDepth === 0 ? `\n${rendered}\n\n` : `\n${rendered}`;
        }
        case 'table':
            return serializeTable(el, (cell) => Array.from(cell.childNodes)
                .map((c) => nodeToMarkdown(c, options, listDepth))
                .join(''));
        default:
            return childrenText();
    }
}
export function buildMarkdownDocument(messages, artifacts, options) {
    const parse = options.parseHtml || defaultParseHtml;
    const visibleMessages = options.includePrompts
        ? messages
        : messages.filter((m) => m.role !== 'user');
    const parts = [
        `# ${options.title}`,
        '',
        `> **Captured:** ${new Date(options.capturedAt).toLocaleString()}  `,
        `> **Source:** ${options.sourceUrl}`,
        '',
        '---',
        '',
    ];
    visibleMessages.forEach((msg, idx) => {
        if (options.includePrompts) {
            const label = msg.role === 'user' ? 'Prompt' : 'Answer';
            parts.push(`## ${label} ${idx + 1}`, '');
        }
        else if (visibleMessages.length > 1) {
            parts.push(`<!-- Section ${idx + 1} -->`, '');
        }
        const doc = parse(`<div>${msg.html}</div>`);
        const root = doc.body.firstElementChild || doc.body;
        const md = Array.from(root.childNodes)
            .map((child) => nodeToMarkdown(child, { embedVisuals: options.embedVisuals }))
            .join('')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
        parts.push(md, '');
        if (idx < visibleMessages.length - 1) {
            parts.push('---', '');
        }
    });
    if (artifacts.length > 0) {
        parts.push('---', '', '## Interactive Visualizations & Artifacts', '');
        artifacts.forEach((art, idx) => {
            parts.push(`### ${idx + 1}. ${art.title}`, '');
            if (art.sourceCode) {
                const lang = art.language || 'html';
                const fence = fenceForCode(art.sourceCode);
                parts.push(`${fence}${lang}\n${art.sourceCode.trim()}\n${fence}`, '');
            }
            else if (options.embedVisuals && art.previewDataUrl) {
                parts.push(`![${art.title}](${art.previewDataUrl})`, '');
            }
            else {
                parts.push(`> Preserved in HTML export (${art.kind}).`, '');
            }
        });
    }
    return `${parts.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}
