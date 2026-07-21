import { PrintOp } from '../printer/receipt-format';
import { opsToMono } from './receipt-raster';

/**
 * TSPL encoder for label printers (e.g. Xprinter XP-T361U), which do not
 * understand ESC/POS at all — they silently discard it. The receipt is sent as
 * one BITMAP, reusing the same rendered image as the ESC/POS path so Lao text
 * prints identically on both.
 */

/** Label printers here are 203 dpi: 8 dots per mm. */
const DOTS_PER_MM = 8;
/** Blank dots fed after the image so the last line clears the tear bar. */
const TRAILING_FEED_DOTS = 24;
/**
 * Media width in mm — this is the paper itself, not the printable area (a 58mm
 * roll prints 48mm / 384 dots wide). Override with PRINT_AGENT_LABEL_WIDTH_MM.
 */
const DEFAULT_WIDTH_MM = 58;

/**
 * TSPL bitmap data is inverted relative to ESC/POS: a set bit means *white*
 * (leave the dot unprinted), a clear bit means black.
 */
export function invert(bits: Buffer): Buffer {
  const out = Buffer.alloc(bits.length);
  for (let i = 0; i < bits.length; i++) out[i] = ~bits[i] & 0xff;
  return out;
}

/**
 * Render the receipt ops to a TSPL byte stream.
 *
 * Assumes continuous (gapless) roll media, so `GAP 0,0` is used and the label
 * length is computed from the rendered height rather than a fixed die-cut size.
 * Set PRINT_AGENT_TSPL_DIRECTION=0 if the output comes out rotated.
 */
export function opsToTspl(ops: PrintOp[]): Buffer {
  const mono = opsToMono(ops);
  const widthMm = Number(
    process.env.PRINT_AGENT_LABEL_WIDTH_MM ?? DEFAULT_WIDTH_MM,
  );
  const heightMm = Math.ceil(
    (mono.height + TRAILING_FEED_DOTS) / DOTS_PER_MM,
  );
  const direction = process.env.PRINT_AGENT_TSPL_DIRECTION ?? '0';

  const header = [
    `SIZE ${widthMm} mm,${heightMm} mm`,
    'GAP 0,0', // continuous roll — no gap sensing
    `DIRECTION ${direction}`,
    'REFERENCE 0,0',
    'CLS',
    // BITMAP x,y,width_in_bytes,height_in_dots,mode(0=OVERWRITE),<data>
    `BITMAP 0,0,${mono.bytesPerRow},${mono.height},0,`,
  ].join('\r\n');

  return Buffer.concat([
    Buffer.from(header, 'ascii'),
    invert(mono.bits),
    Buffer.from('\r\nPRINT 1,1\r\n', 'ascii'),
  ]);
}
