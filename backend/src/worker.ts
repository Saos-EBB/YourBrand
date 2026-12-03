import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { WorkerModule } from './worker.module';
import { describeTenantInfra } from './common/tenant/tenant-infra.helper';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();
  new Logger('Worker').log(
    'Worker gestartet — verbunden mit DB und Redis, wartet auf Jobs.',
  );
  new Logger('Tenant').log(describeTenantInfra());
}

bootstrap().catch((err) => {
  new Logger('Worker').error(
    err instanceof Error ? (err.stack ?? err.message) : String(err),
  );
  process.exit(1);
});
