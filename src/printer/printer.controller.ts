import { Body, Controller, Post } from '@nestjs/common';
import { PrinterService } from './printer.service';
import { ReceiptData } from './receipt.types';

@Controller('printer')
export class PrinterController {

  constructor(private readonly printerService: PrinterService) {}

  @Post('test')
  async test() {
    await this.printerService.testPrint();
    return { success: true };
  }

  @Post('drawer')
  async drawer() {
    await this.printerService.openDrawer();
    return { success: true };
  }

  @Post('receipt')
  async receipt(@Body() body: { data?: ReceiptData } & Partial<ReceiptData>) {
    // Accept either the raw sales API envelope ({ data: {...} }) or the bare sale object.
    const sale = (body?.data ?? body) as ReceiptData;
    await this.printerService.printReceipt(sale);
    return { success: true };
  }

}