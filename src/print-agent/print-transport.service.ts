import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import * as escpos from 'escpos';
import { PrintOp } from '../printer/receipt-format';
import { opsToRaster } from './receipt-raster';
import { opsToTspl } from './receipt-tspl';
import { ShellRunner } from './shell-runner';
import { buildStickerTspl, StickerData } from './sticker-tspl';

escpos.USB = require('escpos-usb');

/** Printer command languages this agent can speak. */
type Language = 'escpos' | 'tspl';

/**
 * Devices that do not speak ESC/POS, keyed by `vid:pid`. Label printers discard
 * ESC/POS silently — they accept the job, print nothing, and report no error —
 * so the language has to be chosen up front from the device identity.
 */
const LANGUAGE_BY_DEVICE: Record<string, Language> = {
  '1fc9:2016': 'tspl', // Xprinter XP-T361U label printer
};

/** Bytes per USB bulk transfer; large single writes overrun printer buffers. */
const CHUNK_BYTES = 4096;
/** Pause between chunks, giving the printer time to drain its buffer. */
const CHUNK_DELAY_MS = 20;

/**
 * Sends a rendered receipt to a printer. Default path is direct USB: any
 * attached device exposing a USB printer interface (class 0x07) is used, and its
 * command language is picked from {@link LANGUAGE_BY_DEVICE}, so swapping
 * between printer models needs no code change.
 *
 * Env overrides: PRINT_AGENT_USB_DEVICE=`vid:pid` (hex) pins one device,
 * PRINT_AGENT_LANGUAGE=escpos|tspl forces the language, and
 * PRINT_AGENT_TRANSPORT=cups routes through the OS spooler (`lp -o raw`).
 */
@Injectable()
export class PrintTransportService {
  constructor(private readonly shell: ShellRunner) {}

  /** Print a receipt, encoded for whichever language the target printer speaks. */
  async print(printerName: string | undefined, ops: PrintOp[]): Promise<void> {
    return this.dispatch(printerName, (language) => this.encode(ops, language));
  }

  /**
   * Print a barcode sticker. TSPL only — ESC/POS receipt printers have no
   * concept of a fixed-size label, so this fails loudly rather than spooling a
   * job that would come out wrong.
   */
  async printSticker(
    printerName: string | undefined,
    sticker: StickerData,
  ): Promise<void> {
    return this.dispatch(printerName, (language) => {
      if (language !== 'tspl') {
        throw new ServiceUnavailableException(
          'Sticker printing needs a TSPL label printer; the attached printer speaks ESC/POS.',
        );
      }
      return buildStickerTspl(sticker);
    });
  }

  private async dispatch(
    printerName: string | undefined,
    encode: (language: Language) => Buffer,
  ): Promise<void> {
    // Default to the direct USB device (the printer this app ships with).
    // Set PRINT_AGENT_TRANSPORT=cups to route through the OS spooler instead.
    if (process.env.PRINT_AGENT_TRANSPORT !== 'cups') {
      return this.printUsb(encode);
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
    await this.shell.runWithInput('lp', args, encode(this.language()));
  }

  /** Language override, if the operator forced one. */
  private language(deviceKey?: string): Language {
    const forced = process.env.PRINT_AGENT_LANGUAGE?.trim().toLowerCase();
    if (forced === 'escpos' || forced === 'tspl') return forced;
    return (deviceKey && LANGUAGE_BY_DEVICE[deviceKey]) || 'escpos';
  }

  private encode(ops: PrintOp[], language: Language): Buffer {
    return language === 'tspl' ? opsToTspl(ops) : opsToRaster(ops);
  }

  /**
   * Resolve the USB device to print to: the one pinned by PRINT_AGENT_USB_DEVICE
   * when set, otherwise the first attached device with a printer interface.
   */
  private openUsbDevice(): escpos.USB {
    const pinned = process.env.PRINT_AGENT_USB_DEVICE?.trim();
    if (pinned) {
      const [vid, pid] = pinned.split(':').map((h) => parseInt(h, 16));
      if (!vid || !pid) {
        throw new Error(
          `PRINT_AGENT_USB_DEVICE must be "vid:pid" in hex, got "${pinned}"`,
        );
      }
      try {
        return new escpos.USB(vid, pid);
      } catch {
        throw new ServiceUnavailableException(
          `Printer ${pinned} is not connected. Check the USB cable, or unset PRINT_AGENT_USB_DEVICE to auto-detect.`,
        );
      }
    }

    const found = escpos.USB.findPrinter();
    if (!found?.length) {
      throw new ServiceUnavailableException(
        'No USB printer found. Check that the printer is plugged in and powered on.',
      );
    }
    return new escpos.USB(found[0]);
  }

  /** `vid:pid` of an opened device, in the same hex form as the env override. */
  private deviceKey(device: escpos.USB): string {
    const d = device.device?.deviceDescriptor;
    if (!d) return '';
    const hex = (n: number) => n.toString(16).padStart(4, '0');
    return `${hex(d.idVendor)}:${hex(d.idProduct)}`;
  }

  /** Write raw bytes straight to the USB device, in printer-sized chunks. */
  private async printUsb(encode: (language: Language) => Buffer): Promise<void> {
    const device = this.openUsbDevice();
    const data = encode(this.language(this.deviceKey(device)));

    await new Promise<void>((resolve, reject) =>
      device.open((err: unknown) => (err ? reject(err) : resolve())),
    );

    try {
      // One bulk transfer per chunk, each awaited: a single large write can
      // overrun the printer's buffer, and errors surface here rather than being
      // dropped on the floor while the caller is told the job succeeded.
      for (let i = 0; i < data.length; i += CHUNK_BYTES) {
        const chunk = data.subarray(i, i + CHUNK_BYTES);
        await new Promise<void>((resolve, reject) =>
          device.write(chunk, (err: unknown) => (err ? reject(err) : resolve())),
        );
        await new Promise((r) => setTimeout(r, CHUNK_DELAY_MS));
      }
    } finally {
      device.close();
    }
  }
}
