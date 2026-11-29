import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'url';
// Benchmarks: big synthetic files through each reader, timed, with memory measured; results in bench/results.md
export default defineConfig({
  root: fileURLToPath(new URL('..', import.meta.url)),
  test: { include: ['bench/**/*.bench.test.ts'], environment: 'happy-dom', testTimeout: 180_000, pool: 'forks', execArgv: ['--expose-gc'] },
} as never);
