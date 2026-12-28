// Builds the kit into one folder: npm run kit -> kit/dist (kit.js, worker.js, and the parts loaded when used).
import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { libheifLicence } from '../scripts/libheif-licence.mjs';
import { kitNotices } from '../scripts/kit-notices.mjs';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url)), { version } = JSON.parse(readFileSync(here('../package.json'), 'utf8')) as { version: string };
export default defineConfig({
  root: here('.'), base: './', publicDir: false, logLevel: 'warn',
  plugins: [libheifLicence('parts'), {
    /* (what the folder is, for Node, and the licences that must go where it goes) */
    name: 'kit-folder', generateBundle(_o, bundle) {
      this.emitFile({ type: 'asset', fileName: 'package.json', source: `${JSON.stringify({ name: 'pdfbrick-kit', version, type: 'module', main: './kit.js', exports: './kit.js', license: 'Apache-2.0', engines: { node: '>=22' } }, null, 2)}\n` });
      const used = new Set(Object.values(bundle).flatMap(c => (c.type === 'chunk' ? c.moduleIds : [])).map(id => /.*\/node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(id.replace(/\\/g, '/'))?.[1]).filter(p => p !== undefined));
      this.emitFile({ type: 'asset', fileName: 'THIRD-PARTY-NOTICES.md', source: kitNotices(readFileSync(here('../THIRD-PARTY-NOTICES.md'), 'utf8'), used) });
      for (const f of ['LICENSE', 'THIRD-PARTY-LICENSES.txt']) this.emitFile({ type: 'asset', fileName: f, source: readFileSync(here(`../${f}`)) });
      /* (HarfBuzz, which proves a word with its font, looks for its program beside its code under this name) */
      this.emitFile({ type: 'asset', fileName: 'parts/harfbuzz.wasm', source: readFileSync(here('../node_modules/harfbuzzjs/dist/harfbuzz.wasm')) });
      this.emitFile({ type: 'asset', fileName: 'parts/NotoSans-LICENSE.txt', source: readFileSync(here('../public/fonts/OFL.txt')) });
    },
  }],
  define: { __KIT_VERSION__: JSON.stringify(version) },
  /* (built as for a server: no code that loads parts through a page's <link> tags) */
  ssr: { noExternal: true, target: 'webworker' },
  build: {
    ssr: true, ssrEmitAssets: true, minify: true,
    outDir: here('./dist'), emptyOutDir: true, target: 'es2022', modulePreload: false, assetsInlineLimit: 0, reportCompressedSize: false, chunkSizeWarningLimit: 4000,
    rollupOptions: { input: { kit: here('./src/index.ts'), worker: here('./src/own-worker.ts') }, preserveEntrySignatures: 'strict', external: [/^node:/], output: { entryFileNames: '[name].js', chunkFileNames: 'parts/[name]-[hash].js', assetFileNames: 'parts/[name]-[hash][extname]' } },
  },
  /* (a file beside the code, such as PDFium's: found from the code that asks for it, wherever the folder is put) */
  experimental: { renderBuiltUrl: (file, { hostId }) => ({ runtime: `new URL(${JSON.stringify(`${hostId.includes('/') ? '../' : './'}${file}`)}, import.meta.url).href` }) },
});
