/**
 * Structured sale payload used to drive the thermal receipt.
 * Mirrors the `data` object returned by the sales API
 * (see src/template/data.json).
 */

export interface ReceiptItem {
  productName: string;
  unitName?: string | null;
  lotNumber?: string | null;
  quantity: number;
  salePrice: number;
  discountAmount: number;
  totalPrice: number;
}

export interface ReceiptPayment {
  paymentMethod: string;
  amount: number;
  referenceNo?: string | null;
  paymentStatus?: string;
  paymentDate?: string;
}

export interface ReceiptData {
  saleNo: string;
  cashierName: string;
  status: string;
  subtotal: number;
  discountAmount: number;
  taxAmount: number;
  serviceCharge: number;
  totalAmount: number;
  paidAmount: number;
  changeAmount: number;
  createdAt: string;
  items: ReceiptItem[];
  payments: ReceiptPayment[];
}
