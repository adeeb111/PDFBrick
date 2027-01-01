// Builds PDFBrick for a Raspberry Pi: npm run pi -> pi/dist (app/, the page, and agents/tools.json beside it, as on the
// website's branch, so what installs PDFBrick Web from there installs this too).
import { defineConfig } from 'vite';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url)), { version } = JSON.parse(readFileSync(here('../package.json'), 'utf8')) as { version: string };
const SRC = here('../src').replace(/\\/g, '/');
/** Parts of PDFBrick that are not in this version. Only what is loaded when it is used is left out; a part the editors
 *  are made with stays. */
export const OUT = new RegExp(`^(?:${[
  '(?:agent|ai|apps|capture|counter|forms|library|mindbot|onboard|packets|pair|publish|story|terminal|together|vnotes|web|workflow)/',
  'i18n/\\w+\\.json$', /* (the one that puts a picture into a PDF stays) */ 'tools/(?!convert/images-to-pdf)', 'rights/', 'reader/(?!marks)', 'notes/ask', 'workspaces/(?!edit|home|toolbox|placeholder|font|draw|sketch-check|slide|present|audience)', 'draw/fromdoc', 'viz/', 'phone/(?!share|camera|scan)',
  'office/(?:old-ppt|templates|smartart|make-ui|make-file|dashboard|ai-review)', 'text/indic-ocr', 'search/(?:folders|omni)', 'mobile/(?:install|pageedit)',
].join('|')})`);
const LEFT = '\0left-out:';
/** The names a module gives out, from its text: the stand-in gives the same ones, each doing nothing but saying it was
 *  asked for (pi-left-out, which the check of every tool listens to). */
function standIn(file: string) {
  const code = readFileSync(/\.ts$/.test(file) ? file : `${file}.ts`, 'utf8'), part = JSON.stringify(file.slice(SRC.length + 1));
  const all = new Map([...code.matchAll(/^export (async )?(?:function\*?|const|let|class) (\w+)(.*)$/gm)].map(m => [m[2], !!m[1] || /=\s*async\b|Promise</.test(m[3])]));
  return `const say = n => { dispatchEvent(new CustomEvent('pi-left-out', { detail: ${part} + ' ' + n })); };
${[...all].map(([n, later]) => `export const ${n} = ${later ? 'async ' : ''}() => say('${n}');`).join('\n')}`;
}

const FONTS = /^(?:NotoSans_|NotoSerif_|NotoSansMono_|Carlito-|Caladea-|OFL\.txt|OFL-Carlito|LICENSE-Caladea)/;
export default defineConfig({
  root: here('.'), base: './', publicDir: false, logLevel: 'warn',
  define: { __APP_VERSION__: JSON.stringify(version), __APP_BUILD__: JSON.stringify('Raspberry Pi') },
  resolve: { alias: [{ find: /^mindbot$/, replacement: here('../vendor/mindbot/index.js') }, { find: /^mindbot\/folder$/, replacement: here('../vendor/mindbot/folder.js') }] },
  plugins: [{
    name: 'pi-left-out',
    resolveDynamicImport(what, from) {
      if (typeof what !== 'string' || !from || !what.startsWith('.')) return null;
      const id = resolve(dirname(from.split('?')[0]), what).replace(/\\/g, '/');
      if (id === `${SRC}/phone/camera`) return here('./photos.ts');
      return id.startsWith(`${SRC}/`) && OUT.test(id.slice(SRC.length + 1)) ? `${LEFT}${id}.js` : null;
    },
    load(id) {
      if (!id.startsWith(LEFT)) return null;
      const file = id.slice(LEFT.length, -3); if (file.endsWith('.json')) return 'export default {};';
      return standIn(file);
    },
    generateBundle() {
      const add = (fileName: string, from: string) => this.emitFile({ type: 'asset', fileName, source: readFileSync(here(from)) });
      add('favicon.svg', '../public/favicon.svg');
      for (const f of ['LICENSE', 'THIRD-PARTY-NOTICES.md', 'THIRD-PARTY-LICENSES.txt']) add(f, `../${f}`);
      for (const f of readdirSync(here('../public/fonts'))) if (FONTS.test(f)) add(`fonts/${f}`, `../public/fonts/${f}`);
    },
    /* (its list of PDF tools, for what installs it: there are none) */
    writeBundle() { mkdirSync(here('./dist/agents'), { recursive: true }); writeFileSync(here('./dist/agents/tools.json'), `${JSON.stringify({ version, edition: 'pi', tools: [] })}\n`); },
  }],
  worker: { format: 'es' },
  build: { outDir: here('./dist/app'), emptyOutDir: true, target: 'es2022', reportCompressedSize: false, chunkSizeWarningLimit: 6000 },
  optimizeDeps: { exclude: ['@embedpdf/pdfium'] },
});
