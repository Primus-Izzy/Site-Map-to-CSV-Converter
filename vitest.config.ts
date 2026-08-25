import { defineConfig } from 'vitest/config';
import path from 'node:path';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // On low-core machines the pooled workers starve and the run reports
    // "no tests" with RPC timeouts rather than real assertions, which reads as
    // a pass to anyone skimming. One fork is slower but deterministic.
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
    // Every test here is a pure function over plain data, so a fresh module
    // registry per file buys nothing and costs a worker round trip each time.
    // Under load those round trips time out and vitest reports "no tests",
    // which reads like a pass. One environment for the whole run avoids it.
    isolate: false,
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 20000,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
});
