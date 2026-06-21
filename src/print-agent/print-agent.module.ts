import { Module } from '@nestjs/common';
import { ConfigStore } from './config-store';
import { PrintAgentController } from './print-agent.controller';
import { PrinterDiscoveryService } from './printer-discovery.service';
import { PrintTransportService } from './print-transport.service';
import { DefaultShellRunner, ShellRunner } from './shell-runner';

@Module({
  controllers: [PrintAgentController],
  providers: [
    ConfigStore,
    PrinterDiscoveryService,
    PrintTransportService,
    { provide: ShellRunner, useClass: DefaultShellRunner },
  ],
})
export class PrintAgentModule {}
