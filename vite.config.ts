import { defineConfig } from 'vite';
import { readFileSync } from 'fs';

const version = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string;

// Tauri expects a fixed dev port and a relative base for the packaged app.
export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) },
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 6000 },
  optimizeDeps: { exclude: ['@embedpdf/pdfium'] },
  // the benchmarks (bench/) run on their own with npm run bench, not with every test run
  test: { environment: 'node', exclude: ['node_modules/**', 'dist/**', 'bench/**', 'src-tauri/**'] },
} as never);
