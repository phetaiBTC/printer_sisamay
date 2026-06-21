import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrinterModule } from './printer/printer.module';
import { PrintAgentModule } from './print-agent/print-agent.module';

@Module({
  imports: [PrinterModule, PrintAgentModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
