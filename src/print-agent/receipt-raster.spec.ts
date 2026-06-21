import * as fs from 'fs';
import { buildReceipt } from '../printer/receipt-format';
import { ReceiptData } from '../printer/receipt.types';
import { opsToPng, opsToRaster } from './receipt-raster';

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
      quantity: 1,
      salePrice: 5000,
      discountAmount: 0,
      totalPrice: 5000,
    },
  ],
  payments: [{ paymentMethod: 'CASH', amount: 5500 }],
} as ReceiptData;

describe('receipt-raster', () => {
  const ops = buildReceipt(SALE);

  it('emits an ESC/POS raster stream (init + GS v 0 + cut)', () => {
    const data = opsToRaster(ops);
    expect(data[0]).toBe(0x1b); // ESC
    expect(data[1]).toBe(0x40); // @
    // contains a GS v 0 raster header
    const hasRaster = data.some(
      (_b, i) => data[i] === 0x1d && data[i + 1] === 0x76 && data[i + 2] === 0x30,
    );
    expect(hasRaster).toBe(true);
    expect(data.length).toBeGreaterThan(1000);
  });

  it('writes a PNG preview for visual inspection', () => {
    const png = opsToPng(ops);
    fs.writeFileSync('/tmp/receipt-preview.png', png);
    expect(png.length).toBeGreaterThan(0);
  });
});
