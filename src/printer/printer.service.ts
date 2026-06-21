import { BadRequestException, Injectable } from '@nestjs/common';
import * as escpos from 'escpos';
import { ReceiptData } from './receipt.types';
import { buildReceipt, validateReceipt } from './receipt-format';

escpos.USB = require('escpos-usb');

@Injectable()
export class PrinterService {

  private VID = 0x6868;
  private PID = 0x0200;

  private getPrinter() {
    const device = new escpos.USB(this.VID, this.PID);
    const printer = new escpos.Printer(device);
    return { device, printer };
  }

  async testPrint(): Promise<boolean> {

    const { device, printer } = this.getPrinter();

    return new Promise((resolve, reject) => {

      device.open((err) => {

        if (err) return reject(err);

        try {

          printer.align('ct');
          printer.style('b');
          printer.size(1,1);

          printer.text('POS SYSTEM');
          printer.text('58mm USB Printer');

          printer.drawLine();

          printer.text('Test Receipt');
          printer.drawLine();
          printer.cashdraw(2);

          printer.text('Thank you');

          printer.cut();
          printer.close();

          resolve(true);

        } catch(e) {
          reject(e);
        }

      });

    });
  }

  async openDrawer(): Promise<boolean> {

    const { device, printer } = this.getPrinter();

    return new Promise((resolve, reject) => {

      device.open((err) => {

        if (err) return reject(err);

        try {

          // ESC/POS command open drawer
          printer.raw(Buffer.from([0x1b,0x70,0x00,0x19,0xfa]));

          printer.close();

          resolve(true);

        } catch(e) {
          reject(e);
        }

      });

    });

  }

  async printReceipt(sale: ReceiptData): Promise<boolean> {

    // Validate before touching hardware so we never half-print.
    const errors = validateReceipt(sale);
    if (errors.length) {
      throw new BadRequestException(errors.join('; '));
    }

    const ops = buildReceipt(sale);
    const { device, printer } = this.getPrinter();

    return new Promise((resolve, reject) => {

      device.open((err) => {

        if (err) return reject(err);

        try {

          for (const op of ops) {
            switch (op.cmd) {
              case 'align':
                printer.align(op.value);
                break;
              case 'style':
                printer.style(op.value);
                break;
              case 'text':
                printer.text(op.value);
                break;
            }
          }

          printer.cut();

          // open drawer
          printer.raw(Buffer.from([0x1b,0x70,0x00,0x19,0xfa]));

          printer.close();

          resolve(true);

        } catch(e) {
          reject(e);
        }

      });

    });

  }

}