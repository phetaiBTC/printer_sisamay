## Why

The POS backend can already talk to a 58mm USB thermal printer, but `PrinterService.printReceipt()` only prints a hard-coded demo receipt (two fixed line items, a fake total). Real sales completed in the system cannot be printed. We need to print an actual sale — items, totals, payments, change — onto 57mm paper using the data the sales API already returns.

## What Changes

- Add the ability to print a **real sale receipt** to the 58mm USB thermal printer from sale data shaped like the sales API response (`src/template/data.json`).
- Define a typed receipt payload (sale header, line items, summary totals, payments) so the printer is driven by structured data instead of literals.
- Replace the demo `printReceipt()` body with an ESC/POS layout tuned for **57mm printable width** (~32 characters at Font A), matching the visual structure of the reference template `src/template/sale-receipt.html` (store header, item lines with qty × price, summary, grand total, payments, change, footer).
- Expose the receipt print via the existing `POST /printer/receipt` endpoint, accepting the sale payload in the request body.
- Keep the cash-drawer kick and paper cut behavior already present.

## Capabilities

### New Capabilities
- `receipt-printing`: Render and print a completed sale as a formatted ESC/POS receipt on 57mm thermal paper, driven by structured sale data (header, items, totals, payments).

### Modified Capabilities
<!-- No existing specs in openspec/specs/; nothing to modify. -->

## Impact

- **Code**: `src/printer/printer.service.ts` (rewrite `printReceipt` to accept and render sale data, add ESC/POS formatting helpers), `src/printer/printer.controller.ts` (accept request body), new DTO/types for the receipt payload.
- **Reference**: `src/template/sale-receipt.html` (visual layout reference, 80mm web version), `src/template/data.json` (canonical input shape).
- **Hardware**: 58mm USB thermal printer (VID `0x6868`, PID `0x0200`), 57mm printable width, ESC/POS via `escpos` / `escpos-usb`.
- **Dependencies**: No new runtime dependencies.
