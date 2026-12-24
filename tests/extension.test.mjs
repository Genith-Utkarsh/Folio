import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const buildDir = resolve(rootDir, 'build');

test('manifest.json is valid MV3 and all referenced assets exist', () => {
  const manifestPath = resolve(buildDir, 'manifest.json');
  assert.equal(existsSync(manifestPath), true, 'build/manifest.json must exist');

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.match(manifest.name, /^Folio\b/);
  assert.ok(manifest.background?.service_worker);
  assert.equal(
    existsSync(resolve(buildDir, manifest.background.service_worker)),
    true,
    'service worker must exist'
  );

  assert.ok(manifest.action?.default_popup);
  assert.equal(
    existsSync(resolve(buildDir, manifest.action.default_popup)),
    true,
    'popup html must exist'
  );

  for (const iconPath of Object.values(manifest.icons || {})) {
    const abs = resolve(buildDir, iconPath);
    assert.equal(existsSync(abs), true, `icon ${iconPath} must exist`);
    const bytes = readFileSync(abs);
    assert.deepEqual(
      Array.from(bytes.subarray(0, 4)),
      [0x89, 0x50, 0x4e, 0x47],
      `${iconPath} must be a valid PNG`
    );
  }

  for (const cs of manifest.content_scripts || []) {
    for (const js of cs.js || []) {
      assert.equal(existsSync(resolve(buildDir, js)), true, `content script ${js} must exist`);
    }
    for (const css of cs.css || []) {
      assert.equal(existsSync(resolve(buildDir, css)), true, `content css ${css} must exist`);
    }
  }

  assert.equal(existsSync(resolve(buildDir, 'studio/export.html')), true);
  assert.equal(existsSync(resolve(buildDir, 'dist/studio/studio.js')), true);
  assert.equal(existsSync(resolve(buildDir, 'content.js')), true);
  assert.equal(existsSync(resolve(buildDir, 'dist/popup/popup.js')), true);

  const contentBundle = readFileSync(resolve(buildDir, 'content.js'), 'utf8');
  assert.equal(/^\s*(import|export)\s/m.test(contentBundle), false, 'content.js must be self-contained');
  assert.match(contentBundle, /SCROLL_PRESETS/);
  assert.match(contentBundle, /waitForContentToSettle/);
  assert.match(contentBundle, /saveAndOpenStudio/);
  assert.match(contentBundle, /Folio was reloaded/);

  const swJs = readFileSync(resolve(buildDir, 'dist/background/service-worker.js'), 'utf8');
  assert.match(swJs, /SAVE_AND_OPEN_STUDIO/);

  const popupJs = readFileSync(resolve(buildDir, 'dist/popup/popup.js'), 'utf8');
  assert.match(popupJs, /data-speed="slow"/);
  assert.match(popupJs, /data-speed="balanced"/);
  assert.match(popupJs, /data-speed="fast"/);
});

test('html exporter helpers escape HTML, slugify filenames, and include print CSS', async () => {
  const { escapeHtml, slugifyFilename, buildDocumentCss } = await import(
    '../build/dist/exporters/html.js'
  );

  assert.equal(escapeHtml('<script>"test" & \'x\'</script>'), '&lt;script&gt;&quot;test&quot; &amp; &#39;x&#39;&lt;/script&gt;');
  assert.equal(slugifyFilename('Blockchain Consensus: BFT & PoS!'), 'blockchain-consensus-bft-pos');
  assert.equal(slugifyFilename('   '), 'chatgpt-notes');

  const css = buildDocumentCss('data:font/woff2;base64,AAAA');
  assert.match(css, /@media print/);
  assert.match(css, /break-inside:\s*avoid/);
  assert.match(css, /data-theme="crayon-cream"/);
  assert.match(css, /data-theme="crayon-mint"/);
  assert.match(css, /data-theme="crayon-lavender"/);
  assert.match(css, /data-theme="crayon-peach"/);
  assert.match(css, /data-theme="crayon-chalk"/);
  assert.match(css, /--btn-active-text/);
  assert.match(css, /--btn-hover-text/);
  assert.match(css, /CrayonCustomFont/);
});

test('ChatGPTAdapter matches chatgpt domains only', async () => {
  const { ChatGPTAdapter } = await import('../build/dist/adapters/chatgpt.js');
  const adapter = new ChatGPTAdapter();

  assert.equal(adapter.matches('https://chatgpt.com/c/123'), true);
  assert.equal(adapter.matches('https://chat.openai.com/c/123'), true);
  assert.equal(adapter.matches('https://claude.ai/chat/123'), false);
  assert.equal(adapter.matches('not-a-url'), false);
});
