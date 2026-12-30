
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';

import helmet from 'helmet';

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import {
  AppModule,
  ObserveInstrument,
} from './app.module.js';
import { assertRateLimitConfig } from './common/client-ip.js';

// Runs after app.module.js is imported, so values from .env are loaded
function loadRateLimitConfig() {
  try {
    return assertRateLimitConfig(process.env);
  } catch (error) {
    console.error(
      'Failed to start IOTNEXTSTORE API:',
      error instanceof Error ? error.message : error,
    );

    // Exit at once: open handles must not keep a misconfigured process alive
    process.exit(1);
  }
}

async function bootstrap() {
  const { trustedProxies } = loadRateLimitConfig();

  const app = await NestFactory.create<NestExpressApplication>(
    AppModule,
    {
      instrument: ObserveInstrument,
    },
  );

  // Reverse proxies allowed to report the client in X-Forwarded-For
  app.set('trust proxy', trustedProxies);

  app.use(helmet());

  app.setGlobalPrefix('api');

  const uploadDirectory = join(
    process.cwd(),
    'uploads',
  );

  mkdirSync(
    join(uploadDirectory, 'products'),
    { recursive: true },
  );

  app.useStaticAssets(uploadDirectory, {
    prefix: '/uploads/',
    setHeaders: (response) => {
      response.setHeader(
        'Cross-Origin-Resource-Policy',
        'cross-origin',
      );
    },
  });

  const webOrigin = process.env.WEB_ORIGIN;

  if (!webOrigin) {
    throw new Error('WEB_ORIGIN is required');
  }

  app.enableCors({
    origin: (origin, callback) => {
      if (!origin || origin === webOrigin) {
        callback(null, true);
        return;
      }

      callback(null, false);
    },
    credentials: true,
    methods: [
      'GET',
      'POST',
      'PUT',
      'PATCH',
      'DELETE',
      'OPTIONS',
    ],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
    ],
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const port = Number(process.env.PORT) || 3001;

  await app.listen(port);

  console.log(
    `IOTNEXTSTORE API running at http://localhost:${port}/api`,
  );

  console.log(
    `Product images available at http://localhost:${port}/uploads/products/`,
  );
}

void bootstrap().catch((error: unknown) => {
  console.error(
    'Failed to start IOTNEXTSTORE API:',
    error,
  );

  process.exitCode = 1;
});