## 1. Types & formatting helpers

- [x] 1.1 Add a `ReceiptData` type/DTO in the printer module matching the `data` object of `src/template/data.json` (header fields, `items[]`, `payments[]`)
- [x] 1.2 Add Lao label maps (`STATUS_LO`, `METHOD_LO`, `PAYSTAT_LO`) and a `STORE` config (name, address, phone, currency) mirroring `src/template/sale-receipt.html`
- [x] 1.3 Add pure helper `money(n)` (en-US thousands separators, null-safe)
- [x] 1.4 Add pure helper `twoCol(left, right, width=32)` that right-aligns `right` to the paper edge and truncates/wraps `left` to fit 57mm width
- [x] 1.5 Add a `WIDTH = 32` constant and a `divider()` helper

## 2. Receipt rendering in PrinterService

- [x] 2.1 Rewrite `printReceipt` to accept a `ReceiptData` argument instead of printing hard-coded lines
- [x] 2.2 Print the header block: store name (bold/centered), address, phone
- [x] 2.3 Print the meta block: sale number, date (`createdAt`), cashier, status label
- [x] 2.4 Print line items: name, calc line `qty unit × salePrice`, right-aligned line total, plus per-item discount when > 0
- [x] 2.5 Print the summary: subtotal always; discount/tax/serviceCharge only when > 0; grand total emphasized
- [x] 2.6 Print payments (method + amount), paid amount, and change amount
- [x] 2.7 Print footer (thank-you note + sale number) and keep `printer.cut()`
- [x] 2.8 Keep the cash-drawer kick (`0x1b,0x70,...`) before closing the connection
- [x] 2.9 Reject before opening the device if the payload is invalid (missing items, etc.) so we never half-print

## 3. Controller wiring

- [x] 3.1 Update `POST /printer/receipt` to accept the sale payload in the request body
- [x] 3.2 Unwrap `body.data` (or accept the bare object) and pass it to `printReceipt`
- [x] 3.3 Return success/error consistently with the other printer endpoints

## 4. Tests & verification

- [x] 4.1 Unit-test `money` and `twoCol` (alignment, truncation, zero/null) using values from `data.json`
- [x] 4.2 Verify `printReceipt` renders the full structure from `data.json` (builder is pure → tested directly via `buildReceipt`, no device mock needed)
- [ ] 4.3 Print on the real 58mm printer with `data.json`; confirm 57mm fit, alignment, total, payment, change, cut, and drawer kick — **requires hardware**
- [ ] 4.4 Confirm Lao labels render on hardware; if not, note the codepage/fallback follow-up — **requires hardware**
