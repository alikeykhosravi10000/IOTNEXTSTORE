import { defineConfig } from 'vitest/config';
import { testEnv } from './vitest.env.js';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    env: testEnv,
  },
});
