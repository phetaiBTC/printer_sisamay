## MODIFIED Requirements

### Requirement: Print a completed sale receipt

The system SHALL print a completed sale as a formatted receipt to a printer selected **by name** through the OS print spooler, using structured sale data shaped like the sales API response (`src/template/data.json`). The target printer SHALL be the name persisted in the agent config (`config.json`); the legacy fixed USB VID/PID device remains supported as a fallback transport. The printed receipt SHALL include the store header, sale metadata (sale number, date, cashier, status), line items, summary totals, payments, paid amount, and change amount.

#### Scenario: Print a sale with one or more items

- **WHEN** a print request is received with a valid sale payload containing at least one item
- **THEN** the printer outputs a receipt containing the store name, sale number, date, cashier name, every line item, the grand total, the payment method(s), the paid amount, and the change amount
- **AND** the paper is cut after printing

#### Scenario: Configured printer cannot be reached

- **WHEN** a print request is received but the configured printer cannot be reached by the spooler (or the fallback USB device cannot be opened)
- **THEN** the system rejects the request with an error and does not report success
