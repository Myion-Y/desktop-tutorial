import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function makeCrcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
}

const CRC_TABLE = makeCrcTable();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendPixel(buf, idx, r, g, b, a) {
  if (a <= 0) return;
  const alpha = Math.min(1, a / 255);
  const inv = 1 - alpha;
  buf[idx] = Math.round(r * alpha + buf[idx] * inv);
  buf[idx + 1] = Math.round(g * alpha + buf[idx + 1] * inv);
  buf[idx + 2] = Math.round(b * alpha + buf[idx + 2] * inv);
  buf[idx + 3] = Math.min(255, Math.round(a + buf[idx + 3] * inv));
}

function sdRoundedBox(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - r;
}

function renderMemoIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const scale = size / 512;
  const pad = maskable ? 76 * scale : 36 * scale;
  const cardX0 = pad;
  const cardY0 = pad;
  const cardX1 = size - pad;
  const cardY1 = size - pad;
  const cx = (cardX0 + cardX1) / 2;
  const cy = (cardY0 + cardY1) / 2;
  const hw = (cardX1 - cardX0) / 2;
  const hh = (cardY1 - cardY0) / 2;
  const radius = (maskable ? 56 : 74) * scale;
  const foldSize = (maskable ? 74 : 96) * scale;
  const foldStartX = cardX1 - foldSize;
  const foldStartY = cardY1 - foldSize;

  // Maskable background fill
  if (maskable) {
    for (let i = 0; i < size * size; i++) {
      const idx = i * 4;
      buf[idx] = 247;
      buf[idx + 1] = 233;
      buf[idx + 2] = 179;
      buf[idx + 3] = 255;
    }
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const idx = (y * size + x) * 4;

      // Soft drop shadow
      if (!maskable) {
        const dShadow = sdRoundedBox(px, py - 8 * scale, cx, cy, hw, hh, radius);
        if (dShadow < 18 * scale) {
          const shadowCov = Math.max(0, 1 - Math.max(0, dShadow) / (18 * scale));
          blendPixel(buf, idx, 32, 26, 12, Math.round(42 * shadowCov * shadowCov));
        }
      }

      const dCard = sdRoundedBox(px, py, cx, cy, hw, hh, radius);
      const cutDiag = (px - foldStartX) + (py - foldStartY) - foldSize;

      // Main card body (cut bottom-right triangle for folded corner)
      const effectiveDist = Math.max(dCard, cutDiag);
      if (effectiveDist < 1.0) {
        const cov = Math.min(1, Math.max(0, 0.7 - effectiveDist));
        // Subtle warm butter gradient top->bottom
        const t = Math.min(1, Math.max(0, (py - cardY0) / (cardY1 - cardY0)));
        let r = Math.round(255 - t * 6);
        let g = Math.round(234 - t * 24);
        let b = Math.round(138 - t * 32);

        // Top sticky strip accent
        if (py < cardY0 + (cardY1 - cardY0) * 0.19) {
          r = 244;
          g = 197;
          b = 66;
        }

        // Ink memo lines (3 neat rounded lines)
        const lineLeft = cardX0 + hw * 0.34;
        const lineRight1 = cardX1 - hw * 0.34;
        const lineRight2 = cardX1 - hw * 0.44;
        const lineRight3 = cardX1 - hw * 0.68;
        const lineThick = 15 * scale;
        const lines = [
          [cardY0 + hh * 0.76, lineLeft, lineRight1],
          [cardY0 + hh * 1.06, lineLeft, lineRight2],
          [cardY0 + hh * 1.36, lineLeft, lineRight3],
        ];
        for (const [ly, lx0, lx1] of lines) {
          const lcx = (lx0 + lx1) / 2;
          const lhw = (lx1 - lx0) / 2;
          const dLine = sdRoundedBox(px, py, lcx, ly, lhw, lineThick, lineThick);
          if (dLine < 0.8) {
            const lcov = Math.min(1, Math.max(0, 0.6 - dLine));
            r = Math.round(r * (1 - lcov) + 52 * lcov);
            g = Math.round(g * (1 - lcov) + 46 * lcov);
            b = Math.round(b * (1 - lcov) + 33 * lcov);
          }
        }

        blendPixel(buf, idx, r, g, b, Math.round(255 * cov));
      }

      // Folded corner flap inside the cut area
      if (px >= foldStartX && py >= foldStartY && cutDiag >= -1.0 && cutDiag <= foldSize && dCard < 1.0) {
        const dFlap = sdRoundedBox(
          px,
          py,
          foldStartX + foldSize * 0.38,
          foldStartY + foldSize * 0.38,
          foldSize * 0.38,
          foldSize * 0.38,
          12 * scale,
        );
        const insideFlap = px <= cardX1 && py <= cardY1 && (px - foldStartX) + (py - foldStartY) <= foldSize + 1.5;
        if (insideFlap && dFlap < 1.2) {
          // Only draw the upper-left triangle flap
          const tri = (px - foldStartX) + (py - foldStartY) - foldSize;
          if (tri <= 1.0) {
            const cov = Math.min(1, Math.max(0, 0.7 - Math.max(dFlap, tri)));
            blendPixel(buf, idx, 232, 180, 48, Math.round(255 * cov));
          }
        }
      }
    }
  }

  return encodePng(size, size, buf);
}

const publicIconsDir = path.join(rootDir, 'public', 'icons');
const resourcesDir = path.join(rootDir, 'resources');
fs.mkdirSync(publicIconsDir, { recursive: true });
fs.mkdirSync(resourcesDir, { recursive: true });

fs.writeFileSync(path.join(publicIconsDir, 'icon-192.png'), renderMemoIcon(192, false));
fs.writeFileSync(path.join(publicIconsDir, 'icon-512.png'), renderMemoIcon(512, false));
fs.writeFileSync(path.join(publicIconsDir, 'icon-maskable-512.png'), renderMemoIcon(512, true));
fs.writeFileSync(path.join(resourcesDir, 'icon.png'), renderMemoIcon(256, false));
fs.writeFileSync(path.join(resourcesDir, 'tray-icon.png'), renderMemoIcon(32, false));

console.log('Generated DesktopMemo icons in public/icons and resources.');
