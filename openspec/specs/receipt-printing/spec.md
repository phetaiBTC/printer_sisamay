# receipt-printing Specification

## Purpose

Print completed sales as formatted receipts on a 58mm USB thermal printer, fitting the 57mm printable width, and kick an attached cash drawer after printing.

## Requirements

### Requirement: Print a completed sale receipt

The system SHALL print a completed sale as a formatted receipt to a printer selected **by name** through the OS print spooler, using structured sale data shaped like the sales API response (`src/template/data.json`). The target printer SHALL be the name persisted in the agent config (`config.json`); the legacy fixed USB VID/PID device remains supported as a fallback transport. The printed receipt SHALL include the store header, sale metadata (sale number, date, cashier, status), line items, summary totals, payments, paid amount, and change amount.

#### Scenario: Print a sale with one or more items

- **WHEN** a print request is received with a valid sale payload containing at least one item
- **THEN** the printer outputs a receipt containing the store name, sale number, date, cashier name, every line item, the grand total, the payment method(s), the paid amount, and the change amount
- **AND** the paper is cut after printing

#### Scenario: Configured printer cannot be reached

- **WHEN** a print request is received but the configured printer cannot be reached by the spooler (or the fallback USB device cannot be opened)
- **THEN** the system rejects the request with an error and does not report success

### Requirement: Fit 57mm printable width

The receipt layout SHALL fit within the 57mm printable width of the 58mm printer (approximately 32 characters per line at Font A). Item names and amounts SHALL be aligned so that descriptions appear on the left and amounts on the right without wrapping mid-amount, and long item names SHALL wrap or truncate to stay within the line width.

#### Scenario: Long item name

- **WHEN** an item name is longer than the available line width
- **THEN** the name wraps to the next line or is truncated so that no printed line exceeds the 57mm width and the amount remains right-aligned

#### Scenario: Amounts are right-aligned

- **WHEN** the receipt renders item totals and summary rows
- **THEN** each amount is right-aligned to the paper edge and its label is left-aligned on the same line

### Requirement: Render line items with quantity and unit price

Each line item SHALL display the product name, the quantity, the unit name, the sale price per unit, and the line total. When an item has a discount greater than zero, the discount SHALL be shown for that item.

#### Scenario: Item with quantity and unit

- **WHEN** an item has quantity 2, unit "g", sale price 5000, and total 10000
- **THEN** the receipt shows the product name with a calculation line reading "2 g × 5,000" and a line total of "10,000"

#### Scenario: Item with a discount

- **WHEN** an item has a discount amount greater than zero
- **THEN** the receipt shows the discount for that item

### Requirement: Render summary totals and payments

The receipt SHALL render a summary section containing the subtotal and, when greater than zero, the discount, tax, and service charge, followed by the grand total. The receipt SHALL render each payment method with its amount, then the paid amount and the change amount. Monetary values SHALL be formatted with thousands separators.

#### Scenario: Summary omits zero-value lines

- **WHEN** the sale has a discount, tax, or service charge equal to zero
- **THEN** that line is omitted from the summary, while subtotal and grand total always appear

#### Scenario: Payment and change shown

- **WHEN** the sale has a cash payment of 5500 against a total of 5500
- **THEN** the receipt shows the payment method, an amount of "5,500", a paid amount of "5,500", and a change amount of "0"

### Requirement: Kick the cash drawer on print

After printing a sale receipt, the system SHALL send the ESC/POS cash-drawer kick command so an attached cash drawer opens.

#### Scenario: Drawer opens after print

- **WHEN** a sale receipt finishes printing
- **THEN** the cash-drawer kick command is sent before the connection is closed
