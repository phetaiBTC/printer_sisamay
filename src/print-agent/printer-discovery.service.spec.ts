import { ConfigStore } from './config-store';
import { PrinterDiscoveryService } from './printer-discovery.service';
import { ShellRunner } from './shell-runner';

// Linux/CUPS responses — tests run on linux (process.platform === 'linux').
class FakeShell extends ShellRunner {
  constructor(
    private readonly names: string[],
    private readonly osDefault = '',
  ) {
    super();
  }
  run(_cmd: string, args: string[]): Promise<string> {
    if (args.includes('-e')) return Promise.resolve(this.names.join('\n') + '\n');
    if (args.includes('-d')) {
      return Promise.resolve(
        this.osDefault
          ? `system default destination: ${this.osDefault}`
          : 'no system default destination',
      );
    }
    return Promise.resolve('');
  }
  runWithInput(): Promise<void> {
    return Promise.resolve();
  }
}

const stubConfig = (defaultPrinter?: string) =>
  ({ getDefaultPrinter: () => defaultPrinter }) as unknown as ConfigStore;

describe('PrinterDiscoveryService', () => {
  it('lists installed printers', async () => {
    const svc = new PrinterDiscoveryService(
      new FakeShell(['Kitchen', 'Cashier']),
      stubConfig(),
    );
    const printers = await svc.listPrinters();
    expect(printers.map((p) => p.name)).toEqual(['Kitchen', 'Cashier']);
  });

  it('marks the configured printer as default', async () => {
    const svc = new PrinterDiscoveryService(
      new FakeShell(['Kitchen', 'Cashier'], 'Kitchen'),
      stubConfig('Cashier'),
    );
    const printers = await svc.listPrinters();
    expect(printers.find((p) => p.isDefault)?.name).toBe('Cashier');
    expect(printers.filter((p) => p.isDefault)).toHaveLength(1);
  });

  it('falls back to the OS default when none is configured', async () => {
    const svc = new PrinterDiscoveryService(
      new FakeShell(['Kitchen', 'Cashier'], 'Kitchen'),
      stubConfig(),
    );
    const printers = await svc.listPrinters();
    expect(printers.find((p) => p.isDefault)?.name).toBe('Kitchen');
  });

  it('returns an empty array when no printers are installed', async () => {
    const svc = new PrinterDiscoveryService(new FakeShell([]), stubConfig());
    expect(await svc.listPrinters()).toEqual([]);
  });
});
