import { defineConfig } from 'vite';

// Tauri expects a fixed dev port and a relative base for the packaged app.
export default defineConfig({
  base: './',
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 6000 },
  optimizeDeps: { exclude: ['@embedpdf/pdfium'] },
  test: { environment: 'node' },
} as never);
