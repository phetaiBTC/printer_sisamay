# Print Agent — Sticker API

Prints a price/barcode sticker on the USB label printer.

Base URL: `http://127.0.0.1:18080` (port overridable with `PRINT_AGENT_PORT`).

---

## `POST /print/sticker`

### Request

```json
{
  "barcode": "8850999320014",
  "price": 25000,
  "currency": "ກີບ",
  "quantity": 3
}
```

| Field | Type | Required | Default | Rules |
| --- | --- | --- | --- | --- |
| `barcode` | string | yes | — | Printable ASCII. Cannot contain `"`, `\`, or newlines. |
| `price` | number | yes | — | Finite, `>= 0`. |
| `currency` | string | no | `ກີບ` (`STORE.currency`) | Any text — it is drawn as an image, so Lao script is fine. |
| `quantity` | number | no | `1` | Whole number, `1`–`100`. |

### Response

```json
{ "success": true, "quantity": 3 }
```

| Status | When |
| --- | --- |
| `200` | Job accepted **and** written to the printer. |
| `400` | `barcode` missing/unencodable, `price` invalid, `quantity` out of range. |
| `503` | No USB printer attached, or the attached printer is not a TSPL label printer. |

`200` means the bytes reached the printer, not that paper came out — a printer
that is out of stock or has its cover open still ACKs the transfer.

### Examples

```bash
# One sticker
curl -X POST http://127.0.0.1:18080/print/sticker \
  -H 'Content-Type: application/json' \
  -d '{"barcode":"8850999320014","price":25000}'

# Ten of the same sticker, priced in another currency
curl -X POST http://127.0.0.1:18080/print/sticker \
  -H 'Content-Type: application/json' \
  -d '{"barcode":"8850999320014","price":25000,"currency":"THB","quantity":10}'
```

Copies are produced by the printer itself (TSPL `PRINT 1,n`), so `quantity: 100`
sends no more data than `quantity: 1` and every copy lands on the same gap
registration.

---

## Label layout

Default stock is **45 × 30 mm** die-cut labels on a 203 dpi printer (8 dots/mm).

```
┌──────────────────────────────────┐  ─┐
│                                  │   │ 8 dots margin
│        25,000 ກີບ                │   │ price band, 56 dots
│                                  │   │
│    ▌▌ ▌▌▌ ▌ ▌▌ ▌▌▌ ▌ ▌▌          │   │ barcode, 96 dots
│    ▌▌ ▌▌▌ ▌ ▌▌ ▌▌▌ ▌ ▌▌          │   │
│       8850999320014              │   │ human-readable, 28 dots
│                                  │  ─┘
└──────────────────────────────────┘
```

The price is rendered to a bitmap (label printers have no Lao font) and shrinks
its font automatically rather than overflowing the label edge. The barcode uses
the printer's native `BARCODE` command, so bar widths land exactly on dot
boundaries — scanners read printer-drawn bars far more reliably than a
rasterised image.

### Symbology selection

Chosen automatically from the content:

| Content | Symbology | Modules |
| --- | --- | --- |
| 13 digits with a valid EAN-13 check digit | `EAN13` | 95 |
| Anything else | `128` (Code 128) | 123 max |

A 13-digit number whose check digit does **not** verify falls back to Code 128
rather than printing as EAN-13. This is deliberate: an invalid EAN-13 that the
printer accepts would scan as a *different product*, which is worse than a label
that does not scan at all.

### Bar width

Bar width is quantised — a narrow bar is a whole number of dots — so only a few
widths are reachable on a 45 mm label:

| Symbology | narrow=2 | narrow=3 | narrow=4 |
| --- | --- | --- | --- |
| EAN-13 (95 modules) | 23.8 mm | **35.6 mm** | 47.5 mm (overflows) |
| Code 128, 13 digits (123 modules) | 30.8 mm | 46.1 mm (overflows) | — |

The widest bar that still fits is picked automatically, and the symbol is
centred. There is no intermediate size: asking for e.g. 40 mm is not possible
without changing the label stock or the symbology.

---

## Configuration

All optional; set in `.env` or the process environment.

| Variable | Default | Purpose |
| --- | --- | --- |
| `PRINT_AGENT_LABEL_WIDTH_MM` | `45` | Physical label width. **Must match the real stock** — everything is centred within it, so a wrong value shifts the whole layout sideways. |
| `PRINT_AGENT_LABEL_HEIGHT_MM` | `30` | Physical label height. |
| `PRINT_AGENT_LABEL_GAP_MM` | `2` | Gap between die-cut labels. Set `0` for continuous (gapless) roll stock. With the wrong value the print position drifts further down each label. |
| `PRINT_AGENT_TSPL_DIRECTION` | `0` | Set `1` if output prints upside-down. |
| `PRINT_AGENT_USB_DEVICE` | auto | Pin one printer as `vid:pid` hex, e.g. `1fc9:2016`. Needed when both printers are plugged in at once. |
| `PRINT_AGENT_LANGUAGE` | auto | Force `tspl` or `escpos` instead of detecting from the device. |

Measure the label rather than trusting its packaging — a roll sold as "50 mm"
was measured at 45 mm here, which shifted every label 2.5 mm to the right until
the setting was corrected.

---

## Printer support

| Printer | `vid:pid` | Language | Sticker | Receipt |
| --- | --- | --- | --- | --- |
| Xprinter XP-T361U | `1fc9:2016` | TSPL | yes | yes |
| GEZHI micro-printer | `6868:0200` | ESC/POS | no | yes |

Stickers require a TSPL label printer; sending one to the ESC/POS receipt
printer returns `503` rather than spooling a job that would print wrong. The
printer is detected by its USB printer interface (class `0x07`), so swapping
models needs no code change — only a new entry in `LANGUAGE_BY_DEVICE` if the
model speaks something other than ESC/POS.

---

## Source

| File | Role |
| --- | --- |
| `src/print-agent/print-agent.controller.ts` | Endpoint + request validation |
| `src/print-agent/print-transport.service.ts` | Device discovery, language selection, chunked USB writes |
| `src/print-agent/sticker-tspl.ts` | Label layout, symbology, TSPL encoding |
| `src/print-agent/sticker-tspl.spec.ts` | Tests |
