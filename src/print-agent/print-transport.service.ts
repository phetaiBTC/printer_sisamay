import { Injectable } from '@nestjs/common';
import * as escpos from 'escpos';
import { ShellRunner } from './shell-runner';

escpos.USB = require('escpos-usb');

/**
 * Sends raw ESC/POS bytes to a printer. Default path is the fixed USB device
 * (VID/PID), matching the bundled thermal printer. Set PRINT_AGENT_TRANSPORT=cups
 * to route through the OS spooler by name (CUPS `lp -o raw`) instead.
 */
@Injectable()
export class PrintTransportService {
  private readonly USB_VID = 0x6868;
  private readonly USB_PID = 0x0200;

  constructor(private readonly shell: ShellRunner) {}

  async print(printerName: string | undefined, data: Buffer): Promise<void> {
    // Default to the direct USB device (the printer this app ships with).
    // Set PRINT_AGENT_TRANSPORT=cups to route through the OS spooler instead.
    if (process.env.PRINT_AGENT_TRANSPORT !== 'cups') {
      return this.printUsbRaw(data);
    }
    if (process.platform === 'win32') {
      // Raw passthrough on the Windows spooler needs host-specific setup;
      // use the USB fallback (PRINT_AGENT_TRANSPORT=usb) on Windows for now.
      throw new Error(
        'Spooler raw printing is not implemented on Windows; set PRINT_AGENT_TRANSPORT=usb',
      );
    }
    // CUPS: send the job verbatim. Target the named queue when one is given,
    // otherwise let CUPS route to the system default destination.
    const args = printerName ? ['-d', printerName, '-o', 'raw'] : ['-o', 'raw'];
    await this.shell.runWithInput('lp', args, data);
  }

  /** Fallback transport: write raw bytes straight to the fixed USB device. */
  private printUsbRaw(data: Buffer): Promise<void> {
    const device = new escpos.USB(this.USB_VID, this.USB_PID);
    const printer = new escpos.Printer(device);
    return new Promise((resolve, reject) => {
      device.open((err: unknown) => {
        if (err) return reject(err);
        try {
          printer.raw(data);
          printer.close();
          resolve();
        } catch (e) {
          reject(e);
        }
      });
    });
  }
}
