import { ReceiptData } from '../printer/receipt.types';

/**
 * Maps the frontend `SaleOrderResponseDto` onto the `ReceiptData` shape that
 * `buildReceipt` renders. Kept as the single place to absorb any field-name
 * differences between the two contracts.
 */
export function toReceiptData(sale: any): ReceiptData {
  const s = sale ?? {};
  return {
    saleNo: s.saleNo,
    cashierName: s.cashierName,
    status: s.status,
    subtotal: s.subtotal ?? 0,
    discountAmount: s.discountAmount ?? 0,
    taxAmount: s.taxAmount ?? 0,
    serviceCharge: s.serviceCharge ?? 0,
    totalAmount: s.totalAmount ?? 0,
    paidAmount: s.paidAmount ?? 0,
    changeAmount: s.changeAmount ?? 0,
    createdAt: s.createdAt,
    items: (s.items ?? []).map((it: any) => ({
      productName: it.productName,
      unitName: it.unitName,
      lotNumber: it.lotNumber,
      quantity: it.quantity,
      salePrice: it.salePrice,
      discountAmount: it.discountAmount ?? 0,
      totalPrice: it.totalPrice,
    })),
    payments: (s.payments ?? []).map((p: any) => ({
      paymentMethod: p.paymentMethod,
      amount: p.amount,
      referenceNo: p.referenceNo,
      paymentStatus: p.paymentStatus,
      paymentDate: p.paymentDate,
    })),
  };
}
