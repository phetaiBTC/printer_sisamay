## Context

The POS frontend ships `servicePrintAgent`, an axios client pointed at `http://localhost:18080` that calls a local Print Agent over a fixed contract:

- `GET /printers` → `PrinterInfo[]` = `{ name: string; isDefault: boolean }[]`
- `POST /settings/printer` → `{ defaultPrinter: string }`
- `POST /print/receipt` → `{ sale: SaleOrderResponseDto }` (no printer in the body — the agent uses its saved default)

This NestJS app is that agent. It already listens on 18080 and can render a sale to ESC/POS bytes (`buildReceipt` in `src/printer/receipt-format.ts`, from the prior change). What it lacks: named-printer enumeration, a persisted default printer, CORS, and the three contract paths. Today it only does `POST /printer/{test,drawer,receipt}` against a hard-coded USB VID/PID.

The agent runs on the cashier's machine, so "printer name" means an OS-spooler printer (CUPS on Linux, the Windows print spooler), not a USB VID/PID.

## Goals / Non-Goals

**Goals:**
- Implement the three frontend endpoints exactly (paths, bodies, `PrinterInfo` shape).
- Select and print by **printer name**, persisting the default in `config.json` across restarts.
- CORS-enabled, auth-free, on port 18080 (env-overridable).
- Reuse `buildReceipt` for rendering; map `SaleOrderResponseDto` → `ReceiptData`.

**Non-Goals:**
- No printer driver installation/management; we print to already-installed printers.
- No auth, no multi-tenant config — single local default printer.
- No change to the receipt *layout* (covered by `receipt-printing`); only the *transport* changes.
- No queue/retry/spooling beyond a single synchronous print attempt.

## Decisions

**1. Print by name via the OS spooler with raw ESC/POS passthrough; keep escpos-USB as fallback.**
The contract is name-based, so the USB VID/PID path can't satisfy it alone. We render the receipt to ESC/POS bytes (`buildReceipt`) and hand them to the named printer in **raw** mode: Linux `lp -d <name> -o raw` (CUPS), Windows raw spooler copy. This works with any installed thermal driver set to passthrough. Alternative considered: a native node printing addon (e.g. `@thiagoelg/node-printer`) — rejected for v1 because native builds are fragile across POS hosts; shelling out to the spooler has no build step. The existing escpos-USB transport stays available as a fallback when no spooler printer is configured.

**2. Enumerate printers by shelling out to the OS, behind a `PrinterDiscoveryService`.**
Linux: `lpstat -e` (names) + `lpstat -d` (system default). Windows: PowerShell `Get-Printer` / `Get-CimInstance Win32_Printer`. The service normalizes to `PrinterInfo[]`, marking `isDefault` from `config.json` first, else the OS default. Abstracting discovery keeps the controller platform-agnostic and testable (the shell layer is mockable).

**3. Persist config in a JSON file via a `ConfigStore`.**
`POST /settings/printer` writes `{ defaultPrinter }` to `config.json` (resolved next to the running app / a fixed app dir). `ConfigStore.get()/setDefaultPrinter()` wrap read/write and tolerate a missing/corrupt file (treat as empty). Simple, restart-durable, no DB. The default printer is resolved from here on every print.

**4. Map `SaleOrderResponseDto` → `ReceiptData` in one adapter.**
The frontend `sale` type is assumed field-compatible with the existing `ReceiptData` (the `data.json` shape: `saleNo`, `cashierName`, `status`, totals, `items[]`, `payments[]`). A single `toReceiptData(sale)` adapter isolates any field-name differences so `buildReceipt` is untouched. If the shapes diverge, only the adapter changes.

**5. New `PrintAgentModule`/controller for the contract; reuse rendering; keep legacy `/printer/*`.**
Add `src/print-agent/` (controller + services) for `/printers`, `/settings/printer`, `/print/receipt`. Reuse `receipt-format.ts`. Leave the existing `PrinterController` (`/printer/test`, `/drawer`) in place for hardware diagnostics. CORS + port via `app.enableCors()` and `process.env.PRINT_AGENT_PORT ?? 18080` in `main.ts`.

## Risks / Trade-offs

- [Spooler command/availability differs per OS, and `lp`/PowerShell may be absent] → Isolate all shelling in `PrinterDiscoveryService`/transport; detect platform; surface a clear error if no spooler is found rather than crashing. Document CUPS as the Linux assumption.
- [Raw mode requires the printer driver to pass ESC/POS through] → Most thermal drivers support a "Generic / Text" or raw queue; if a host's driver rasterizes, that's a deployment config issue, not code. Note in tasks to verify on a real queue.
- [`SaleOrderResponseDto` may not match `ReceiptData` exactly] → The `toReceiptData` adapter is the single change point; validate the mapping against a real frontend payload during apply.
- [Auth-free agent on localhost] → Acceptable: it binds locally on the POS host and prints only. Keep it bound to localhost, not 0.0.0.0, unless deployment needs otherwise.
- [Shelling out raises injection concern if a printer name is interpolated] → Pass the printer name as a separate argv arg (no shell string interpolation); validate it against the discovered printer list before printing.

## Migration Plan

1. `main.ts`: enable CORS, port from env (default 18080).
2. Add `ConfigStore` (config.json read/write) + tests.
3. Add `PrinterDiscoveryService` (list + default) behind a mockable shell runner + tests.
4. Add name-based print transport (raw ESC/POS to a named queue) with escpos-USB fallback.
5. Add `PrintAgentController` wiring the three endpoints; add `toReceiptData` adapter; reuse `buildReceipt`.
6. Verify against the real frontend `servicePrintAgent` and a real printer queue.
   Rollback: remove `PrintAgentModule` import; the legacy `/printer/*` endpoints are unaffected.

## Open Questions

- Confirm `SaleOrderResponseDto` field names vs. `ReceiptData` (resolve when a sample payload is available; only the adapter is affected).
- Should the agent bind to `127.0.0.1` only (recommended) or all interfaces? Default to localhost unless told otherwise.
- Is a native printing library acceptable later (richer status, no shell) if the spooler approach proves limiting?
