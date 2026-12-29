import { defineConfig } from 'vitest/config';
import { testEnv } from './vitest.env.js';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.e2e-spec.ts'],
    env: testEnv,
  },
});
