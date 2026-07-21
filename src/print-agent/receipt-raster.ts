import { createCanvas, GlobalFonts, type SKRSContext2D } from '@napi-rs/canvas';
import * as fs from 'fs';
import { PrintOp } from '../printer/receipt-format';

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

/** 58mm printer printable area, in dots (must be a multiple of 8). */
const WIDTH_DOTS = 384;
const MARGIN = 8;
const FONT_SIZE = 22;
const LINE_HEIGHT = 30;
/** Rows per GS v 0 command — keep bands small so low-RAM printers cope. */
const BAND_ROWS = 128;
const FONT_LAO = 'ReceiptLao';
const FONT_LATIN = 'ReceiptLatin';
// Lao first so its glyphs win; Latin (Noto Sans) covers digits + ASCII, which
// Noto Sans Lao lacks. Per-glyph fallback walks this list in order.
const FONT_STACK = `"${FONT_LAO}", "${FONT_LATIN}"`;

// [family, path] — both weights share a family name; the bold file serves `bold`.
const FONT_CANDIDATES: [string, string][] = [
  [FONT_LAO, '/usr/share/fonts/truetype/noto/NotoSansLao-Regular.ttf'],
  [FONT_LAO, '/usr/share/fonts/truetype/noto/NotoSansLao-Bold.ttf'],
  [FONT_LATIN, '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf'],
  [FONT_LATIN, '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf'],
];

/** Font stack for anything rendered to a printer bitmap (Lao + Latin). */
export const RECEIPT_FONT_STACK = FONT_STACK;

let fontsReady = false;
export function ensureFonts(): void {
  if (fontsReady) return;
  for (const [family, path] of FONT_CANDIDATES) {
    if (fs.existsSync(path)) {
      GlobalFonts.registerFromPath(path, family);
    }
  }
  fontsReady = true;
}

interface Line {
  text: string;
  align: 'lt' | 'ct' | 'rt';
  bold: boolean;
}

/** Flatten the align/style/text op stream into concrete lines with state. */
function toLines(ops: PrintOp[]): Line[] {
  const lines: Line[] = [];
  let align: Line['align'] = 'lt';
  let bold = false;
  for (const op of ops) {
    if (op.cmd === 'align') align = op.value;
    else if (op.cmd === 'style') bold = op.value === 'b';
    else if (op.cmd === 'text') lines.push({ text: op.value, align, bold });
  }
  return lines;
}

const isDivider = (s: string) => /^-+$/.test(s.trim()) && s.trim().length >= 8;

function drawLine(ctx: SKRSContext2D, line: Line, y: number): void {
  ctx.font = `${line.bold ? 'bold ' : ''}${FONT_SIZE}px ${FONT_STACK}`;

  if (isDivider(line.text)) {
    const ly = Math.round(y);
    ctx.fillRect(MARGIN, ly, WIDTH_DOTS - MARGIN * 2, 1);
    return;
  }

  if (line.align === 'ct') {
    ctx.textAlign = 'center';
    ctx.fillText(line.text.trim(), WIDTH_DOTS / 2, y);
    return;
  }

  // Left-aligned: a run of 2+ interior spaces marks a right-hugging column
  // (this is how `twoCol` lays out label/amount rows).
  const leadingMatch = line.text.match(/^\s*/);
  const leading = leadingMatch ? leadingMatch[0].length : 0;
  const body = line.text.slice(leading);
  const segs = body.split(/\s{2,}/);

  if (segs.length >= 2 && segs[segs.length - 1]) {
    const right = segs[segs.length - 1];
    const left = segs.slice(0, -1).join(' ');
    ctx.textAlign = 'left';
    ctx.fillText(left, MARGIN, y);
    ctx.textAlign = 'right';
    ctx.fillText(right, WIDTH_DOTS - MARGIN, y);
    return;
  }

  // Plain left line; preserve any leading indent.
  ctx.textAlign = 'left';
  const indent = leading ? ctx.measureText(' '.repeat(leading)).width : 0;
  ctx.fillText(body, MARGIN + indent, y);
}

/** Render the receipt ops to a monochrome canvas at the printer's width. */
function renderCanvas(ops: PrintOp[]) {
  ensureFonts();
  const lines = toLines(ops);
  const height = MARGIN * 2 + lines.length * LINE_HEIGHT;

  const canvas = createCanvas(WIDTH_DOTS, height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, WIDTH_DOTS, height);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'middle';

  let y = MARGIN + LINE_HEIGHT / 2;
  for (const line of lines) {
    drawLine(ctx, line, y);
    y += LINE_HEIGHT;
  }
  return canvas;
}

/**
 * Pack a band of pixels into 1-bit-per-pixel rows, MSB first, where a set bit
 * means ink. This is the ESC/POS convention; TSPL wants it inverted (see
 * receipt-tspl.ts).
 */
function packBand(
  ctx: SKRSContext2D,
  top: number,
  rows: number,
  width = WIDTH_DOTS,
): Buffer {
  const bytesPerRow = width / 8;
  const img = ctx.getImageData(0, top, width, rows);
  const raster = Buffer.alloc(bytesPerRow * rows, 0);

  for (let yy = 0; yy < rows; yy++) {
    for (let xx = 0; xx < width; xx++) {
      const idx = (yy * width + xx) * 4;
      // Treat near-black (with alpha) pixels as ink.
      const lum = (img.data[idx] + img.data[idx + 1] + img.data[idx + 2]) / 3;
      const alpha = img.data[idx + 3];
      if (alpha > 128 && lum < 128) {
        raster[yy * bytesPerRow + (xx >> 3)] |= 0x80 >> (xx & 7);
      }
    }
  }
  return raster;
}

/** A whole receipt as a 1bpp bitmap; set bit = ink. */
export interface MonoBitmap {
  widthDots: number;
  bytesPerRow: number;
  height: number;
  bits: Buffer;
}

/**
 * Pack any canvas into a 1bpp bitmap. Width must be a multiple of 8, since each
 * output byte carries 8 horizontal pixels.
 */
export function canvasToMono(canvas: {
  width: number;
  height: number;
  getContext(t: '2d'): SKRSContext2D;
}): MonoBitmap {
  if (canvas.width % 8 !== 0) {
    throw new Error(`bitmap width must be a multiple of 8, got ${canvas.width}`);
  }
  return {
    widthDots: canvas.width,
    bytesPerRow: canvas.width / 8,
    height: canvas.height,
    bits: packBand(canvas.getContext('2d'), 0, canvas.height, canvas.width),
  };
}

/** Render the receipt to a single 1bpp bitmap, for any printer language. */
export function opsToMono(ops: PrintOp[]): MonoBitmap {
  return canvasToMono(renderCanvas(ops));
}

/** Pack a full-width pixel band into GS v 0 raster bytes. */
function bandToRaster(
  ctx: SKRSContext2D,
  top: number,
  rows: number,
): Buffer {
  const bytesPerRow = WIDTH_DOTS / 8;
  const raster = packBand(ctx, top, rows);

  const header = Buffer.from([
    GS, 0x76, 0x30, 0x00,
    bytesPerRow & 0xff, (bytesPerRow >> 8) & 0xff,
    rows & 0xff, (rows >> 8) & 0xff,
  ]);
  return Buffer.concat([header, raster]);
}

/**
 * Render the receipt ops to an ESC/POS byte stream that prints the whole
 * receipt as a raster image. This is the only reliable way to print Lao on
 * thermal printers, which have no Lao codepage. Ends with feed, cut, and a
 * cash-drawer kick — matching {@link opsToEscPos}.
 */
export function opsToRaster(ops: PrintOp[]): Buffer {
  const canvas = renderCanvas(ops);
  const ctx = canvas.getContext('2d');

  const bands: Buffer[] = [Buffer.from([ESC, 0x40])]; // ESC @ — initialize
  for (let top = 0; top < canvas.height; top += BAND_ROWS) {
    const rows = Math.min(BAND_ROWS, canvas.height - top);
    bands.push(bandToRaster(ctx, top, rows));
  }
  bands.push(Buffer.from([LF, LF, LF])); // feed before cut
  bands.push(Buffer.from([GS, 0x56, 0x00])); // GS V 0 — full cut
  bands.push(Buffer.from([ESC, 0x70, 0x00, 0x19, 0xfa])); // drawer kick

  return Buffer.concat(bands);
}

/** Render to a PNG buffer — handy for previewing the receipt off-printer. */
export function opsToPng(ops: PrintOp[]): Buffer {
  return renderCanvas(ops).toBuffer('image/png');
}
