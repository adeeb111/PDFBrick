// The Ask tests with MindBot answering instead of Ask's own engine (tests/mindbot/swap-engine.ts), for the trial's
// comparison: npm run test:mindbot -- <files>.
import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vite.config.ts';

export default mergeConfig(base as never, defineConfig({ test: { setupFiles: ['tests/mindbot/swap-engine.ts'] } }));
