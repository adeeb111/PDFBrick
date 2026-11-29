import { defineConfig } from 'vite';

// Tauri expects a fixed dev port and a relative base for the packaged app.
export default defineConfig({
  base: './',
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 6000 },
  optimizeDeps: { exclude: ['@embedpdf/pdfium'] },
  // the benchmarks (bench/) run on their own with npm run bench, not with every test run
  test: { environment: 'node', exclude: ['node_modules/**', 'dist/**', 'bench/**', 'src-tauri/**'] },
} as never);
