import { PrintOp } from '../printer/receipt-format';

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

/**
 * Serialize the abstract receipt ops from `buildReceipt` into an ESC/POS byte
 * stream suitable for sending raw to a printer queue. Ends with a feed, a full
 * cut, and a cash-drawer kick — matching the USB print path.
 */
export function opsToEscPos(ops: PrintOp[]): Buffer {
  const chunks: Buffer[] = [Buffer.from([ESC, 0x40])]; // ESC @ — initialize

  for (const op of ops) {
    switch (op.cmd) {
      case 'align': {
        const n = op.value === 'ct' ? 1 : op.value === 'rt' ? 2 : 0;
        chunks.push(Buffer.from([ESC, 0x61, n])); // ESC a n
        break;
      }
      case 'style': {
        const n = op.value === 'b' ? 1 : 0;
        chunks.push(Buffer.from([ESC, 0x45, n])); // ESC E n — emphasis
        break;
      }
      case 'text': {
        chunks.push(Buffer.from(op.value, 'utf8'));
        chunks.push(Buffer.from([LF]));
        break;
      }
    }
  }

  chunks.push(Buffer.from([LF, LF, LF])); // feed before cut
  chunks.push(Buffer.from([GS, 0x56, 0x00])); // GS V 0 — full cut
  chunks.push(Buffer.from([ESC, 0x70, 0x00, 0x19, 0xfa])); // drawer kick

  return Buffer.concat(chunks);
}
