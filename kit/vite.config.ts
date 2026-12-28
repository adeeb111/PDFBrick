// Builds the kit into one folder: npm run kit -> kit/dist (kit.js, worker.js, and the parts loaded when used).
import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url)), { version } = JSON.parse(readFileSync(here('../package.json'), 'utf8')) as { version: string };
export default defineConfig({
  root: here('.'), base: './', publicDir: false, logLevel: 'warn',
  define: { __KIT_VERSION__: JSON.stringify(version) },
  /* (built as for a server: no code that loads parts through a page's <link> tags) */
  ssr: { noExternal: true, target: 'webworker' },
  build: {
    ssr: true, ssrEmitAssets: true, minify: true,
    outDir: here('./dist'), emptyOutDir: true, target: 'es2022', modulePreload: false, assetsInlineLimit: 0, reportCompressedSize: false, chunkSizeWarningLimit: 4000,
    rollupOptions: { input: { kit: here('./src/index.ts'), worker: here('./src/worker.ts') }, preserveEntrySignatures: 'strict', external: [/^node:/], output: { entryFileNames: '[name].js', chunkFileNames: 'parts/[name]-[hash].js', assetFileNames: 'parts/[name]-[hash][extname]' } },
  },
  experimental: { renderBuiltUrl: () => ({ relative: true }) },
});
