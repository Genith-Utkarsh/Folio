import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const buildDir = resolve(rootDir, 'build');

/**
 * Create a clean RGBA PNG buffer programmatically (no external icon tooling needed).
 */
function createIconPng(size) {
  const width = size;
  const height = size;
  const raw = Buffer.alloc((width * 4 + 1) * height);

  const cx = width / 2;
  const cy = height / 2;
  const r = size * 0.44;

  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 4;
      const dx = Math.abs(x + 0.5 - cx);
      const dy = Math.abs(y + 0.5 - cy);
      const cornerRadius = size * 0.22;
      const innerHalf = r - cornerRadius;

      // Rounded square SDF
      const qx = Math.max(dx - innerHalf, 0);
      const qy = Math.max(dy - innerHalf, 0);
      const dist = Math.hypot(qx, qy) - cornerRadius;

      if (dist > 0.75) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }

      // Warm Crayon Sketchbook amber -> coral gradient badge
      const t = (x + y) / (width + height);
      let red = Math.round(253 - t * 20);
      let green = Math.round(224 - t * 90);
      let blue = Math.round(71 + t * 24);
      const alpha = dist > -0.25 ? Math.round(255 * Math.max(0, 0.75 - dist)) : 255;

      // Dark charcoal crayon border ring
      if (dist > -size * 0.08 && dist <= 0.75) {
        red = 51;
        green = 65;
        blue = 85;
      }

      // Draw crisp cream page/lines inside
      const nx = (x + 0.5) / width;
      const ny = (y + 0.5) / height;
      const inDoc = nx >= 0.28 && nx <= 0.72 && ny >= 0.22 && ny <= 0.78;
      const inDocCut = nx > 0.58 && ny < 0.36 && nx - 0.58 + (0.36 - ny) > 0.14;
      const inLine1 = nx >= 0.36 && nx <= 0.56 && ny >= 0.38 && ny <= 0.44;
      const inLine2 = nx >= 0.36 && nx <= 0.64 && ny >= 0.50 && ny <= 0.56;
      const inLine3 = nx >= 0.36 && nx <= 0.60 && ny >= 0.62 && ny <= 0.68;

      if (inDoc && !inDocCut) {
        if (inLine1 || inLine2 || inLine3) {
          red = 224;
          green = 122;
          blue = 95;
        } else {
          red = 255;
          green = 253;
          blue = 247;
        }
      }

      raw[px] = red;
      raw[px + 1] = green;
      raw[px + 2] = blue;
      raw[px + 3] = alpha;
    }
  }

  function crc32(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      c ^= buf[i];
      for (let k = 0; k < 8; k++) {
        c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
      }
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function copyAsset(srcRel, destRel) {
  const src = resolve(rootDir, srcRel);
  const dest = resolve(buildDir, destRel);
  if (!existsSync(src)) {
    throw new Error(`Missing asset: ${srcRel}`);
  }
  mkdirSync(dirname(dest), { recursive: true });
  cpSync(src, dest, { recursive: true });
}

function stripModuleSyntax(code) {
  return code
    .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
    .replace(/^export\s+(?=(?:async\s+)?function\b|class\b|const\b|let\b|var\b)/gm, '');
}

function buildContentBundle() {
  const parts = [
    readFileSync(resolve(buildDir, 'dist/adapters/chatgpt.js'), 'utf8'),
    readFileSync(resolve(buildDir, 'dist/core/normalizer.js'), 'utf8'),
    readFileSync(resolve(buildDir, 'dist/content/index.js'), 'utf8'),
  ].map(stripModuleSyntax);

  const bundle = `(() => {\n'use strict';\n${parts.join('\n')}\n})();\n`;
  writeFileSync(resolve(buildDir, 'content.js'), bundle, 'utf8');
}

if (existsSync(buildDir)) {
  rmSync(buildDir, { recursive: true, force: true });
}
mkdirSync(buildDir, { recursive: true });

console.log('Compiling TypeScript...');
execSync('tsc', { cwd: rootDir, stdio: 'inherit' });

console.log('Bundling content script...');
buildContentBundle();

console.log('Copying extension assets...');
copyAsset('public/manifest.json', 'manifest.json');
copyAsset('src/content/overlay.css', 'content/overlay.css');
copyAsset('src/popup/popup.html', 'popup/popup.html');
copyAsset('src/popup/popup.css', 'popup/popup.css');
copyAsset('src/studio/export.html', 'studio/export.html');
copyAsset('src/studio/studio.css', 'studio/studio.css');

const iconsDir = resolve(buildDir, 'icons');
mkdirSync(iconsDir, { recursive: true });
for (const size of [16, 48, 128]) {
  writeFileSync(resolve(iconsDir, `icon${size}.png`), createIconPng(size));
}

console.log(`Extension built successfully at: ${buildDir}`);
