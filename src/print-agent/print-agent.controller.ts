import { BadRequestException, Body, Controller, Get, Post } from '@nestjs/common';
import { buildReceipt, validateReceipt } from '../printer/receipt-format';
import { ConfigStore } from './config-store';
import { PrinterDiscoveryService, PrinterInfo } from './printer-discovery.service';
import { PrintTransportService } from './print-transport.service';
import { toReceiptData } from './sale-adapter';
import { MAX_COPIES } from './sticker-tspl';

/**
 * Implements the Print Agent contract called by the frontend `servicePrintAgent`:
 *   GET  /printers
 *   POST /settings/printer  { defaultPrinter }
 *   POST /print/receipt     { sale }
 */
@Controller()
export class PrintAgentController {
  constructor(
    private readonly discovery: PrinterDiscoveryService,
    private readonly config: ConfigStore,
    private readonly transport: PrintTransportService,
  ) {}

  @Get('printers')
  async printers(): Promise<PrinterInfo[]> {
    return this.discovery.listPrinters();
  }

  @Post('settings/printer')
  saveDefaultPrinter(@Body() body: { defaultPrinter?: string }) {
    const name = body?.defaultPrinter?.trim();
    if (!name) {
      throw new BadRequestException('defaultPrinter is required');
    }
    this.config.setDefaultPrinter(name);
    return { success: true, defaultPrinter: name };
  }

  @Post('print/receipt')
  async printReceipt(@Body() body: { sale?: unknown }) {
    const receipt = toReceiptData(body?.sale);

    const errors = validateReceipt(receipt);
    if (errors.length) {
      throw new BadRequestException(errors.join('; '));
    }

    // No printer name required: a configured default is used when present,
    // otherwise the transport falls back to the OS default printer.
    const printer = this.config.getDefaultPrinter();

    // The transport encodes the ops for whichever printer language the attached
    // device speaks (ESC/POS or TSPL) — both render Lao as a raster image, since
    // thermal printers have no Lao codepage. See receipt-raster.ts.
    await this.transport.print(printer, buildReceipt(receipt));
    return { success: true };
  }

  /** Print a 50x30mm price/barcode sticker on the label printer. */
  @Post('print/sticker')
  async printSticker(
    @Body()
    body: {
      barcode?: string;
      price?: number;
      currency?: string;
      quantity?: number;
    },
  ) {
    const barcode = body?.barcode?.trim();
    if (!barcode) {
      throw new BadRequestException('barcode is required');
    }
    const price = Number(body?.price);
    if (!Number.isFinite(price) || price < 0) {
      throw new BadRequestException('price must be a non-negative number');
    }
    const quantity = body?.quantity === undefined ? 1 : Number(body.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_COPIES) {
      throw new BadRequestException(
        `quantity must be a whole number between 1 and ${MAX_COPIES}`,
      );
    }

    try {
      await this.transport.printSticker(this.config.getDefaultPrinter(), {
        barcode,
        price,
        currency: body?.currency,
        quantity,
      });
    } catch (e) {
      // Content the barcode symbology cannot encode is a client mistake, not an
      // agent fault; everything else (no printer, USB failure) passes through.
      if (e instanceof Error && /barcode|quantity/.test(e.message)) {
        throw new BadRequestException(e.message);
      }
      throw e;
    }
    return { success: true, quantity };
  }
}
