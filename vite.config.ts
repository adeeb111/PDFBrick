import { execSync } from 'child_process';
import { defineConfig } from 'vite';
import { readFileSync, readdirSync } from 'fs';

const version = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string;
/** Fonts PDFBrick Web fetches only when text needs them: not in the first-visit offline download. */
const LAZY_FONT = /^NotoSans(SC|KR|Symbols2)_/;

// Tauri expects a fixed dev port and a relative base for the packaged app.
export default defineConfig({
  base: './',
  // which exact build this is: the commit it was made from, so every bug report names it (tester builds all say the
  // same version until a release)
  // the Microsoft Store's copy says so (Check for updates sends it to the Store, not the website)
  define: { __APP_VERSION__: JSON.stringify(version), __APP_BUILD__: JSON.stringify(build()), __STORE_BUILD__: JSON.stringify(process.env.PDFBRICK_STORE === '1') },
  // PDFBrick Web: the list of the app's own files, so the offline cache can take them all on the first visit
  plugins: [{
    name: 'offline-list',
    generateBundle(_: unknown, bundle: Record<string, unknown>) {
      // the Chinese, Korean and symbol fonts (14 MB) are left out: fetched (and then kept) only when text needs them
      // (src/text/fonts.ts LAZY_FACES)
      const fonts = (() => { try { return readdirSync(new URL('./public/fonts', import.meta.url)).filter(f => !LAZY_FONT.test(f)).map(f => `fonts/${f}`); } catch { return []; } })();
      const files = [...Object.keys(bundle).filter(f => !f.endsWith('.map') && f !== 'index.html'), ...fonts];
      (this as unknown as { emitFile(f: object): void }).emitFile({ type: 'asset', fileName: 'offline-files.json', source: JSON.stringify({ version: `${version} ${build()}`, files }) });
    },
  }],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { target: 'es2022', sourcemap: true, chunkSizeWarningLimit: 6000 },
  optimizeDeps: { exclude: ['@embedpdf/pdfium'] },
  // the benchmarks (bench/) run on their own with npm run bench, not with every test run
  // scripts/*.test.mjs use Node's own test runner (node --test, in .github/workflows/discovery.yml), not vitest
  test: { environment: 'node', exclude: ['node_modules/**', 'dist/**', 'bench/**', 'src-tauri/**', '.claude/**', 'scripts/**/*.test.mjs'] },
} as never);

function build(): string {
  const sha = process.env.GITHUB_SHA ?? (() => { try { return execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } })();
  const ref = process.env.GITHUB_REF_NAME ?? (() => { try { return execSync('git rev-parse --abbrev-ref HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } })();
  return sha ? `${ref || 'build'} ${sha.slice(0, 7)}` : 'local';
}
