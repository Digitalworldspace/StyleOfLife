// RND-20261221-3: report product photos whose short side is under 500 px.
// Google Merchant Center asks for at least 500 x 500 px from 31 Jan 2027.
// Read-only: it only downloads the first bytes of each image to read width and height.
// It never edits data and never fails (exit code is always 0), so it can run next to the build.
// Run:  node tools/check-images.mjs            (reads data/products.json)
//       node tools/check-images.mjs other.json (another product file, same shape)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIN = 500;

export function imageSize(b) {
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; // PNG
  if (b.length > 10 && b.toString('ascii', 0, 3) === 'GIF') return { w: b.readUInt16LE(6), h: b.readUInt16LE(8) };
  if (b.length > 30 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const t = b.toString('ascii', 12, 16);
    if (t === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
    if (t === 'VP8 ') return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (t === 'VP8L') { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
  }
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) { // JPEG: walk the segments to the first SOF marker
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}

async function head(url) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(url, { headers: { Range: 'bytes=0-65535' }, signal: ctl.signal });
    return Buffer.from(await r.arrayBuffer()).subarray(0, 262144);
  } finally { clearTimeout(timer); }
}

async function main() {
  const file = path.resolve(process.argv[2] || path.join(ROOT, 'data/products.json'));
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  const list = Array.isArray(data) ? data : data.products || [];
  const urls = new Map();
  for (const p of list) for (const u of [p.image, ...(p.images || [])]) if (u && /^https?:\/\//.test(u) && !urls.has(u)) urls.set(u, p.sku || p.name || '');
  const small = [], unknown = [];
  let ok = 0;
  for (const [u, sku] of urls) {
    try {
      const s = imageSize(await head(u));
      if (!s) unknown.push([sku, u]);
      else if (Math.min(s.w, s.h) < MIN) small.push([sku, `${s.w}x${s.h}`, u]);
      else ok++;
    } catch { unknown.push([sku, u]); }
  }
  console.log(`Image size check: ${urls.size} images, ${ok} at least ${MIN}px, ${small.length} smaller, ${unknown.length} not readable`);
  for (const [sku, wh, u] of small) console.log(`  SMALL ${sku} ${wh} ${u}`);
  for (const [sku, u] of unknown) console.log(`  UNREADABLE ${sku} ${u}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => console.log('Image size check skipped: ' + e.message));
