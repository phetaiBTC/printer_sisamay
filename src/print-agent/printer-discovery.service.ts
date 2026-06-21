import { Injectable } from '@nestjs/common';
import { ConfigStore } from './config-store';
import { ShellRunner } from './shell-runner';

/** One printer as reported to the frontend (matches `PrinterInfo`). */
export interface PrinterInfo {
  name: string;
  isDefault: boolean;
}

/**
 * Enumerates installed printers via the OS spooler (CUPS on Linux, the Windows
 * print spooler) and marks which one is the default.
 */
@Injectable()
export class PrinterDiscoveryService {
  constructor(
    private readonly shell: ShellRunner,
    private readonly config: ConfigStore,
  ) {}

  async listPrinters(): Promise<PrinterInfo[]> {
    const names = await this.queryNames();
    const configured = this.config.getDefaultPrinter();
    const osDefault = await this.queryOsDefault();

    // Configured default wins (if still installed), else fall back to the OS default.
    const def = configured && names.includes(configured) ? configured : osDefault;

    return names.map((name) => ({ name, isDefault: name === def }));
  }

  private async queryNames(): Promise<string[]> {
    const out =
      process.platform === 'win32'
        ? await this.shell.run('powershell', [
            '-NoProfile',
            '-Command',
            'Get-Printer | Select-Object -ExpandProperty Name',
          ])
        : await this.shell.run('lpstat', ['-e']);

    return out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
  }

  private async queryOsDefault(): Promise<string | undefined> {
    try {
      if (process.platform === 'win32') {
        const out = await this.shell.run('powershell', [
          '-NoProfile',
          '-Command',
          '(Get-CimInstance Win32_Printer -Filter "Default=true").Name',
        ]);
        return out.trim() || undefined;
      }
      // CUPS: "system default destination: NAME" or "no system default destination"
      const out = await this.shell.run('lpstat', ['-d']);
      const match = out.match(/:\s*(.+?)\s*$/m);
      return match ? match[1].trim() : undefined;
    } catch {
      return undefined;
    }
  }
}
