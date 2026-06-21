## Why

The POS frontend now talks to a local "Print Agent" over a fixed HTTP contract (`servicePrintAgent`): it lists printers, saves a default printer, and prints a receipt by sending only the sale object. This NestJS app is that agent, but it currently exposes a different shape — `POST /printer/{test,drawer,receipt}` printing to a hard-wired USB device (VID/PID) with no named-printer support, no persisted default, and no CORS. The frontend's calls would fail. We need the agent to implement the contract the frontend already ships.

## What Changes

- Add the Print Agent HTTP contract the frontend calls:
  - `GET /printers` → list installed printers as `{ name, isDefault }[]` (also used as an availability/health probe).
  - `POST /settings/printer` → body `{ defaultPrinter }`; persist the chosen default printer to an on-disk `config.json`.
  - `POST /print/receipt` → body `{ sale }`; render the sale and print it to the configured default printer.
- Select the print target **by printer name** via the OS print spooler instead of a hard-coded USB VID/PID, and remember the default across restarts.
- Enable **CORS** so the browser frontend (different origin) can call the agent; keep the contract **auth-free** (no Authorization / x-branch-id), matching `servicePrintAgent`.
- Reuse the existing ESC/POS receipt rendering (`buildReceipt`) to turn the `sale` payload into printer bytes.
- Keep the agent on port `18080` (already the default), overridable by env.

## Capabilities

### New Capabilities
- `print-agent-api`: HTTP endpoints a local print agent exposes to the POS frontend — list printers, persist a default printer, and print a sale receipt to the configured printer.

### Modified Capabilities
- `receipt-printing`: printing is selected by **printer name** through the OS spooler and driven by the persisted default, rather than only a fixed USB VID/PID device.

## Impact

- **Code**: `src/main.ts` (CORS, keep port 18080 + env override). New `src/print-agent/*` (controller for the 3 endpoints, a config store for `config.json`, a printer-discovery service, and a name-based print transport). Reuse `src/printer/receipt-format.ts` (`buildReceipt`).
- **Contract**: must match the frontend `servicePrintAgent` exactly (paths, request bodies, `PrinterInfo` shape).
- **Config**: new `config.json` persisted on disk (default printer name).
- **Payload**: `sale` arrives as the frontend `SaleOrderResponseDto`; mapped onto the existing `ReceiptData` rendering shape.
- **Dependencies / platform**: printer discovery and name-based raw printing use the OS spooler (CUPS on Linux, Windows spooler); the existing escpos-USB path remains as a fallback transport.
