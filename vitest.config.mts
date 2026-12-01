import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // On low-core machines pooled workers starve and the run reports "no tests"
    // with RPC timeouts rather than real assertions, which reads as a pass to
    // anyone skimming. One worker is slower but deterministic.
    pool: 'forks',
    maxWorkers: 1,
    // The library tests are pure functions over plain data, and the route tests
    // use unique client identifiers and hostnames, so a fresh module registry
    // per file buys nothing and costs a worker round trip each time.
    isolate: false,
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 20000,
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
});
