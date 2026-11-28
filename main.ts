// THE WORLD TODAY — Saturday 28 November 2026
// One-file Node 22 program (stdlib only) that draws a 1024x1024 PNG
// newspaper front page summing up the day's world news.
// Deterministic: fixed seed, no clock, no network. Two runs = same bytes.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------------------
// Pixel buffer + primitive drawing
// ---------------------------------------------------------------------------

const buf = Buffer.alloc(W * H * 4);

type RGB = [number, number, number];

const C = {
  paper: [243, 234, 214] as RGB,
  strip: [234, 223, 194] as RGB,
  ink: [22, 20, 16] as RGB,
  navy: [15, 28, 46] as RGB,
  navy2: [24, 42, 66] as RGB,
  gold: [201, 162, 39] as RGB,
  goldLight: [232, 196, 90] as RGB,
  white: [255, 253, 246] as RGB,
  cream: [250, 244, 228] as RGB,
  red: [210, 31, 38] as RGB,
  green: [18, 140, 70] as RGB,
  subhead: [216, 201, 163] as RGB,
};

function px(x: number, y: number, c: RGB): void {
  const xi = Math.round(x);
  const yi = Math.round(y);
  if (xi < 0 || yi < 0 || xi >= W || yi >= H) return;
  const o = (yi * W + xi) * 4;
  buf[o] = c[0];
  buf[o + 1] = c[1];
  buf[o + 2] = c[2];
  buf[o + 3] = 255;
}

function fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, Math.round(x));
  const y0 = Math.max(0, Math.round(y));
  const x1 = Math.min(W, Math.round(x + w));
  const y1 = Math.min(H, Math.round(y + h));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) {
      const o = (yy * W + xx) * 4;
      buf[o] = c[0];
      buf[o + 1] = c[1];
      buf[o + 2] = c[2];
      buf[o + 3] = 255;
    }
  }
}

function hline(x0: number, x1: number, y: number, c: RGB): void {
  const a = Math.min(x0, x1);
  const b = Math.max(x0, x1);
  fillRect(a, y, b - a + 1, 1, c);
}

function lerp(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function mix(c1: RGB, c2: RGB, t: number): RGB {
  return [lerp(c1[0], c2[0], t), lerp(c1[1], c2[1], t), lerp(c1[2], c2[2], t)];
}

// Vertical gradient over a rectangle.
function vgrad(x: number, y: number, w: number, h: number, stops: RGB[]): void {
  for (let yy = 0; yy < h; yy++) {
    const t = h <= 1 ? 0 : yy / (h - 1);
    const seg = t * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(seg));
    const c = mix(stops[i], stops[i + 1], seg - i);
    fillRect(x, y + yy, w, 1, c);
  }
}

function circle(cx: number, cy: number, r: number, c: RGB): void {
  const rr = Math.round(r);
  for (let dy = -rr; dy <= rr; dy++) {
    const dx = Math.floor(Math.sqrt(Math.max(0, rr * rr - dy * dy)));
    fillRect(cx - dx, cy + dy, dx * 2 + 1, 1, c);
  }
}

function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB): void {
  const rxi = Math.max(1, Math.round(rx));
  const ryi = Math.max(1, Math.round(ry));
  for (let dy = -ryi; dy <= ryi; dy++) {
    const t = 1 - (dy * dy) / (ryi * ryi);
    if (t < 0) continue;
    const dx = Math.floor(rxi * Math.sqrt(t));
    fillRect(cx - dx, cy + dy, dx * 2 + 1, 1, c);
  }
}

// Filled polygon (even-odd scanline).
function poly(points: Array<[number, number]>, c: RGB): void {
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of points) {
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  for (let y = Math.ceil(minY); y <= Math.floor(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x0, y0] = points[i];
      const [x1, y1] = points[(i + 1) % points.length];
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
        const t = (y - y0) / (y1 - y0);
        xs.push(x0 + t * (x1 - x0));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      hline(Math.round(xs[k]), Math.round(xs[k + 1]), y, c);
    }
  }
}

function tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
  poly([[x0, y0], [x1, y1], [x2, y2]], c);
}

// Thick line via Bresenham steps with square stamps.
function line(x0: number, y0: number, x1: number, y1: number, w: number, c: RGB): void {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
  const half = Math.floor(w / 2);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    fillRect(Math.round(x0 + dx * t) - half, Math.round(y0 + dy * t) - half, w, w, c);
  }
}

function strokeRect(x: number, y: number, w: number, h: number, t: number, c: RGB): void {
  fillRect(x, y, w, t, c);
  fillRect(x, y + h - t, w, t, c);
  fillRect(x, y, t, h, c);
  fillRect(x + w - t, y, t, h, c);
}

// Fixed-seed deterministic pseudo-random (LCG).
let seed = 20261128;
function rnd(): number {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed / 0x7fffffff;
}

// ---------------------------------------------------------------------------
// Hand-drawn 5x7 bitmap font (my own glyph shapes, uppercase + digits + punct)
// ---------------------------------------------------------------------------

const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  "+": ["00000", "00100", "00100", "01110", "00100", "00100", "00000"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
};

function textWidth(s: string, scale: number): number {
  if (s.length === 0) return 0;
  return s.length * 6 * scale - scale;
}

function drawText(x: number, y: number, s: string, scale: number, c: RGB): void {
  let cx = Math.round(x);
  const cy = Math.round(y);
  for (const ch of s) {
    const g = FONT[ch] || FONT[" "];
    for (let r = 0; r < 7; r++) {
      const row = g[r];
      for (let col = 0; col < 5; col++) {
        if (row[col] === "1") {
          fillRect(cx + col * scale, cy + r * scale, scale, scale, c);
        }
      }
    }
    cx += 6 * scale;
  }
}

function drawTextCentered(cx: number, y: number, s: string, scale: number, c: RGB): void {
  drawText(cx - textWidth(s, scale) / 2, y, s, scale, c);
}

// Label chip: coloured pill with text.
function chip(x: number, y: number, s: string, scale: number, bg: RGB, fg: RGB): number {
  const w = textWidth(s, scale) + 16;
  const h = 7 * scale + 6;
  fillRect(x, y, w, h, bg);
  drawText(x + 8, y + 3, s, scale, fg);
  return w;
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

function drawMasthead(): void {
  fillRect(0, 0, W, 88, C.navy);
  fillRect(0, 84, W, 4, C.gold);
  drawTextCentered(W / 2, 12, "THE WORLD TODAY", 6, C.white);
  // Small gold diamonds flanking the title.
  poly([[196, 30], [206, 22], [216, 30], [206, 38]], C.gold);
  poly([[808, 30], [818, 22], [828, 30], [818, 38]], C.gold);
  drawTextCentered(W / 2, 62, "SATURDAY 28 NOVEMBER 2026", 2, C.goldLight);
}

// Lead illustration: ONE bright point only — the fireball on the right.
// No sun anywhere. School with flagpole on the left, layered mountains.
function drawLeadArt(): void {
  const y0 = 88;
  const y1 = 318;
  vgrad(0, y0, W, y1 - y0, [[138, 42, 18], [198, 90, 30], [232, 161, 60]]);
  // Far mountains.
  poly(
    [[0, 300], [120, 215], [220, 265], [330, 200], [470, 270], [600, 215], [720, 265], [860, 205], [1024, 260], [1024, 318], [0, 318]],
    [90, 51, 64],
  );
  // Near mountains.
  poly(
    [[0, 318], [0, 285], [150, 250], [300, 290], [480, 245], [650, 295], [800, 255], [1024, 290], [1024, 318]],
    [51, 32, 42],
  );
  // Ground.
  fillRect(0, 296, W, 22, [32, 20, 15]);

  // School (left): cream walls, dark roof, windows, door.
  fillRect(60, 212, 240, 80, [234, 223, 192]);
  poly([[50, 212], [310, 212], [288, 186], [72, 186]], [58, 42, 30]);
  fillRect(60, 288, 240, 4, [58, 42, 30]);
  // Windows.
  const win: RGB = [42, 32, 24];
  for (const wx of [84, 138, 192, 246]) {
    fillRect(wx, 232, 26, 22, win);
    line(wx + 13, 232, wx + 13, 254, 2, [234, 223, 192]);
    line(wx, 243, wx + 26, 243, 2, [234, 223, 192]);
  }
  // Door.
  fillRect(168, 256, 24, 36, [58, 42, 30]);
  // Flagpole + red flag.
  fillRect(326, 150, 4, 142, [30, 24, 18]);
  tri(330, 150, 330, 172, 372, 161, C.red);

  // Scorched ground under the blast.
  ellipse(800, 302, 130, 12, [26, 15, 10]);

  // THE fireball — the single bright focus (right side).
  circle(800, 215, 100, [255, 106, 0]);
  circle(800, 215, 82, [255, 140, 26]);
  circle(800, 215, 64, [255, 166, 43]);
  circle(800, 215, 46, [255, 201, 60]);
  circle(800, 215, 30, [255, 226, 122]);
  circle(800, 215, 16, [255, 246, 200]);
  // Flame tongues (kept below the masthead edge, y >= 100).
  tri(760, 142, 782, 104, 800, 144, [255, 166, 43]);
  tri(806, 132, 828, 102, 846, 134, [255, 140, 26]);
  tri(838, 158, 872, 118, 880, 162, [255, 201, 60]);

  // Layered smoke rising from the fireball (kept below the masthead edge).
  ellipse(752, 128, 56, 26, [74, 63, 56]);
  ellipse(826, 118, 62, 26, [93, 76, 66]);
  ellipse(892, 132, 46, 22, [61, 51, 46]);
  ellipse(716, 158, 40, 18, [110, 90, 78]);
  ellipse(862, 162, 36, 16, [74, 63, 56]);
  ellipse(800, 112, 40, 18, [61, 51, 46]);

  // Debris sparks (deterministic).
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2;
    const d = 105 + rnd() * 55;
    const dx = Math.round(800 + Math.cos(a) * d);
    const dy = Math.round(215 + Math.sin(a) * d * 0.7);
    fillRect(dx, dy, 3, 3, [40, 26, 18]);
  }
}

function drawLead(): void {
  drawLeadArt();
  // Headline band.
  fillRect(0, 318, W, 134, [23, 17, 13]);
  fillRect(0, 318, W, 3, C.gold);
  fillRect(0, 449, W, 3, C.gold);
  chip(24, 328, "AFGHANISTAN", 2, C.gold, [23, 17, 13]);
  drawText(24, 354, "BLAST BESIDE AFGHAN SCHOOL", 5, C.white);
  drawText(24, 394, "KILLS 7 PUPILS", 5, C.white);
  drawText(24, 430, "EXPLOSIVES DEPOT BLAST IN KUNAR INJURES NEARLY 100", 2, C.subhead);
}

// ---------------------------------------------------------------------------
// 2x2 story panels
// ---------------------------------------------------------------------------

function panelBase(px: number, py: number): void {
  fillRect(px, py, 500, 160, C.white);
  strokeRect(px, py, 500, 160, 2, C.ink);
}

function panelText(px: number, py: number, label: string, chipBg: RGB, chipFg: RGB, l1: string, l2: string): void {
  chip(px + 12, py + 102, label, 2, chipBg, chipFg);
  drawText(px + 12, py + 124, l1, 2, C.ink);
  drawText(px + 12, py + 140, l2, 2, C.ink);
}

// Panel 2: record drone night — dark sky, crescent moon, drones, tracers.
function panelDrone(px: number, py: number): void {
  panelBase(px, py);
  const ax = px + 2;
  const ay = py + 2;
  vgrad(ax, ay, 496, 96, [[10, 15, 36], [34, 49, 92]]);
  // Stars.
  for (let i = 0; i < 26; i++) {
    const sx = ax + Math.round(rnd() * 490);
    const sy = ay + Math.round(rnd() * 70);
    fillRect(sx, sy, 2, 2, i % 4 === 0 ? [255, 210, 122] : [240, 240, 255]);
  }
  // Crescent moon.
  circle(px + 430, py + 36, 15, [244, 234, 208]);
  circle(px + 437, py + 32, 13, [26, 39, 72]);
  // Drones: small dark bodies with red lights.
  const drones: Array<[number, number]> = [[120, 40], [210, 58], [300, 34], [370, 62], [160, 72]];
  for (const [dx, dy] of drones) {
    fillRect(px + dx - 8, py + dy - 2, 16, 4, [5, 7, 15]);
    fillRect(px + dx - 2, py + dy - 6, 4, 12, [5, 7, 15]);
    circle(px + dx, py + dy, 2, C.red);
  }
  // Tracer lines.
  line(px + 60, py + 88, px + 150, py + 44, 2, [255, 210, 122]);
  line(px + 250, py + 90, px + 330, py + 40, 2, [255, 210, 122]);
  // City silhouette.
  poly(
    [[ax, ay + 98], [ax, ay + 78], [ax + 60, ay + 78], [ax + 60, ay + 66], [ax + 90, ay + 66], [ax + 90, ay + 82], [ax + 160, ay + 82], [ax + 160, ay + 60], [ax + 190, ay + 60], [ax + 190, ay + 82], [ax + 260, ay + 82], [ax + 260, ay + 70], [ax + 300, ay + 70], [ax + 300, ay + 84], [ax + 380, ay + 84], [ax + 380, ay + 62], [ax + 420, ay + 62], [ax + 420, ay + 80], [ax + 496, ay + 80], [ax + 496, ay + 98]],
    [5, 7, 15],
  );
  for (let i = 0; i < 14; i++) {
    const wx = ax + 10 + Math.round(rnd() * 470);
    const wy = ay + 66 + Math.round(rnd() * 24);
    fillRect(wx, wy, 2, 2, [255, 210, 122]);
  }
  panelText(px, py, "RUSSIA - UKRAINE", C.navy, C.white, "RECORD DRONE NIGHT", "OVER RUSSIA");
}

// Panel 3: Houthi missile downed over Riyadh — dusk city, interceptor burst.
function panelRiyadh(px: number, py: number): void {
  panelBase(px, py);
  const ax = px + 2;
  const ay = py + 2;
  vgrad(ax, ay, 496, 96, [[46, 24, 64], [179, 74, 36], [224, 138, 53]]);
  // Skyline with one tall tower (spire + arch opening).
  fillRect(ax, ay + 62, 496, 36, [28, 16, 32]);
  fillRect(ax + 40, ay + 44, 34, 54, [28, 16, 32]);
  fillRect(ax + 110, ay + 52, 44, 46, [28, 16, 32]);
  fillRect(ax + 300, ay + 40, 40, 58, [28, 16, 32]);
  fillRect(ax + 380, ay + 56, 54, 42, [28, 16, 32]);
  // Tall tower with spire.
  fillRect(ax + 205, ay + 22, 26, 76, [28, 16, 32]);
  tri(ax + 212, ay + 22, ax + 224, ay + 22, ax + 218, ay + 8, [28, 16, 32]);
  // Arch opening near tower top.
  fillRect(ax + 214, ay + 34, 8, 14, [224, 138, 53]);
  // Lit windows.
  for (let i = 0; i < 16; i++) {
    const wx = ax + 8 + Math.round(rnd() * 480);
    const wy = ay + 58 + Math.round(rnd() * 30);
    fillRect(wx, wy, 2, 3, [255, 210, 122]);
  }
  // Interceptor streak + burst: an irregular explosion cloud, NOT a sun disc.
  line(px + 120, py + 92, px + 300, py + 42, 3, [255, 246, 200]);
  circle(px + 300, py + 40, 17, [255, 140, 26]);
  circle(px + 312, py + 32, 12, [255, 166, 43]);
  circle(px + 288, py + 48, 11, [255, 166, 43]);
  circle(px + 300, py + 40, 9, [255, 201, 60]);
  circle(px + 308, py + 36, 5, [255, 246, 200]);
  ellipse(px + 332, py + 28, 24, 9, [120, 96, 84]);
  ellipse(px + 272, py + 30, 18, 8, [96, 78, 68]);
  fillRect(px + 326, py + 52, 4, 4, [255, 201, 60]);
  fillRect(px + 274, py + 56, 3, 3, [255, 166, 43]);
  panelText(px, py, "SAUDI ARABIA", [74, 32, 84], C.white, "HOUTHI MISSILE DOWNED", "OVER RIYADH");
}

// Panel 4: Gaza clinic — BIG bright white clinic, LARGE red cross, rubble.
function panelGaza(px: number, py: number): void {
  panelBase(px, py);
  const ax = px + 2;
  const ay = py + 2;
  // Warm contrasting sky.
  vgrad(ax, ay, 496, 96, [[246, 207, 143], [227, 154, 78]]);
  // BIG clinic: fills most of the panel width, bright white walls.
  const cx0 = ax + 58;
  const cw = 380;
  const cy0 = ay + 14;
  const ch = 82;
  fillRect(cx0, cy0, cw, ch, [255, 253, 246]);
  strokeRect(cx0, cy0, cw, ch, 3, [60, 48, 38]);
  // Roof slab + flag pole with red-cross flag (larger, clearly visible).
  fillRect(cx0 - 6, cy0 - 4, cw + 12, 8, [120, 108, 92]);
  fillRect(cx0 + cw - 34, cy0 - 32, 3, 28, [60, 48, 38]);
  fillRect(cx0 + cw - 31, cy0 - 32, 36, 22, [255, 253, 246]);
  fillRect(cx0 + cw - 25, cy0 - 29, 5, 16, C.red);
  fillRect(cx0 + cw - 20, cy0 - 24, 14, 5, C.red);
  // LARGE red cross on the clinic front (the dominant mark).
  const crossX = cx0 + 150;
  const crossY = cy0 + 16;
  fillRect(crossX - 11, crossY, 22, 54, C.red);
  fillRect(crossX - 27, crossY + 16, 54, 22, C.red);
  // Windows (dark, high contrast) and door.
  fillRect(cx0 + 24, cy0 + 26, 34, 26, [30, 46, 66]);
  fillRect(cx0 + 80, cy0 + 26, 34, 26, [30, 46, 66]);
  fillRect(cx0 + 252, cy0 + 26, 34, 26, [30, 46, 66]);
  fillRect(cx0 + 310, cy0 + 26, 34, 26, [30, 46, 66]);
  fillRect(cx0 + 196, cy0 + 52, 30, 30, [40, 30, 22]);
  // Cracks on the wall.
  line(cx0 + 70, cy0 + 10, cx0 + 82, cy0 + 30, 2, [90, 78, 64]);
  line(cx0 + 82, cy0 + 30, cx0 + 74, cy0 + 48, 2, [90, 78, 64]);
  line(cx0 + 330, cy0 + 8, cx0 + 322, cy0 + 26, 2, [90, 78, 64]);
  // Rubble in front of the clinic (clear broken slabs).
  poly([[ax + 30, ay + 96], [ax + 90, ay + 78], [ax + 150, ay + 96]], [150, 138, 122]);
  poly([[ax + 120, ay + 96], [ax + 190, ay + 80], [ax + 250, ay + 96]], [120, 110, 96]);
  poly([[ax + 330, ay + 96], [ax + 400, ay + 76], [ax + 466, ay + 96]], [150, 138, 122]);
  fillRect(ax + 60, ay + 88, 10, 8, [90, 82, 70]);
  fillRect(ax + 420, ay + 86, 12, 10, [90, 82, 70]);
  panelText(px, py, "GAZA", C.red, C.white, "ISRAELI STRIKE KILLS 2", "MSF STAFF IN GAZA");
}

// Panel 5: Victoria election — ballot box, ballot paper, big green tick.
function panelVictoria(px: number, py: number): void {
  panelBase(px, py);
  const ax = px + 2;
  const ay = py + 2;
  vgrad(ax, ay, 496, 96, [[168, 200, 222], [230, 238, 242]]);
  // Small flags behind.
  fillRect(ax + 60, ay + 18, 4, 60, [60, 48, 38]);
  tri(ax + 64, ay + 18, ax + 64, ay + 34, ax + 96, ay + 26, [28, 60, 140]);
  fillRect(ax + 420, ay + 18, 4, 60, [60, 48, 38]);
  tri(ax + 424, ay + 18, ax + 424, ay + 34, ax + 456, ay + 26, [28, 60, 140]);
  // Ballot box (navy, centre-left).
  fillRect(ax + 150, ay + 52, 150, 44, [28, 47, 74]);
  fillRect(ax + 142, ay + 44, 166, 10, [20, 34, 56]);
  fillRect(ax + 200, ay + 46, 50, 4, [10, 16, 28]);
  drawText(ax + 178, ay + 68, "VOTE", 3, C.white);
  // Ballot paper rising from the slot, with a big green tick.
  fillRect(ax + 205, ay + 8, 64, 40, [255, 253, 246]);
  strokeRect(ax + 205, ay + 8, 64, 40, 2, [60, 48, 38]);
  line(ax + 212, ay + 16, ax + 236, ay + 16, 2, [120, 110, 96]);
  line(ax + 212, ay + 22, ax + 236, ay + 22, 2, [120, 110, 96]);
  // Big green checkmark.
  line(ax + 214, ay + 34, ax + 226, ay + 44, 5, C.green);
  line(ax + 226, ay + 44, ax + 258, ay + 20, 5, C.green);
  // Ground line.
  fillRect(ax, ay + 94, 496, 2, [120, 110, 96]);
  panelText(px, py, "AUSTRALIA", [18, 110, 60], C.white, "LIBERALS END 12 YEARS", "OF LABOR IN VICTORIA");
}

// ---------------------------------------------------------------------------
// IN BRIEF strip + market ticker
// ---------------------------------------------------------------------------

function drawBrief(): void {
  fillRect(0, 792, W, 154, C.strip);
  chip(16, 796, "IN BRIEF", 2, C.navy, C.white);
  const left: Array<[string, string]> = [
    ["TAIWAN VOTES AS CHINA SENDS", "33 JETS AND 8 WARSHIPS"],
    ["SPAIN VOTES SUNDAY;", "CONSERVATIVES LEAD POLLS"],
    ["GERMANY PASSES 556 BN EURO", "2027 BUDGET, 12 BN FOR UKRAINE"],
    ["KENYA: CULT LEADER MACKENZIE", "GUILTY OVER 123 DEATHS"],
  ];
  const right: Array<[string, string]> = [
    ["PERU MILITARY HELICOPTER", "CRASH KILLS 8"],
    ["US DISABLES PACIFIC ARCHER", "IN GULF OF OMAN"],
    ["UGANDA STARTS FIRST AFRICA", "MRNA EBOLA VACCINE TRIAL"],
    ["KYIV OFFERS BLACK SEA", "CEASEFIRE"],
  ];
  const rows = [822, 853, 884, 915];
  for (let i = 0; i < 4; i++) {
    fillRect(16, rows[i] + 4, 6, 6, C.gold);
    drawText(30, rows[i], left[i][0], 2, C.ink);
    drawText(30, rows[i] + 15, left[i][1], 2, C.ink);
    fillRect(528, rows[i] + 4, 6, 6, C.gold);
    drawText(542, rows[i], right[i][0], 2, C.ink);
    drawText(542, rows[i] + 15, right[i][1], 2, C.ink);
  }
}

function drawTicker(): void {
  fillRect(0, 946, W, 4, C.gold);
  fillRect(0, 950, W, 74, C.navy);
  const y = 977;
  const green: RGB = [74, 222, 128];
  // Total width: MARKETS(123) + gap 24 + tri 14 + gap 8 + S&P(231) + gap 24 + tri 14 + gap 8 + NASDAQ(213) = 659
  let x = Math.round((W - 659) / 2);
  drawText(x, y, "MARKETS", 3, C.goldLight);
  x += textWidth("MARKETS", 3) + 24;
  tri(x, y + 18, x + 7, y + 3, x + 14, y + 18, green);
  x += 14 + 8;
  drawText(x, y, "S&P 500 +1.6%", 3, green);
  x += textWidth("S&P 500 +1.6%", 3) + 24;
  tri(x, y + 18, x + 7, y + 3, x + 14, y + 18, green);
  x += 14 + 8;
  drawText(x, y, "NASDAQ +2.3%", 3, green);
}

// ---------------------------------------------------------------------------
// PNG encoding (zlib, filter 0, CRC32)
// ---------------------------------------------------------------------------

const CRC_TABLE: number[] = (() => {
  const t: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t.push(c >>> 0);
  }
  return t;
})();

function crc32(b: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) {
    c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 4, "ascii");
  data.copy(out, 8);
  const crc = crc32(Buffer.concat([Buffer.from(type, "ascii"), data]));
  out.writeUInt32BE(crc, 8 + data.length);
  return out;
}

function writePNG(outPath: string): void {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc(H * (1 + W * 4));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 4)] = 0; // filter: none
    buf.copy(raw, y * (1 + W * 4) + 1, y * W * 4, (y + 1) * W * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });

  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, png);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main(): void {
  fillRect(0, 0, W, H, C.paper);
  drawMasthead();
  drawLead();
  panelDrone(8, 460);
  panelRiyadh(516, 460);
  panelGaza(8, 628);
  panelVictoria(516, 628);
  drawBrief();
  drawTicker();
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  writePNG(path.join(outDir, "entry.png"));
}

main();
