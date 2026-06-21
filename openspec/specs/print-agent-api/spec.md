# print-agent-api Specification

## Purpose

Provide a local, browser-accessible print agent HTTP API that lists installed printers, persists a chosen default printer, and prints sale receipts to the configured printer without requiring authentication.

## Requirements

### Requirement: List installed printers

The agent SHALL expose `GET /printers` returning a JSON array of installed printers, each with a `name` (string) and `isDefault` (boolean). The printer marked `isDefault` SHALL be the one persisted in the agent config; if none is persisted, the OS default printer (if any) SHALL be marked instead. The endpoint SHALL respond quickly so the frontend can use it as an availability probe.

#### Scenario: Printers are available

- **WHEN** the frontend sends `GET /printers`
- **THEN** the agent responds 200 with an array of `{ name, isDefault }` objects for every installed printer
- **AND** exactly one entry is marked `isDefault` when a default exists

#### Scenario: No printers installed

- **WHEN** no printers are installed on the host
- **THEN** the agent responds 200 with an empty array

### Requirement: Persist the default printer

The agent SHALL expose `POST /settings/printer` accepting a JSON body `{ defaultPrinter: string }` and SHALL persist the chosen printer name to an on-disk `config.json`. The persisted value SHALL survive an agent restart and SHALL be used as the target for `POST /print/receipt`.

#### Scenario: Save a default printer

- **WHEN** the frontend sends `POST /settings/printer` with `{ "defaultPrinter": "EPSON-TM-T82" }`
- **THEN** the agent writes that name to `config.json` and responds with success
- **AND** a subsequent `GET /printers` marks `EPSON-TM-T82` as `isDefault`

#### Scenario: Missing printer name

- **WHEN** the body has no `defaultPrinter` (or it is empty)
- **THEN** the agent responds with a 400 error and does not overwrite the persisted config

### Requirement: Print a receipt to the configured printer

The agent SHALL expose `POST /print/receipt` accepting a JSON body `{ sale }` where `sale` is the frontend `SaleOrderResponseDto`. The agent SHALL render the sale to an ESC/POS receipt and send it to the printer name persisted in `config.json`. The request SHALL NOT carry the target printer; the agent resolves it from config.

#### Scenario: Print with a configured default printer

- **WHEN** the frontend sends `POST /print/receipt` with `{ sale }` and a default printer is configured
- **THEN** the agent renders the receipt and prints it to the configured printer
- **AND** responds with success

#### Scenario: No default printer configured

- **WHEN** `POST /print/receipt` is called but no default printer has been saved
- **THEN** the agent responds with an error indicating no printer is configured and does not attempt to print

### Requirement: Browser-accessible, auth-free contract

The agent SHALL enable CORS so the browser frontend on a different origin can call every endpoint, and SHALL NOT require Authorization or branch headers. The agent SHALL listen on port 18080 by default, overridable via environment variable.

#### Scenario: Cross-origin request from the frontend

- **WHEN** the browser frontend on another origin calls any agent endpoint
- **THEN** the response includes CORS headers permitting the call
- **AND** the call succeeds without any Authorization or x-branch-id header

#### Scenario: Port override

- **WHEN** the agent starts with the port environment variable set
- **THEN** it listens on that port instead of 18080
