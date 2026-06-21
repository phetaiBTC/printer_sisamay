import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ConfigStore } from './config-store';

describe('ConfigStore', () => {
  let file: string;

  beforeEach(() => {
    file = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), 'print-agent-')),
      'config.json',
    );
    process.env.PRINT_AGENT_CONFIG = file;
  });

  afterEach(() => {
    delete process.env.PRINT_AGENT_CONFIG;
  });

  it('returns undefined when no config file exists', () => {
    expect(new ConfigStore().getDefaultPrinter()).toBeUndefined();
  });

  it('persists and reads back the default printer', () => {
    const store = new ConfigStore();
    store.setDefaultPrinter('EPSON-TM-T82');
    expect(store.getDefaultPrinter()).toBe('EPSON-TM-T82');
    // Survives a "restart" — a fresh instance reads the same file.
    expect(new ConfigStore().getDefaultPrinter()).toBe('EPSON-TM-T82');
  });

  it('tolerates a corrupt config file', () => {
    fs.writeFileSync(file, '{ not valid json');
    expect(new ConfigStore().getDefaultPrinter()).toBeUndefined();
  });
});
