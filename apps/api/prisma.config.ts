import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Empty fallback keeps validate/generate usable without a database
    url: process.env.DATABASE_URL ?? '',
  },
});
