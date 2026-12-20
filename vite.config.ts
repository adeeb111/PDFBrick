import { execSync } from 'child_process';
import { defineConfig } from 'vite';
import { readFileSync, readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { knows } from './scripts/knows.mjs';

const version = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string;
/** Fonts PDFBrick Web fetches only when text needs them: not in the first-visit offline download. */
/* fetched only when text needs them (a Word file in Calibri or Cambria on a PC without them: Carlito, Caladea) */
const LAZY_FONT = /^(NotoSans(SC|KR|Symbols2)_|Carlito-|Caladea-)/;

/* MindBot's meaning model (3.9 MB) is read beside the chunk that reads it (./meaning-table/table.bin): every chunk
   goes to assets/, so the model goes to assets/meaning-table/ once. The dev server serves it from vendor/mindbot/c/. */
const meaningTable = () => ({ name: 'mindbot-meaning-table', apply: 'build' as const, generateBundle(this: { emitFile(f: object): string }) { this.emitFile({ type: 'asset', fileName: 'assets/meaning-table/table.bin', source: readFileSync(new URL('./vendor/mindbot/c/meaning-table/table.bin', import.meta.url)) }); } });

// Tauri expects a fixed dev port and a relative base for the packaged app.
export default defineConfig({
  base: './',
  // which exact build this is: the commit it was made from, so every bug report names it (tester builds all say the
  // same version until a release)
  define: { __APP_VERSION__: JSON.stringify(version), __APP_BUILD__: JSON.stringify(build()) },
  // PDFBrick Web: the list of the app's own files, so the offline cache can take them all on the first visit
  plugins: [knowsPlugin(), meaningTable(), {
    name: 'offline-list',
    generateBundle(_: unknown, bundle: Record<string, unknown>) {
      // the Chinese, Korean and symbol fonts (14 MB) are left out: fetched (and then kept) only when text needs them
      // (src/text/fonts.ts LAZY_FACES)
      const fonts = (() => { try { return readdirSync(new URL('./public/fonts', import.meta.url)).filter(f => !LAZY_FONT.test(f)).map(f => `fonts/${f}`); } catch { return []; } })();
      const files = [...Object.keys(bundle).filter(f => !f.endsWith('.map') && f !== 'index.html'), ...fonts];
      (this as unknown as { emitFile(f: object): void }).emitFile({ type: 'asset', fileName: 'offline-files.json', source: JSON.stringify({ version: `${version} ${build()}`, files }) });
    },
  }],
  /* MindBot's worker (src/mindbot/worker.ts): ES modules, so MindBot's parts still load only when a question needs
     them; it reaches app-knows.ts, which names the app's knowledge (read on the page, never in the worker) */
  worker: { format: 'es', plugins: () => [knowsPlugin()] },
  /* MindBot, built from one pinned commit (vendor/MINDBOT-PIN.md): the engine behind Ask in the trial */
  resolve: { alias: [{ find: /^mindbot$/, replacement: fileURLToPath(new URL('./vendor/mindbot/index.js', import.meta.url)) }, { find: /^mindbot\/folder$/, replacement: fileURLToPath(new URL('./vendor/mindbot/folder.js', import.meta.url)) }, { find: /^mindbot\/door$/, replacement: fileURLToPath(new URL('./vendor/mindbot/door.js', import.meta.url)) }, { find: /^mindbot\/ui$/, replacement: fileURLToPath(new URL('./vendor/mindbot/ui.js', import.meta.url)) }, { find: /^mindbot\/models$/, replacement: fileURLToPath(new URL('./vendor/mindbot/models.js', import.meta.url)) }] },
  clearScreen: false,
  // worktrees under .claude/ and Rust's build folder change all the time: watching them reloaded the app endlessly
  server: { port: 1420, strictPort: true, watch: { ignored: ['**/.claude/**', '**/src-tauri/target/**'] } },
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 6000 },
  optimizeDeps: { exclude: ['@embedpdf/pdfium'] },
  // the benchmarks (bench/) run on their own with npm run bench, not with every test run
  // a test that hangs stops after 20 s (a busy PC needs more than the usual 5 for the largest Word files)
  test: { environment: 'node', testTimeout: 20_000, exclude: ['node_modules/**', 'dist/**', 'bench/**', 'src-tauri/**', '.claude/**'] },
} as never);

/** What Ask PDFBrick knows of PDFBrick: its documents and source, as they are when the app is built. */
function knowsPlugin() {
  return {
    name: 'pdfbrick-knows',
    resolveId: (id: string) => (id === 'virtual:pdfbrick-knows' ? '\0pdfbrick-knows.json' : undefined),
    load: (id: string) => (id === '\0pdfbrick-knows.json' ? JSON.stringify(knows(fileURLToPath(new URL('.', import.meta.url)))) : undefined),
  };
}

function build(): string {
  const sha = process.env.GITHUB_SHA ?? (() => { try { return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } })();
  const ref = process.env.GITHUB_REF_NAME ?? (() => { try { return execSync('git rev-parse --abbrev-ref HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } })();
  return sha ? `${ref || 'build'} ${sha.slice(0, 7)}` : 'local';
}
