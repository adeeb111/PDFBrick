// Runs a test file inside the PDFBrick window over WebView2's DevTools port; prints the result as short JSON.
// usage: node cdp.mjs <test.js> [arg]   (the test's body is an async function body; `arg` and the helpers in lib.js are in scope)
//        node cdp.mjs -e "<expression>"
//        node cdp.mjs --shot out.png    (screenshot of the window)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const [mode, a, b] = process.argv.slice(2);
const targets = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = targets.find(t => t.type === 'page' && /localhost:1420|tauri/.test(t.url)) ?? targets.find(t => t.type === 'page');
if (!page) { console.log('no page'); process.exit(1); }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
let n = 0; const wait = new Map();
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } };
const send = (method, params = {}) => new Promise(r => { const id = ++n; wait.set(id, r); ws.send(JSON.stringify({ id, method, params })); });

const LIMIT = +(process.env.T_MS || 120000); const timer = setTimeout(() => { console.log('TIMEOUT ' + LIMIT); process.exit(2); }, LIMIT);
if (mode === '--gc') {
  await send('HeapProfiler.enable'); await send('HeapProfiler.collectGarbage'); await send('HeapProfiler.collectGarbage');
  const r = await send('Runtime.evaluate', { expression: 'Math.round(performance.memory.usedJSHeapSize / 1048576)', returnByValue: true });
  console.log('heap after GC MB', r.result?.result?.value);
} else if (mode === '--shot') {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(a, Buffer.from(r.result.data, 'base64')); console.log('saved', a);
} else {
  const lib = readFileSync(join(here, 'lib.js'), 'utf8');
  const body = mode === '-e' ? `return (${a});` : readFileSync(mode, 'utf8');
  const dir = JSON.stringify(process.env.PDFBRICK_TEST_DIR || '');
  const expr = `(async () => { window.__testDir = ${dir}; ${lib}\n const arg = ${JSON.stringify(mode === '-e' ? b ?? null : a ?? null)};\n try { const out = await (async () => { ${body}\n })(); return JSON.stringify({ out, errors: errs() }); } catch (e) { return JSON.stringify({ threw: String(e && e.stack || e).slice(0, 800), errors: errs() }); } })()`;
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) console.log('EXC', JSON.stringify(r.result.exceptionDetails).slice(0, 800));
  else console.log(r.result?.result?.value);
}
clearTimeout(timer); ws.close(); process.exit(0);
