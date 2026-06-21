## 1. Server setup (CORS, port)

- [x] 1.1 In `src/main.ts`, call `app.enableCors()` so the browser frontend (different origin) can reach the agent
- [x] 1.2 Read the listen port from `process.env.PRINT_AGENT_PORT` (default `18080`); optionally bind to `127.0.0.1`

## 2. Config store (default printer persistence)

- [x] 2.1 Add `PrintAgentModule` under `src/print-agent/` and register it in `app.module.ts`
- [x] 2.2 Add `ConfigStore` that reads/writes `config.json` (`{ defaultPrinter }`), tolerating a missing/corrupt file
- [x] 2.3 Expose `getDefaultPrinter()` and `setDefaultPrinter(name)` on the store

## 3. Printer discovery

- [x] 3.1 Add `PrinterDiscoveryService` with a mockable shell runner
- [x] 3.2 List printer names per platform (Linux `lpstat -e`; Windows PowerShell `Get-Printer`) and read the OS default (`lpstat -d`)
- [x] 3.3 Return `PrinterInfo[]` (`{ name, isDefault }`), marking `isDefault` from `config.json` first, else the OS default

## 4. Name-based print transport

- [x] 4.1 Add a transport that sends raw ESC/POS bytes to a named queue (Linux `lp -d <name> -o raw`; Windows raw spooler), passing the name as a separate argv (no shell interpolation)
- [x] 4.2 Validate the requested/default printer name against the discovered list before printing
- [x] 4.3 Keep the existing escpos-USB path available as a fallback transport

## 5. Sale rendering adapter

- [x] 5.1 Add `toReceiptData(sale)` mapping `SaleOrderResponseDto` → existing `ReceiptData`
- [x] 5.2 Render via the existing `buildReceipt` and serialize ops to an ESC/POS byte buffer for the transport

## 6. Endpoints (frontend contract)

- [x] 6.1 `GET /printers` → return `PrinterInfo[]` from `PrinterDiscoveryService`
- [x] 6.2 `POST /settings/printer` → accept `{ defaultPrinter }`, 400 if missing/empty, else persist via `ConfigStore`
- [x] 6.3 `POST /print/receipt` → accept `{ sale }`, resolve the default printer (error if none), render, and print to it
- [x] 6.4 Ensure responses/errors match what `servicePrintAgent` expects (success body; 400/500 on failure)

## 7. Tests & verification

- [x] 7.1 Unit-test `ConfigStore` (read/write, missing file, corrupt file)
- [x] 7.2 Unit-test `PrinterDiscoveryService` with a mocked shell runner (names parsed, default marked, empty list)
- [x] 7.3 Unit-test `toReceiptData` mapping against a sample `sale` payload
- [x] 7.4 e2e: `GET /printers`, `POST /settings/printer`, `POST /print/receipt` return the expected shapes (transport mocked)
- [ ] 7.5 Verify end-to-end against the real frontend `servicePrintAgent` and a real printer queue — **requires hardware/host**
