import { createCanvas } from '@napi-rs/canvas';
import { money, STORE } from '../printer/receipt-format';
import { canvasToMono, ensureFonts, RECEIPT_FONT_STACK } from './receipt-raster';
import { invert } from './receipt-tspl';

/**
 * TSPL encoder for the 50x30mm price/barcode sticker.
 *
 * The price line goes through the canvas (the default currency is `ກີບ`, and
 * label printers have no Lao font), while the barcode uses the printer's native
 * BARCODE command — scanners read printer-drawn bars far more reliably than a
 * rasterised image, since the bar widths land exactly on dot boundaries.
 */

/** Label printers here are 203 dpi: 8 dots per mm. */
const DOTS_PER_MM = 8;
/**
 * Physical label size. Everything is centred within this, so a mismatch with
 * the real stock shifts the whole layout sideways — measure the label rather
 * than trusting the box it came in. Override with PRINT_AGENT_LABEL_WIDTH_MM /
 * PRINT_AGENT_LABEL_HEIGHT_MM.
 */
const LABEL_WIDTH_MM = Number(process.env.PRINT_AGENT_LABEL_WIDTH_MM ?? 45);
const LABEL_HEIGHT_MM = Number(process.env.PRINT_AGENT_LABEL_HEIGHT_MM ?? 30);
/** Bitmap width must be a multiple of 8 dots, so round down to whole bytes. */
const WIDTH_DOTS = Math.floor((LABEL_WIDTH_MM * DOTS_PER_MM) / 8) * 8;
const HEIGHT_DOTS = LABEL_HEIGHT_MM * DOTS_PER_MM;

/**
 * Gap between die-cut labels, in mm. The printer feeds until its sensor finds
 * this gap, which is what keeps every label printing at the same offset — with
 * gap sensing off, the print position drifts a little further down each label.
 * Set PRINT_AGENT_LABEL_GAP_MM=0 for continuous (gapless) roll stock.
 */
const DEFAULT_GAP_MM = 2;

const MARGIN = 8;
const PRICE_FONT_SIZE = 40;
/** Height of the price strip at the top of the label, in dots. */
const PRICE_BAND = 56;
/** Blank dots between the price and the bars. */
const PRICE_TO_BARCODE = 16;
/** Room the printer needs below the bars for the human-readable digits. */
const HUMAN_READABLE_BAND = 28;
/**
 * Cap on bar height. The bars only need to be tall enough for a scanner to get
 * a clean sweep across them; past that, extra height just crowds the label.
 */
const BARCODE_MAX_HEIGHT = 96;
const BARCODE_TOP = MARGIN + PRICE_BAND + PRICE_TO_BARCODE;
/** Dots per narrow bar. Wider scans better, but must still fit the label. */
const NARROW_MAX = 4;
const NARROW_MIN = 2;

/** Upper bound on one job, so a bad quantity cannot run off a whole roll. */
export const MAX_COPIES = 100;

export interface StickerData {
  /** Barcode content. Code 128 accepts printable ASCII. */
  barcode: string;
  price: number;
  /** Defaults to the store currency (`ກີບ`). */
  currency?: string;
  /** How many identical labels to print. Defaults to 1. */
  quantity?: number;
}

/** Render just the price line to a 1bpp bitmap, centred on the label width. */
function renderPrice(text: string) {
  ensureFonts();
  const canvas = createCanvas(WIDTH_DOTS, PRICE_BAND);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, WIDTH_DOTS, PRICE_BAND);
  ctx.fillStyle = '#000000';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';

  // Shrink to fit rather than overflow the label edge on long amounts.
  let size = PRICE_FONT_SIZE;
  const maxWidth = WIDTH_DOTS - MARGIN * 2;
  do {
    ctx.font = `bold ${size}px ${RECEIPT_FONT_STACK}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    size -= 2;
  } while (size > 12);

  ctx.fillText(text, WIDTH_DOTS / 2, PRICE_BAND / 2);
  return canvasToMono(canvas);
}

/**
 * Width of a Code 128 symbol in narrow-bar modules. Every symbol is start +
 * data + check + stop, each 11 modules, plus a 2-module termination bar.
 *
 * Digits pack two-per-symbol in subset C, but only in pairs: an odd-length
 * number leaves one digit over, which costs a switch to subset B plus a symbol
 * for the digit itself. Getting this wrong throws off the centring, since the
 * real symbol ends up wider than the estimate and drifts off to the right.
 */
function code128Modules(content: string): number {
  let dataSymbols: number;
  if (/^\d+$/.test(content)) {
    dataSymbols =
      content.length % 2 === 0
        ? content.length / 2
        : Math.floor(content.length / 2) + 2; // + CODE B switch + odd digit
  } else {
    dataSymbols = content.length;
  }
  return 11 * (dataSymbols + 3) + 2;
}

/** EAN-13 is a fixed-width symbology: guards + two halves of six digits. */
const EAN13_MODULES = 95;

/**
 * True when the content is a well-formed EAN-13 retail barcode. The 13th digit
 * is a checksum over the first twelve, weighted 1-3-1-3…, so a typo almost
 * always fails here rather than printing a label that scans as another product.
 */
function isEan13(content: string): boolean {
  if (!/^\d{13}$/.test(content)) return false;
  const digits = [...content].map(Number);
  const sum = digits
    .slice(0, 12)
    .reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === digits[12];
}

/**
 * Pick the symbology. EAN-13 is both the correct choice for retail products and
 * far more compact than Code 128 (95 modules against 123), which leaves room for
 * wider bars on a small label. Anything else falls back to Code 128.
 */
function symbology(content: string) {
  return isEan13(content)
    ? { type: 'EAN13', modules: EAN13_MODULES }
    : { type: '128', modules: code128Modules(content) };
}

/**
 * Widest bars that still fit the label. Bigger narrow bars scan more reliably,
 * so this grows the barcode to fill the available width rather than fixing a
 * size that only suits one content length.
 */
function fitBarcode(content: string) {
  const available = WIDTH_DOTS - MARGIN * 2;
  const { type, modules } = symbology(content);
  let narrow = NARROW_MAX;
  while (narrow > NARROW_MIN && modules * narrow > available) narrow--;
  const width = modules * narrow;
  // Centre it; if even the minimum still overflows, clamp to the left margin
  // so the overflow is at one edge instead of split across both.
  const x = Math.max(MARGIN, Math.round((WIDTH_DOTS - width) / 2));
  return { type, narrow, x, width };
}

/** Validate the copy count; anything else would feed blank or endless labels. */
function copies(quantity?: number): number {
  if (quantity === undefined || quantity === null) return 1;
  if (!Number.isInteger(quantity) || quantity < 1) {
    throw new Error('quantity must be a whole number of at least 1');
  }
  if (quantity > MAX_COPIES) {
    throw new Error(`quantity must not exceed ${MAX_COPIES} labels per job`);
  }
  return quantity;
}

/** Reject content that would break out of the quoted TSPL string. */
function assertPrintable(barcode: string): void {
  if (!barcode.trim()) throw new Error('barcode is required');
  if (/["\r\n\\]/.test(barcode)) {
    throw new Error('barcode contains characters that TSPL cannot quote');
  }
  if (/[^\x20-\x7e]/.test(barcode)) {
    throw new Error('barcode must be printable ASCII (Code 128)');
  }
}

/** Build the TSPL byte stream for one 50x30mm price sticker. */
export function buildStickerTspl(data: StickerData): Buffer {
  assertPrintable(data.barcode);

  const currency = data.currency?.trim() || STORE.currency;
  const price = renderPrice(`${money(data.price)} ${currency}`);

  const gapMm = Number(process.env.PRINT_AGENT_LABEL_GAP_MM ?? DEFAULT_GAP_MM);

  const header = [
    `SIZE ${LABEL_WIDTH_MM} mm,${LABEL_HEIGHT_MM} mm`,
    `GAP ${gapMm} mm,0 mm`,
    `DIRECTION ${process.env.PRINT_AGENT_TSPL_DIRECTION ?? '0'}`,
    'REFERENCE 0,0',
    'CLS',
    `BITMAP 0,${MARGIN},${price.bytesPerRow},${price.height},0,`,
  ].join('\r\n');

  // BARCODE x,y,type,height,human_readable,rotation,narrow,wide,"content"
  // Code 128 ignores the wide ratio, but the parameter is still required.
  const fit = fitBarcode(data.barcode);
  // Whatever vertical space the price band left, capped so the bars stay a
  // sensible size — the leftover becomes bottom margin rather than taller bars.
  const barHeight = Math.min(
    BARCODE_MAX_HEIGHT,
    HEIGHT_DOTS - BARCODE_TOP - HUMAN_READABLE_BAND - MARGIN,
  );
  // PRINT sets,copies — the printer repeats the label itself, which keeps every
  // copy on the same gap registration and is far faster than resending the job.
  const barcode =
    `\r\nBARCODE ${fit.x},${BARCODE_TOP},"${fit.type}",${barHeight},1,0,` +
    `${fit.narrow},${fit.narrow * 2},"${data.barcode}"` +
    `\r\nPRINT 1,${copies(data.quantity)}\r\n`;

  return Buffer.concat([
    Buffer.from(header, 'ascii'),
    invert(price.bits),
    Buffer.from(barcode, 'ascii'),
  ]);
}

/** Exposed for tests/preview: the label geometry in dots. */
export const STICKER_GEOMETRY = { WIDTH_DOTS, HEIGHT_DOTS };
