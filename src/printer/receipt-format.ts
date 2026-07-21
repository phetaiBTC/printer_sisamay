import { ReceiptData } from './receipt.types';

/** Printable columns at Font A on 57mm paper (58mm printer). */
export const WIDTH = 32;

/** Store header shown on the receipt — mirrors STORE in sale-receipt.html. */
export const STORE = {
  name: 'Sisamay Vet',
  addr: 'ນະຄອນຫຼວງວຽງຈັນ, ສປປ ລາວ',
  phone: '02096048247',
  currency: 'ກີບ',
};

/** Lao label maps — mirror the maps in sale-receipt.html. */
export const STATUS_LO: Record<string, string> = {
  COMPLETED: 'ສຳເລັດ',
  PENDING: 'ລໍຖ້າ',
  CANCELLED: 'ຍົກເລີກ',
  REFUNDED: 'ຄືນເງິນ',
};

export const METHOD_LO: Record<string, string> = {
  CASH: 'ເງິນສົດ',
  TRANSFER: 'ໂອນ',
  QR: 'QR',
  CARD: 'ບັດ',
};

export const PAYSTAT_LO: Record<string, string> = {
  PAID: 'ຈ່າຍແລ້ວ',
  UNPAID: 'ຍັງບໍ່ຈ່າຍ',
  PARTIAL: 'ຈ່າຍບາງສ່ວນ',
};

/** Format a number with en-US thousands separators; null/undefined → "0". */
export function money(v?: number | null): string {
  return new Intl.NumberFormat('en-US').format(v ?? 0);
}

/** A full-width dashed divider line. */
export function divider(width = WIDTH): string {
  return '-'.repeat(width);
}

/**
 * Lay `left` and `right` on one line so `right` hugs the paper edge.
 * `left` is truncated to fit; at least one space separates the columns.
 */
export function twoCol(left: string, right: string, width = WIDTH): string {
  left = String(left ?? '');
  right = String(right ?? '');
  const maxLeft = width - right.length - 1;
  if (maxLeft < 1) {
    // `right` alone is wider than the line — print it as-is.
    return right;
  }
  if (left.length > maxLeft) {
    left = left.slice(0, maxLeft);
  }
  const gap = width - left.length - right.length;
  return left + ' '.repeat(Math.max(1, gap)) + right;
}

/** Validate a receipt payload; returns human-readable error messages. */
export function validateReceipt(s: unknown): string[] {
  const errors: string[] = [];
  if (!s || typeof s !== 'object') {
    return ['Receipt payload is missing or not an object'];
  }
  const r = s as Partial<ReceiptData>;
  if (!r.saleNo) errors.push('saleNo is required');
  if (!Array.isArray(r.items) || r.items.length === 0) {
    errors.push('Receipt must have at least one item');
  }
  if (!Array.isArray(r.payments)) {
    errors.push('payments must be an array');
  }
  return errors;
}

/** A single ESC/POS instruction produced by {@link buildReceipt}. */
export type PrintOp =
  | { cmd: 'align'; value: 'lt' | 'ct' | 'rt' }
  | { cmd: 'style'; value: 'b' | 'normal' }
  | { cmd: 'text'; value: string };

/**
 * Build the ordered list of ESC/POS instructions for a sale.
 * Pure and hardware-free so it can be unit-tested.
 */
export function buildReceipt(s: ReceiptData): PrintOp[] {
  const ops: PrintOp[] = [];
  const text = (value: string) => ops.push({ cmd: 'text', value });
  const align = (value: 'lt' | 'ct' | 'rt') => ops.push({ cmd: 'align', value });
  const style = (value: 'b' | 'normal') => ops.push({ cmd: 'style', value });

  // ---- header ----
  align('ct');
  style('b');
  text(STORE.name);
  style('normal');
  text(STORE.addr);
  text('ໂທ ' + STORE.phone);
  text(divider());

  // ---- doc title ----
  style('b');
  text('ໃບເສັດຮັບເງິນ');
  style('normal');
  text(divider());

  // ---- meta ----
  align('lt');
  text(twoCol('ເລກທີ່', s.saleNo));
  text(twoCol('ວັນທີ', s.createdAt));
  text(twoCol('ແຄຊເຊຍ', s.cashierName));
  text(twoCol('ສະຖານະ', STATUS_LO[s.status] ?? s.status));
  text(divider());

  // ---- items ----
  for (const it of s.items) {
    text(twoCol(it.productName, money(it.totalPrice)));
    let calc = `${money(it.quantity)} ${it.unitName ?? ''} × ${money(it.salePrice)}`;
    if (it.discountAmount > 0) calc += `  (-${money(it.discountAmount)})`;
    text('  ' + calc);
    if (it.lotNumber) text('  Lot: ' + it.lotNumber);
  }
  text(divider());

  // ---- summary ----
  text(twoCol('ລວມຍ່ອຍ', money(s.subtotal)));
  if (s.discountAmount > 0) text(twoCol('ສ່ວນຫຼຸດ', money(s.discountAmount)));
  if (s.taxAmount > 0) text(twoCol('ອາກອນ (VAT)', money(s.taxAmount)));
  if (s.serviceCharge > 0) text(twoCol('ຄ່າບໍລິການ', money(s.serviceCharge)));
  style('b');
  text(twoCol('ລວມທັງໝົດ', `${money(s.totalAmount)} ${STORE.currency}`));
  style('normal');
  text(divider());

  // ---- payments ----
  for (const p of s.payments) {
    const label =
      (METHOD_LO[p.paymentMethod] ?? p.paymentMethod) +
      (p.referenceNo ? ` · ${p.referenceNo}` : '');
    text(twoCol(label, money(p.amount)));
  }
  text(twoCol('ຮັບເງິນ', money(s.paidAmount)));
  text(twoCol('ເງິນທອນ', money(s.changeAmount)));
  text(divider());

  // ---- footer ----
  align('ct');
  text('ຂອບໃຈທີ່ໃຊ້ບໍລິການ');
  text('ກະລຸນາເກັບໃບເສັດໄວ້ເປັນຫຼັກຖານ');
  text('Powered by Sisamay Vet');
  text(s.saleNo);

  return ops;
}
