import {
  WIDTH,
  money,
  twoCol,
  divider,
  validateReceipt,
  buildReceipt,
  PrintOp,
} from './receipt-format';
import { ReceiptData } from './receipt.types';

// Sample sale mirroring src/template/data.json (the `data` object).
const SALE: ReceiptData = {
  saleNo: 'SAL-20260617-000001',
  cashierName: 'admin',
  status: 'COMPLETED',
  subtotal: 5000,
  discountAmount: 0,
  taxAmount: 500,
  serviceCharge: 0,
  totalAmount: 5500,
  paidAmount: 5500,
  changeAmount: 0,
  createdAt: 'ພຸດ 17-06-2026',
  items: [
    {
      productName: 'Lux',
      unitName: 'g',
      lotNumber: null,
      quantity: 1,
      salePrice: 5000,
      discountAmount: 0,
      totalPrice: 5000,
    },
  ],
  payments: [
    {
      paymentMethod: 'CASH',
      amount: 5500,
      referenceNo: '',
      paymentStatus: 'PAID',
      paymentDate: 'ພຸດ 17-06-2026',
    },
  ],
};

const texts = (ops: PrintOp[]) =>
  ops.filter((o) => o.cmd === 'text').map((o) => (o as { value: string }).value);

describe('money', () => {
  it('formats with thousands separators', () => {
    expect(money(5000)).toBe('5,000');
    expect(money(1234567)).toBe('1,234,567');
  });

  it('is null/undefined safe', () => {
    expect(money(0)).toBe('0');
    expect(money(null)).toBe('0');
    expect(money(undefined)).toBe('0');
  });
});

describe('twoCol', () => {
  it('right-aligns the amount to the paper edge', () => {
    const line = twoCol('ລວມຍ່ອຍ', '5,000');
    expect(line.length).toBe(WIDTH);
    expect(line.endsWith('5,000')).toBe(true);
  });

  it('keeps at least one space between columns', () => {
    const line = twoCol('A'.repeat(WIDTH), '5,000');
    expect(line.endsWith(' 5,000')).toBe(true);
    expect(line.length).toBe(WIDTH);
  });

  it('truncates a long left label so the line never overflows', () => {
    const line = twoCol('SuperLongProductNameThatExceedsTheWidth', '99,999');
    expect(line.length).toBeLessThanOrEqual(WIDTH);
    expect(line.endsWith('99,999')).toBe(true);
  });
});

describe('divider', () => {
  it('is a full-width dashed line', () => {
    expect(divider()).toBe('-'.repeat(WIDTH));
  });
});

describe('validateReceipt', () => {
  it('accepts a valid sale', () => {
    expect(validateReceipt(SALE)).toEqual([]);
  });

  it('rejects a missing payload', () => {
    expect(validateReceipt(null).length).toBeGreaterThan(0);
  });

  it('rejects a sale with no items', () => {
    expect(validateReceipt({ ...SALE, items: [] })).toContain(
      'Receipt must have at least one item',
    );
  });
});

describe('buildReceipt', () => {
  it('renders the full receipt structure from a data.json-shaped sale', () => {
    const lines = texts(buildReceipt(SALE));
    const blob = lines.join('\n');

    // store + meta
    expect(blob).toContain('HAL Store');
    expect(blob).toContain('SAL-20260617-000001');
    expect(blob).toContain('admin');
    expect(blob).toContain('ສຳເລັດ'); // COMPLETED label

    // item with qty unit × price calc line
    expect(lines.some((l) => l.includes('Lux') && l.includes('5,000'))).toBe(true);
    expect(blob).toContain('1 g × 5,000');

    // summary: subtotal + tax shown, discount/service (0) omitted
    expect(blob).toContain('ລວມຍ່ອຍ');
    expect(blob).toContain('ອາກອນ (VAT)');
    expect(blob).not.toContain('ສ່ວນຫຼຸດ');
    expect(blob).not.toContain('ຄ່າບໍລິການ');

    // grand total with currency
    expect(blob).toContain('5,500 ກີບ');

    // payment + paid + change
    expect(blob).toContain('ເງິນສົດ'); // CASH label
    expect(blob).toContain('ຮັບເງິນ');
    expect(blob).toContain('ເງິນທອນ');
  });

  it('keeps every printed line within the paper width', () => {
    for (const line of texts(buildReceipt(SALE))) {
      expect(line.length).toBeLessThanOrEqual(WIDTH);
    }
  });

  it('shows a per-item discount when greater than zero', () => {
    const discounted: ReceiptData = {
      ...SALE,
      items: [{ ...SALE.items[0], discountAmount: 200 }],
    };
    const blob = texts(buildReceipt(discounted)).join('\n');
    expect(blob).toContain('(-200)');
  });
});
