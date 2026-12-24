import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, extname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const buildDir = resolve(rootDir, 'build');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

const HARNESS_HTML = `<!DOCTYPE html>
<html class="dark">
<head>
  <meta charset="utf-8" />
  <title>Blockchain BFT Notes | ChatGPT</title>
</head>
<body style="background: rgb(33, 33, 33); color: rgb(236, 236, 236);">
  <article data-testid="conversation-turn-1">
    <div data-message-author-role="user" data-message-id="m-user-1">
      <div class="whitespace-pre-wrap">Explain PBFT consensus with a diagram, formula, and table.</div>
    </div>
  </article>

  <article data-testid="conversation-turn-2">
    <div data-message-author-role="assistant" data-message-id="m-asst-1">
      <div class="markdown prose">
        <h2>PBFT Overview</h2>
        <p>Byzantine fault tolerance requires at least <strong>3f + 1</strong> nodes.</p>

        <span class="katex-display">
          <span class="katex">
            <span class="katex-mathml">
              <math xmlns="http://www.w3.org/1998/Math/MathML" display="block">
                <semantics>
                  <mrow><mi>N</mi><mo>=</mo><mn>3</mn><mi>f</mi><mo>+</mo><mn>1</mn></mrow>
                  <annotation encoding="application/x-tex">N = 3f + 1</annotation>
                </semantics>
              </math>
            </span>
            <span class="katex-html" aria-hidden="true">N = 3f + 1</span>
          </span>
        </span>

        <table>
          <thead><tr><th>Phase</th><th>Quorum</th></tr></thead>
          <tbody><tr><td>Prepare</td><td>2f + 1</td></tr></tbody>
        </table>

        <pre><div><span>solidity</span><button>Copy code</button></div><code class="language-solidity">uint256 quorum = 2 * f + 1;</code></pre>

        <svg width="160" height="80" style="stroke: rgb(236, 236, 236); fill: none;">
          <rect x="10" y="10" width="140" height="60" />
          <text x="80" y="45" text-anchor="middle" style="fill: rgb(236, 236, 236);">Primary</text>
        </svg>

        <canvas id="test-canvas" width="120" height="60"></canvas>
      </div>
      <button data-testid="copy-turn-action-button">Copy</button>
    </div>
  </article>

  <pre id="test-result"></pre>

  <script type="module">
    import { ChatGPTAdapter } from '/dist/adapters/chatgpt.js';
    import { normalizeMessageNode } from '/dist/core/normalizer.js';
    import { buildStandaloneHtmlDocument } from '/dist/exporters/html.js';
    import { buildMarkdownDocument } from '/dist/exporters/markdown.js';

    const canvas = document.getElementById('test-canvas');
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 0, 120, 60);

    const adapter = new ChatGPTAdapter();
    const title = adapter.getTitle(document);
    const theme = adapter.detectTheme(document);
    const nodes = adapter.getMessages(document);

    const captured = [];
    for (const node of nodes) {
      captured.push(await normalizeMessageNode(node, theme));
    }

    const htmlDoc = buildStandaloneHtmlDocument(captured, [], {
      title,
      hostTheme: theme,
      theme: 'crayon-cream',
      font: 'quicksand',
      density: 'standard',
      diagramMode: 'original',
      includePrompts: false,
      showArtifacts: true,
    });

    const mdDoc = buildMarkdownDocument(captured, [], {
      title,
      sourceUrl: 'https://chatgpt.com/c/test',
      capturedAt: '2026-12-14T12:00:00.000Z',
      includePrompts: false,
      embedVisuals: true,
    });

    document.getElementById('test-result').textContent = JSON.stringify({
      title,
      theme,
      messageCount: captured.length,
      assistantStats: captured[1].stats,
      assistantHtml: captured[1].html,
      htmlDocHasHeading: htmlDoc.includes('PBFT Overview'),
      htmlDocHasNoToc: !htmlDoc.includes('offline-toc'),
      htmlDocHasNoChatUrl: !htmlDoc.includes('https://chatgpt.com/c/test'),
      htmlDocHasCanvasImg: htmlDoc.includes('data:image/png;base64,'),
      htmlDocHasSvgThemeAttr: htmlDoc.includes('data-gptext-host-theme="dark"'),
      mdDoc,
    });
  </script>
</body>
</html>`;

test('end-to-end Chromium DOM capture, normalization, HTML export, and Markdown export', async () => {
  const server = createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    if (reqPath === '/harness.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(HARNESS_HTML);
      return;
    }

    const abs = resolve(buildDir, `.${reqPath}`);
    if (!abs.startsWith(buildDir)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    try {
      const content = readFileSync(abs);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[extname(abs)] || 'application/octet-stream' });
      res.end(content);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  const userDataDir = mkdtempSync('/tmp/gptext-chrome-');

  try {
    const { stdout } = await execFileAsync(
      '/usr/bin/chromium',
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-breakpad',
        `--user-data-dir=${userDataDir}`,
        '--virtual-time-budget=3000',
        '--dump-dom',
        `http://127.0.0.1:${port}/harness.html`,
      ],
      {
        env: {
          ...process.env,
          HOME: userDataDir,
          XDG_CONFIG_HOME: userDataDir,
          XDG_CACHE_HOME: userDataDir,
        },
      }
    );

    const match = stdout.match(/<pre id="test-result">([\s\S]*?)<\/pre>/);
    assert.ok(match && match[1], 'Chromium harness must populate #test-result');

    const decoded = match[1]
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');

    const report = JSON.parse(decoded);

    assert.equal(report.title, 'Blockchain BFT Notes');
    assert.equal(report.theme, 'dark');
    assert.equal(report.messageCount, 2);

    // Stats verification
    assert.equal(report.assistantStats.svgs, 1);
    assert.equal(report.assistantStats.canvases, 1);
    assert.equal(report.assistantStats.tables, 1);
    assert.equal(report.assistantStats.codeBlocks, 1);
    assert.equal(report.assistantStats.mathBlocks, 1);

    // Button chrome stripped, code header stripped, canvas replaced with data URL img
    assert.equal(report.assistantHtml.includes('Copy code'), false);
    assert.equal(report.assistantHtml.includes('data-lang="solidity"'), true);
    assert.equal(report.assistantHtml.includes('viewBox="0 0 160 80"'), true);
    assert.equal(report.assistantHtml.includes('gptext-canvas-img'), true);

    // HTML export verification (no TOC, no ChatGPT URL/timestamp overhead)
    assert.equal(report.htmlDocHasHeading, true);
    assert.equal(report.htmlDocHasNoToc, true);
    assert.equal(report.htmlDocHasNoChatUrl, true);
    assert.equal(report.htmlDocHasCanvasImg, true);
    assert.equal(report.htmlDocHasSvgThemeAttr, true);

    // Markdown export verification
    assert.match(report.mdDoc, /# Blockchain BFT Notes/);
    assert.equal(report.mdDoc.includes('https://chatgpt.com/c/test'), false);
    assert.match(report.mdDoc, /## PBFT Overview/);
    assert.match(report.mdDoc, /\$\$\nN = 3f \+ 1\n\$\$/);
    assert.match(report.mdDoc, /\| Phase \| Quorum \|/);
    assert.match(report.mdDoc, /```solidity\nuint256 quorum = 2 \* f \+ 1;\n```/);
    assert.match(report.mdDoc, /!\[Canvas Visualization 1\]\(data:image\/png;base64,/);
    assert.match(report.mdDoc, /<svg /);
  } finally {
    server.close();
    rmSync(userDataDir, { recursive: true, force: true });
  }
});

test('ChatGPTAdapter fallback detects main .markdown turns and bundled content.js UI buttons work', async () => {
  const contentJs = readFileSync(resolve(buildDir, 'content.js'), 'utf8');
  const overlayCss = readFileSync(resolve(buildDir, 'content/overlay.css'), 'utf8');

  const fallbackHtml = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /><style>${overlayCss}</style></head>
<body>
  <main>
    <div class="markdown"><p>First engineering note block without data-testid.</p></div>
    <div class="markdown"><p>Second note block with a table.</p><table><tr><th>A</th></tr><tr><td>1</td></tr></table></div>
    <form><textarea placeholder="Message ChatGPT"></textarea></form>
  </main>
  <pre id="ui-report"></pre>
  <script>
    window.__sent = [];
    window.chrome = {
      runtime: {
        id: 'test-ext-id',
        onMessage: { addListener() {} },
        sendMessage: async (msg) => { window.__sent.push(msg); return { ok: true, data: [] }; }
      },
      storage: {
        local: { set: async (obj) => { window.__saved = obj; } }
      }
    };
  </script>
  <script>${contentJs.replace('if (!chatGPTAdapter.matches(window.location.href))', 'if (false)')}</script>
  <script>
    (async () => {
      document.querySelector('.gptext-fab').click();
      const initialCount = document.querySelector('.gptext-toolbar-count').textContent;
      document.querySelector('[data-action="clear"]').click();
      const afterClear = document.querySelector('.gptext-toolbar-count').textContent;
      document.querySelector('[data-action="all"]').click();
      const afterAll = document.querySelector('.gptext-toolbar-count').textContent;
      document.querySelector('[data-action="export"]').click();
      await new Promise((r) => setTimeout(r, 250));
      const savedEntry = Object.values(window.__saved || {})[0];
      document.getElementById('ui-report').textContent = JSON.stringify({
        initialCount,
        afterClear,
        afterAll,
        savedMessageCount: savedEntry?.messages?.length || 0,
        savedFirstText: savedEntry?.messages?.[0]?.textPreview || '',
        savedFirstHtml: savedEntry?.messages?.[0]?.html || '',
        sentTypes: window.__sent.map((m) => m.type),
      });
    })();
  </script>
</body>
</html>`;

  const server = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fallbackHtml);
  });

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const userDataDir = mkdtempSync('/tmp/gptext-chrome-ui-');

  try {
    const { stdout } = await execFileAsync(
      '/usr/bin/chromium',
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-breakpad',
        `--user-data-dir=${userDataDir}`,
        '--virtual-time-budget=3000',
        '--dump-dom',
        `http://127.0.0.1:${port}/`,
      ],
      {
        env: {
          ...process.env,
          HOME: userDataDir,
          XDG_CONFIG_HOME: userDataDir,
          XDG_CACHE_HOME: userDataDir,
        },
      }
    );

    const match = stdout.match(/<pre id="ui-report">([\s\S]*?)<\/pre>/);
    assert.ok(match && match[1], 'Chromium UI harness must populate #ui-report');
    const decoded = match[1]
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
    const report = JSON.parse(decoded);

    assert.equal(report.initialCount, '2 of 2 selected (0 prompts, 2 answers)');
    assert.equal(report.afterClear, '0 of 2 selected (0 prompts, 2 answers)');
    assert.equal(report.afterAll, '2 of 2 selected (0 prompts, 2 answers)');
    assert.equal(report.savedMessageCount, 2);
    assert.match(report.savedFirstText, /First engineering note block/);
    assert.equal(report.savedFirstHtml.includes('gptext-turn-checkbox-wrap'), false);
    assert.deepEqual(report.sentTypes, ['COLLECT_SANDBOX_FRAMES', 'OPEN_STUDIO']);
  } finally {
    server.close();
    rmSync(userDataDir, { recursive: true, force: true });
  }
});

test('ChatGPTAdapter captures assistant output in hybrid and grouped conversation-turn layouts', async () => {
  const hybridHtml = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body>
  <main>
    <div data-testid="conversation-turn-1">
      <div data-message-author-role="user"><div class="whitespace-pre-wrap">Explain Merkle trees</div></div>
      <div class="markdown"><p>A Merkle tree hashes leaf transactions upward to a single root.</p></div>
    </div>
    <div data-testid="conversation-turn-2">
      <div class="markdown"><p>Follow-up assistant diagram block.</p></div>
    </div>
  </main>
  <pre id="hybrid-out"></pre>
  <script type="module">
    import { ChatGPTAdapter } from '/dist/adapters/chatgpt.js';
    const adapter = new ChatGPTAdapter();
    const nodes = adapter.getMessages(document);
    document.getElementById('hybrid-out').textContent = JSON.stringify(
      nodes.map((n) => ({ role: n.role, text: n.contentElement.textContent.trim() }))
    );
  </script>
</body>
</html>`;

  const server = createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    if (reqPath === '/hybrid.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(hybridHtml);
      return;
    }
    const abs = resolve(buildDir, `.${reqPath}`);
    try {
      const content = readFileSync(abs);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[extname(abs)] || 'application/octet-stream' });
      res.end(content);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const userDataDir = mkdtempSync('/tmp/gptext-chrome-hybrid-');

  try {
    const { stdout } = await execFileAsync(
      '/usr/bin/chromium',
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-breakpad',
        `--user-data-dir=${userDataDir}`,
        '--virtual-time-budget=3000',
        '--dump-dom',
        `http://127.0.0.1:${port}/hybrid.html`,
      ],
      {
        env: {
          ...process.env,
          HOME: userDataDir,
          XDG_CONFIG_HOME: userDataDir,
          XDG_CACHE_HOME: userDataDir,
        },
      }
    );
    const match = stdout.match(/<pre id="hybrid-out">([\s\S]*?)<\/pre>/);
    assert.ok(match && match[1]);
    const decoded = match[1]
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
    const parsed = JSON.parse(decoded);
    assert.deepEqual(parsed, [
      { role: 'user', text: 'Explain Merkle trees' },
      { role: 'assistant', text: 'A Merkle tree hashes leaf transactions upward to a single root.' },
      { role: 'assistant', text: 'Follow-up assistant diagram block.' },
    ]);
  } finally {
    server.close();
    rmSync(userDataDir, { recursive: true, force: true });
  }
});

test('ChatGPTAdapter captures plain sibling assistant block when only user has role attribute', async () => {
  const siblingHtml = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body>
  <main>
    <div class="thread">
      <div data-message-author-role="user"><div class="whitespace-pre-wrap">Explain Consensus</div></div>
      <div class="custom-reply"><p>Consensus ensures distributed nodes agree on a single ledger state.</p></div>
      <form><textarea placeholder="Ask anything"></textarea></form>
    </div>
  </main>
  <pre id="sib-out"></pre>
  <script type="module">
    import { ChatGPTAdapter } from '/dist/adapters/chatgpt.js';
    const adapter = new ChatGPTAdapter();
    const nodes = adapter.getMessages(document);
    document.getElementById('sib-out').textContent = JSON.stringify(
      nodes.map((n) => ({ role: n.role, text: n.contentElement.textContent.trim() }))
    );
  </script>
</body>
</html>`;

  const server = createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    if (reqPath === '/sib.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(siblingHtml);
      return;
    }
    const abs = resolve(buildDir, `.${reqPath}`);
    try {
      const content = readFileSync(abs);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[extname(abs)] || 'application/octet-stream' });
      res.end(content);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const userDataDir = mkdtempSync('/tmp/gptext-chrome-sib-');

  try {
    const { stdout } = await execFileAsync(
      '/usr/bin/chromium',
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-breakpad',
        `--user-data-dir=${userDataDir}`,
        '--virtual-time-budget=3000',
        '--dump-dom',
        `http://127.0.0.1:${port}/sib.html`,
      ],
      {
        env: {
          ...process.env,
          HOME: userDataDir,
          XDG_CONFIG_HOME: userDataDir,
          XDG_CACHE_HOME: userDataDir,
        },
      }
    );
    const match = stdout.match(/<pre id="sib-out">([\s\S]*?)<\/pre>/);
    assert.ok(match && match[1]);
    const decoded = match[1]
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
    const parsed = JSON.parse(decoded);
    assert.deepEqual(parsed, [
      { role: 'user', text: 'Explain Consensus' },
      { role: 'assistant', text: 'Consensus ensures distributed nodes agree on a single ledger state.' },
    ]);
  } finally {
    server.close();
    rmSync(userDataDir, { recursive: true, force: true });
  }
});

test('ChatGPTAdapter captures prompt and assistant reply in App Shell DOM with zero standard attributes', async () => {
  const appShellHtml = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body>
  <main>
    <div class="shrink-0"></div>
    <header class="shell-header-controls"><div>Share</div></header>
    <div class="relative isolate flex min-h-0 flex-1 overflow-hidden">
      <div class="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <div class="relative mt-0 flex min-h-0 min-w-full">
          <div class="relative flex min-h-0 flex-1">
            <!-- Child 1: thread + composer wrapped together -->
            <div class="flex flex-col h-full">
              <div class="overflow-y-auto">
                <div class="thread-list">
                  <div class="msg-wrapper">
                    <div class="whitespace-pre-wrap">Explain zero knowledge proofs</div>
                  </div>
                  <div class="msg-wrapper">
                    <h2>Zero-Knowledge Proofs</h2>
                    <p>A prover convinces a verifier that a statement is true without revealing the witness.</p>
                    <table><tr><th>Property</th><th>Meaning</th></tr><tr><td>Completeness</td><td>Honest prover succeeds</td></tr></table>
                  </div>
                </div>
              </div>
              <form><textarea placeholder="Message ChatGPT"></textarea></form>
            </div>
            <!-- Child 2: non-form floating/side element -->
            <div class="floating-helper"><span>v2</span></div>
          </div>
        </div>
      </div>
    </div>
  </main>
  <pre id="shell-out"></pre>
  <script type="module">
    import { ChatGPTAdapter } from '/dist/adapters/chatgpt.js';
    const adapter = new ChatGPTAdapter();
    const nodes = adapter.getMessages(document);
    document.getElementById('shell-out').textContent = JSON.stringify(
      nodes.map((n) => ({ role: n.role, text: n.contentElement.textContent.replace(/\\s+/g, ' ').trim() }))
    );
  </script>
</body>
</html>`;

  const server = createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    if (reqPath === '/shell.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(appShellHtml);
      return;
    }
    const abs = resolve(buildDir, `.${reqPath}`);
    try {
      const content = readFileSync(abs);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[extname(abs)] || 'application/octet-stream' });
      res.end(content);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const userDataDir = mkdtempSync('/tmp/gptext-chrome-shell-');

  try {
    const { stdout } = await execFileAsync(
      '/usr/bin/chromium',
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-breakpad',
        `--user-data-dir=${userDataDir}`,
        '--virtual-time-budget=3000',
        '--dump-dom',
        `http://127.0.0.1:${port}/shell.html`,
      ],
      {
        env: {
          ...process.env,
          HOME: userDataDir,
          XDG_CONFIG_HOME: userDataDir,
          XDG_CACHE_HOME: userDataDir,
        },
      }
    );
    const match = stdout.match(/<pre id="shell-out">([\s\S]*?)<\/pre>/);
    assert.ok(match && match[1]);
    const decoded = match[1]
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
    const parsed = JSON.parse(decoded);
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].role, 'user');
    assert.match(parsed[0].text, /Explain zero knowledge proofs/);
    assert.equal(parsed[1].role, 'assistant');
    assert.match(parsed[1].text, /Zero-Knowledge Proofs/);
    assert.match(parsed[1].text, /Completeness/);
  } finally {
    server.close();
    rmSync(userDataDir, { recursive: true, force: true });
  }
});

test('normalizer preserves dark SVG contrast on transparent body, CSS grid cards, and inline iframe artifacts', async () => {
  const widgetHtml = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body style="background: transparent;">
  <div id="turn" style="background: rgb(33, 33, 33); color: rgb(255, 255, 255);">
    <svg width="200" height="80">
      <rect x="10" y="10" width="180" height="60" fill="rgba(139, 92, 246, 0.25)"></rect>
      <text x="100" y="45" fill="rgb(255, 255, 255)" text-anchor="middle">Original data</text>
    </svg>
    <div id="solver-grid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px;">
      <div style="background: rgb(30, 41, 59); border-radius: 10px; padding: 12px;">0.721 SOL</div>
      <div style="background: rgb(30, 41, 59); border-radius: 10px; padding: 12px;">0.738 SOL</div>
    </div>
    <div id="flex-bars" style="display: flex; flex-direction: row; gap: 8px;">
      <div style="background: rgb(56, 189, 248); width: 40px; height: 24px;"></div>
      <div style="background: rgb(16, 185, 129); width: 60px; height: 24px;"></div>
    </div>
    <iframe title="Live Chart" srcdoc="<html><body><div>Chart OK</div></body></html>"></iframe>
  </div>
  <pre id="w-out"></pre>
  <script type="module">
    import { normalizeElement } from '/dist/core/normalizer.js';
    import { buildStandaloneHtmlDocument } from '/dist/exporters/html.js';
    const turn = document.getElementById('turn');
    const res = await normalizeElement(turn, 'light', 'm1');
    const htmlDoc = buildStandaloneHtmlDocument(
      [{ id: 'm1', index: 0, role: 'assistant', html: res.html, textPreview: '', stats: res.stats, artifacts: res.artifacts }],
      [],
      {
        title: 'Visual Test',
        hostTheme: 'dark',
        theme: 'crayon-mint',
        font: 'quicksand',
        density: 'standard',
        diagramMode: 'original',
        includePrompts: true,
        showArtifacts: true,
      }
    );
    document.getElementById('w-out').textContent = JSON.stringify({
      html: res.html,
      artifactCount: res.artifacts.length,
      hasDarkSvgTag: res.html.includes('data-gptext-host-theme="dark"'),
      hasGridStyle: res.html.includes('grid-template-columns'),
      hasFlexStyle: res.html.includes('display: flex') && res.html.includes('height: 24px'),
      htmlDocHasInlineFrame:
        htmlDoc.includes('srcdoc="') && !htmlDoc.includes('class="gptext-artifact-placeholder"'),
      htmlDocHasQuicksand: htmlDoc.includes('Quicksand'),
    });
  </script>
</body>
</html>`;

  const server = createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    if (reqPath === '/widget.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(widgetHtml);
      return;
    }
    const abs = resolve(buildDir, `.${reqPath}`);
    try {
      const content = readFileSync(abs);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[extname(abs)] || 'application/octet-stream' });
      res.end(content);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const userDataDir = mkdtempSync('/tmp/gptext-chrome-widget-');

  try {
    const { stdout } = await execFileAsync(
      '/usr/bin/chromium',
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-breakpad',
        `--user-data-dir=${userDataDir}`,
        '--virtual-time-budget=3000',
        '--dump-dom',
        `http://127.0.0.1:${port}/widget.html`,
      ],
      {
        env: {
          ...process.env,
          HOME: userDataDir,
          XDG_CONFIG_HOME: userDataDir,
          XDG_CACHE_HOME: userDataDir,
        },
      }
    );
    const match = stdout.match(/<pre id="w-out">([\s\S]*?)<\/pre>/);
    assert.ok(match && match[1]);
    const decoded = match[1]
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
    const report = JSON.parse(decoded);
    assert.equal(report.artifactCount, 1);
    assert.equal(report.hasDarkSvgTag, true);
    assert.equal(report.hasGridStyle, true);
    assert.equal(report.hasFlexStyle, true);
    assert.equal(report.htmlDocHasInlineFrame, true);
    assert.equal(report.htmlDocHasQuicksand, true);
  } finally {
    server.close();
    rmSync(userDataDir, { recursive: true, force: true });
  }
});

test('normalizer composites dark translucent cards, strips invisible light text, and inlines foreignObject styles', async () => {
  const contrastHtml = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body>
  <div id="turn" style="background: rgb(33, 33, 33); color: rgb(236, 236, 236);">
    <p id="plain-p" style="color: rgb(236, 236, 236);">Readable paragraph text</p>
    <div id="translucent-card" style="background: rgba(255, 255, 255, 0.12); border-radius: 10px; padding: 10px;">Dark card</div>
    <svg width="180" height="80">
      <foreignObject x="10" y="10" width="160" height="60">
        <div xmlns="http://www.w3.org/1999/xhtml" style="color: rgb(240, 240, 240); text-align: center;">Mermaid Label</div>
      </foreignObject>
    </svg>
  </div>
  <pre id="c-out"></pre>
  <script type="module">
    import { normalizeElement } from '/dist/core/normalizer.js';
    const res = await normalizeElement(document.getElementById('turn'), 'dark', 'c1');
    document.getElementById('c-out').textContent = JSON.stringify({ html: res.html });
  </script>
</body>
</html>`;

  const server = createServer((req, res) => {
    const reqPath = (req.url || '/').split('?')[0];
    if (reqPath === '/contrast.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(contrastHtml);
      return;
    }
    const abs = resolve(buildDir, `.${reqPath}`);
    try {
      const content = readFileSync(abs);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[extname(abs)] || 'application/octet-stream' });
      res.end(content);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const userDataDir = mkdtempSync('/tmp/gptext-chrome-contrast-');

  try {
    const { stdout } = await execFileAsync(
      '/usr/bin/chromium',
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-breakpad',
        `--user-data-dir=${userDataDir}`,
        '--virtual-time-budget=3000',
        '--dump-dom',
        `http://127.0.0.1:${port}/contrast.html`,
      ],
      {
        env: {
          ...process.env,
          HOME: userDataDir,
          XDG_CONFIG_HOME: userDataDir,
          XDG_CACHE_HOME: userDataDir,
        },
      }
    );
    const match = stdout.match(/<pre id="c-out">([\s\S]*?)<\/pre>/);
    assert.ok(match && match[1]);
    const decoded = match[1]
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
    const report = JSON.parse(decoded);

    // Light inline color stripped from plain <p>
    assert.equal(/id="plain-p"[^>]*color:/i.test(report.html), false);
    // Translucent dark-mode card composited over #212121 -> dark solid rgb(60, 60, 60)
    assert.match(report.html, /background(?:-color)?:\s*rgb\((5\d|6\d),\s*\1,\s*\1\)/);
    // foreignObject child keeps explicit text-align and color
    assert.match(report.html, /text-align:\s*center/);
  } finally {
    server.close();
    rmSync(userDataDir, { recursive: true, force: true });
  }
});

test('autoCaptureThread waits for lazy-loaded parts and spinners across slow/balanced/fast scroll stops', async () => {
  const contentJs = readFileSync(resolve(buildDir, 'content.js'), 'utf8');
  const overlayCss = readFileSync(resolve(buildDir, 'content/overlay.css'), 'utf8');

  const lazyChatHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    ${overlayCss}
    body { margin: 0; }
    #scroller { height: 320px; overflow-y: auto; }
    .turn { min-height: 260px; padding: 12px; }
  </style>
</head>
<body>
  <main>
    <div id="scroller">
      <div id="thread">
        <div class="turn" data-message-author-role="user" data-message-id="m1">
          <div class="whitespace-pre-wrap">Start of long thread</div>
        </div>
        <div class="turn" data-message-author-role="assistant" data-message-id="m2">
          <div class="markdown"><p>Second block already loaded.</p></div>
        </div>
        <div id="lazy-slot" class="turn" data-message-author-role="assistant" data-message-id="m3">
          <div aria-busy="true">Loading...</div>
        </div>
        <div class="turn" style="height: 280px;"></div>
      </div>
    </div>
  </main>
  <pre id="auto-out"></pre>
  <script>
    const scroller = document.getElementById('scroller');
    let hydratedMiddle = false;
    let appendedBottom = false;

    scroller.addEventListener('scroll', () => {
      if (!hydratedMiddle && scroller.scrollTop > 100) {
        hydratedMiddle = true;
        setTimeout(() => {
          const slot = document.getElementById('lazy-slot');
          slot.innerHTML = '<div class="markdown"><p>Lazy-loaded third answer hydrated after wait.</p></div>';
        }, 220);
      }
      if (!appendedBottom && scroller.scrollTop > 220) {
        appendedBottom = true;
        setTimeout(() => {
          const m4 = document.createElement('div');
          m4.className = 'turn';
          m4.setAttribute('data-message-author-role', 'assistant');
          m4.setAttribute('data-message-id', 'm4');
          m4.innerHTML = '<div class="markdown"><p>Final bottom turn appended dynamically.</p></div>';
          document.getElementById('thread').appendChild(m4);
        }, 180);
      }
    });

    window.__saved = {};
    window.__listener = null;
    window.chrome = {
      runtime: {
        id: 'test-ext-id',
        onMessage: { addListener(fn) { window.__listener = fn; } },
        sendMessage: async (msg) => ({ ok: true, data: msg.type === 'COLLECT_SANDBOX_FRAMES' ? [] : null })
      },
      storage: {
        local: {
          get: async () => ({ folio_scroll_speed: 'balanced' }),
          set: async (obj) => { Object.assign(window.__saved, obj); }
        }
      }
    };
  </script>
  <script>${contentJs.replace('if (!chatGPTAdapter.matches(window.location.href))', 'if (false)')}</script>
  <script>
    (async () => {
      const result = await new Promise((resolve) => {
        window.__listener({ type: 'AUTO_CAPTURE_THREAD', mode: 'all', speed: 'balanced' }, {}, resolve);
      });
      const entry = Object.values(window.__saved)[0];
      document.getElementById('auto-out').textContent = JSON.stringify({
        ok: result.ok,
        count: entry?.messages?.length || 0,
        ids: (entry?.messages || []).map((m) => m.id),
        texts: (entry?.messages || []).map((m) => m.textPreview),
      });
    })();
  </script>
</body>
</html>`;

  const server = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(lazyChatHtml);
  });

  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  const userDataDir = mkdtempSync('/tmp/gptext-chrome-auto-');

  try {
    const { stdout } = await execFileAsync(
      '/usr/bin/chromium',
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-breakpad',
        `--user-data-dir=${userDataDir}`,
        '--virtual-time-budget=20000',
        '--dump-dom',
        `http://127.0.0.1:${port}/`,
      ],
      {
        env: {
          ...process.env,
          HOME: userDataDir,
          XDG_CONFIG_HOME: userDataDir,
          XDG_CACHE_HOME: userDataDir,
        },
      }
    );
    const match = stdout.match(/<pre id="auto-out">([\s\S]*?)<\/pre>/);
    assert.ok(match && match[1], 'auto-capture harness must populate #auto-out');
    const decoded = match[1]
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');
    const report = JSON.parse(decoded);

    assert.equal(report.ok, true);
    assert.deepEqual(report.ids, ['m1', 'm2', 'm3', 'm4']);
    assert.match(report.texts[2], /Lazy-loaded third answer hydrated/);
    assert.match(report.texts[3], /Final bottom turn appended dynamically/);
  } finally {
    server.close();
    rmSync(userDataDir, { recursive: true, force: true });
  }
});
