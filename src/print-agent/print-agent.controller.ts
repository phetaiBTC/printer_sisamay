import { BadRequestException, Body, Controller, Get, Post } from '@nestjs/common';
import { buildReceipt, validateReceipt } from '../printer/receipt-format';
import { ConfigStore } from './config-store';
import { opsToRaster } from './receipt-raster';
import { PrinterDiscoveryService, PrinterInfo } from './printer-discovery.service';
import { PrintTransportService } from './print-transport.service';
import { toReceiptData } from './sale-adapter';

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

    // Render to a raster image so Lao text prints correctly (thermal printers
    // have no Lao codepage). See receipt-raster.ts.
    const data = opsToRaster(buildReceipt(receipt));
    await this.transport.print(printer, data);
    return { success: true };
  }
}
