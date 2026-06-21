import { toReceiptData } from './sale-adapter';
import { validateReceipt } from '../printer/receipt-format';

// A SaleOrderResponseDto-shaped payload (the `data` object of data.json).
const SALE = {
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
  payments: [{ paymentMethod: 'CASH', amount: 5500, referenceNo: '' }],
};

describe('toReceiptData', () => {
  it('maps a sale order to a valid ReceiptData', () => {
    const receipt = toReceiptData(SALE);
    expect(validateReceipt(receipt)).toEqual([]);
    expect(receipt.saleNo).toBe('SAL-20260617-000001');
    expect(receipt.items[0].productName).toBe('Lux');
    expect(receipt.payments[0].paymentMethod).toBe('CASH');
  });

  it('defaults missing numeric fields and arrays', () => {
    const receipt = toReceiptData({ saleNo: 'X', items: [{ productName: 'A' }] });
    expect(receipt.subtotal).toBe(0);
    expect(receipt.totalAmount).toBe(0);
    expect(receipt.payments).toEqual([]);
    expect(receipt.items[0].discountAmount).toBe(0);
  });

  it('produces no items for an empty/missing sale (so validation can reject it)', () => {
    expect(toReceiptData(undefined).items).toEqual([]);
    expect(validateReceipt(toReceiptData(undefined)).length).toBeGreaterThan(0);
  });
});
