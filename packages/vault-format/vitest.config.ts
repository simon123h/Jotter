import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@jotter/shared': fileURLToPath(new URL('../shared', import.meta.url)) } },
  test: {
    environment: 'node',
    include: ['src/**/*.spec.ts'],
    coverage: { reporter: ['text-summary', 'lcov'], include: ['src/**'], exclude: ['src/**/*.spec.ts'] },
  },
});
