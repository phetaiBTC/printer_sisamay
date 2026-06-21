import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // The browser POS frontend calls this agent from a different origin.
  app.enableCors();

  // Port is overridable via env; the agent binds to localhost on the POS host.
  const port = Number(process.env.PRINT_AGENT_PORT ?? 18080);
  await app.listen(port, '127.0.0.1');
}
bootstrap();
