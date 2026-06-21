## Context

`PrinterService` (`src/printer/printer.service.ts`) already wraps `escpos` + `escpos-usb` and successfully talks to a 58mm USB printer (VID `0x6868`, PID `0x0200`). It exposes `testPrint`, `openDrawer`, and `printReceipt`, all reached through `POST /printer/*`. Today `printReceipt()` prints a hard-coded two-item demo — it ignores any input.

The sales API returns a payload shaped like `src/template/data.json` (`data` object: header fields, `items[]`, `payments[]`). A reference web receipt `src/template/sale-receipt.html` shows the intended visual structure at 80mm. This change reuses that structure but renders it through ESC/POS for **57mm printable paper** (~32 chars/line at Font A, the standard for "58mm" printers).

Constraint: ESC/POS is character-grid, not pixel layout. There is no flexbox; left/right alignment on one line must be done by padding a string to a fixed column width.

## Goals / Non-Goals

**Goals:**
- Print a real completed sale (data.json shape) to the 58mm printer.
- Receipt fits 57mm width, with right-aligned amounts and a clear summary/total/payment block.
- Drive the printer from a typed payload, not literals; keep drawer-kick and cut.

**Non-Goals:**
- No HTML-to-image or browser rendering on the device; ESC/POS text only.
- No new sales/business logic — we consume an already-completed sale.
- No persistence, no reprint history, no multi-printer/queue management.
- No barcode/QR rendering in v1 (the sale number is printed as text).

## Decisions

**1. Render via ESC/POS text, not an image of the HTML.**
The HTML template is a *visual spec*, not the print path. Rendering HTML→raster→ESC/POS needs a headless browser (puppeteer) and image dithering — heavy and brittle on a POS box. Plain ESC/POS text is fast, sharp, and dependency-free. Trade-off: we cannot reproduce the green grand-total box / logo chip; we approximate with bold + emphasis and divider lines.

**2. Drive `printReceipt(sale)` from a typed DTO matching `data.json`.**
Add a `ReceiptData` interface/DTO (header fields + `items[]` + `payments[]`) and accept it in the controller body. The controller passes `body.data` (or the unwrapped object) to the service. Alternative considered: fetch the sale by id inside the service — rejected, it couples the printer to the sales data layer; the caller already has the payload.

**3. Fixed 32-column line model with helper functions.**
Add small pure helpers: `money(n)` (thousands separators), `twoCol(left, right, width=32)` (pad so `right` hugs the edge, truncate/wrap `left` if needed), and `divider()`. These encapsulate the only hard part (column math) and are unit-testable without hardware. Width is a constant so a 48-col 80mm mode could be added later.

**4. Keep the existing endpoint and side effects.**
Reuse `POST /printer/receipt`; just accept a body. Keep `printer.cut()` and the drawer-kick raw command already in `printReceipt`. Status/method/currency label maps mirror the `STATUS_LO` / `METHOD_LO` maps in the HTML so Lao labels stay consistent.

**5. Localized labels and number format.**
Reuse the Lao label maps and `en-US` grouped number format from the reference template so the printed receipt matches the on-screen one. Dates are printed as the preformatted string already present in the payload (`createdAt`).

## Risks / Trade-offs

- [Lao glyphs may not render on the printer's font/codepage] → Verify on hardware during apply; if unsupported, fall back to a configurable label set (Lao→ASCII) or load the printer's Lao codepage. Flagged as the key hardware unknown.
- [Column math wrong → misaligned amounts] → Cover `twoCol`/`money` with unit tests using data.json values before touching hardware.
- [Wide Lao characters consume more than one cell] → Truncation/wrap is by code unit; if visual width differs, adjust the width constant. Acceptable for v1.
- [No input validation → bad payload crashes mid-print] → Validate the DTO (items array present, numbers numeric) and reject before opening the device, so we never half-print.

## Migration Plan

1. Add `ReceiptData` types + formatting helpers (pure, tested).
2. Rewrite `printReceipt` to accept `ReceiptData` and render the layout.
3. Update controller to accept and pass the request body.
4. Verify on the 58mm printer with `data.json`; tune width/labels.
   Rollback: revert `printer.service.ts` / `printer.controller.ts`; the demo print path is restorable from git.

## Open Questions

- Does the target printer render Lao script natively, or do we need a codepage/transliteration fallback? (Resolve on hardware.)
- Is a barcode/QR of the sale number wanted later, or is text sufficient? (Out of scope for v1.)
