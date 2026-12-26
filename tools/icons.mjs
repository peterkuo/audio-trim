// Project-specific icon artwork for audio-trim: warm pine green rounded tile
// with crisp cream audio waveform bars and ochre trimming brackets.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}

function inRoundRect(x, y, cx, cy, hw, hh, r) {
  const dx = Math.max(Math.abs(x - cx) - (hw - r), 0);
  const dy = Math.max(Math.abs(y - cy) - (hh - r), 0);
  return dx * dx + dy * dy <= r * r;
}

const BG = [0x34, 0x57, 0x47];      // #345747 pine green
const WAVE = [0xf5, 0xf3, 0xec];    // #f5f3ec warm cream
const WAVE_DIM = [0x7e, 0x99, 0x8b];// dimmed bars outside trim region
const HANDLE = [0xd9, 0x77, 0x57];  // warm terracotta trim handles

const bars = [
  { x: -0.34, h: 0.11, inside: false },
  { x: -0.24, h: 0.22, inside: true },
  { x: -0.14, h: 0.34, inside: true },
  { x: -0.04, h: 0.26, inside: true },
  { x: 0.06, h: 0.38, inside: true },
  { x: 0.16, h: 0.24, inside: true },
  { x: 0.26, h: 0.16, inside: true },
  { x: 0.36, h: 0.09, inside: false }
];

function sampleColor(u, v) {
  const cx = u - 0.5;
  const cy = v - 0.5;
  // Subtle left & right trim rails at x = -0.19 and x = 0.31? Let's frame bars 1..6 cleanly.
  const leftRail = -0.295;
  const rightRail = 0.315;
  if (Math.abs(cy) < 0.28 && (Math.abs(cx - leftRail) < 0.022 || Math.abs(cx - rightRail) < 0.022)) {
    return HANDLE;
  }
  // Small circular handle caps
  const capD1 = Math.hypot(cx - leftRail, cy - 0.28);
  const capD2 = Math.hypot(cx - leftRail, cy + 0.28);
  const capD3 = Math.hypot(cx - rightRail, cy - 0.28);
  const capD4 = Math.hypot(cx - rightRail, cy + 0.28);
  if (capD1 < 0.048 || capD2 < 0.048 || capD3 < 0.048 || capD4 < 0.048) {
    return HANDLE;
  }
  for (const bar of bars) {
    if (inRoundRect(cx, cy, bar.x, 0, 0.030, bar.h, 0.026)) {
      return bar.inside ? WAVE : WAVE_DIM;
    }
  }
  return BG;
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) {
    const rowStart = y * (n * 3 + 1) + 1;
    for (let x = 0; x < n; x++) {
      // 2x2 supersampling for crisp anti-aliased edges
      let r = 0, g = 0, b = 0;
      for (const oy of [0.25, 0.75]) {
        for (const ox of [0.25, 0.75]) {
          const c = sampleColor((x + ox) / n, (y + oy) / n);
          r += c[0]; g += c[1]; b += c[2];
        }
      }
      data[rowStart + x * 3] = r >> 2;
      data[rowStart + x * 3 + 1] = g >> 2;
      data[rowStart + x * 3 + 2] = b >> 2;
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(n), u32(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
console.log('Generated icons/app-180.png, app-192.png, app-512.png');
