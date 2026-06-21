import { Injectable } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

interface AgentConfig {
  defaultPrinter?: string;
}

/**
 * Persists agent settings to an on-disk `config.json` so the chosen default
 * printer survives a restart. Path is overridable via PRINT_AGENT_CONFIG.
 */
@Injectable()
export class ConfigStore {
  private readonly file =
    process.env.PRINT_AGENT_CONFIG || path.join(process.cwd(), 'config.json');

  private read(): AgentConfig {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8')) as AgentConfig;
    } catch {
      // Missing or corrupt file → treat as empty config.
      return {};
    }
  }

  private write(config: AgentConfig): void {
    fs.writeFileSync(this.file, JSON.stringify(config, null, 2));
  }

  getDefaultPrinter(): string | undefined {
    return this.read().defaultPrinter;
  }

  setDefaultPrinter(name: string): void {
    const config = this.read();
    config.defaultPrinter = name;
    this.write(config);
  }
}
