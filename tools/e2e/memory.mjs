// Opens, shows, changes and closes a PDF over and over in a real browser (Edge or Chrome), and fails when what is kept
// grows with the number of files: JavaScript memory, the files' bytes, the PDF engine's memory, the page's elements,
// the page pictures. Then a large file, and the engine has to give its memory back once nothing is open.
// The process's own size is shown, not judged: a browser keeps decoded pictures until the PC is short of memory.
// usage: npm run memory [files]        (CHROME=path\to\browser to choose one)
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib';
import { createServer } from 'vite';

const FILES = Math.max(10, Number(process.argv[2]) || 30), FIRST = 5;
const MB = 1048576, rest = ms => new Promise(r => setTimeout(r, ms));
/** The most each may grow from the fifth file to the last (MB, or a count). */
const GROW = { heap: 8, buffers: 24, engine: 32, nodes: 1500, listeners: 60 };
/** The most the engine may hold once every file has been closed for a while (a new one takes about 18 MB). */
const RESTED = 40;
/** The most the page's buffers may hold then: no closed file's bytes (the app's own take about 20 MB). */
const BUFFERS = 45;

const browser = [process.env.CHROME, ...(process.env.CHROME ? [] : [
  ...['ProgramFiles', 'ProgramFiles(x86)', 'LOCALAPPDATA'].flatMap(k => process.env[k] ? [join(process.env[k], 'Google/Chrome/Application/chrome.exe'), join(process.env[k], 'Microsoft/Edge/Application/msedge.exe')] : []),
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium', '/usr/bin/microsoft-edge', '/usr/bin/microsoft-edge-stable',
  '/var/lib/flatpak/exports/bin/com.google.Chrome', '/var/lib/flatpak/exports/bin/org.chromium.Chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'])].find(p => p && existsSync(p) && statSync(p).isFile());
if (!browser) { console.error(process.env.CHROME ? `CHROME is not a program: ${process.env.CHROME}` : 'No Chrome or Edge found: give its path in CHROME.'); process.exit(1); }

/** A PDF of `pages` pages, each with words and a picture of its own of `side` x `side` (three bytes a dot, not packed). */
async function pdf(pages, side) {
  const d = await PDFDocument.create(), font = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const p = d.addPage([612, 792]);
    for (let l = 0; l < 30; l++) p.drawText(`Page ${i + 1}, line ${l + 1}: ordinary words and 1,234.50`, { x: 50, y: 740 - l * 14, size: 11, font });
    const pic = d.context.register(d.context.stream(randomBytes(side * side * 3), { Type: 'XObject', Subtype: 'Image', Width: side, Height: side, ColorSpace: 'DeviceRGB', BitsPerComponent: 8 }));
    p.node.setXObject(PDFName.of('Pic'), pic);
    p.node.addContentStream(d.context.register(d.context.stream('q 200 0 0 200 50 60 cm /Pic Do Q')));
  }
  return Buffer.from(await d.save());
}
const files = { small: await pdf(6, 800), big: await pdf(16, 1400) };

const server = await createServer({ logLevel: 'error', server: { port: 0, strictPort: false, host: '127.0.0.1' }, plugins: [{ name: 'soak', configureServer(s) {
  s.middlewares.use('/__soak', (q, r) => { const f = files[q.url.slice(1).split('?')[0]]; r.statusCode = f ? 200 : 404; r.end(f); });
} }] });
await server.listen();
const address = `http://127.0.0.1:${server.httpServer.address().port}/`;
const profile = mkdtempSync(join(tmpdir(), 'pdfbrick-memory-'));
const child = spawn(browser, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--window-size=1280,900', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' });
let code = 1, over = false;
child.on('error', e => { if (over) return; console.error(`${browser} could not be started: ${e.message}`); void end(); });
const limit = setTimeout(() => { console.error('Took longer than 10 minutes.'); void end(); }, 600_000);
async function end() {
  if (over) return; over = true;
  clearTimeout(limit); child.kill(); await server.close().catch(() => {}); await rest(500);
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* the browser still has it */ }
  process.exit(code);
}

try {
  const at = join(profile, 'DevToolsActivePort');
  for (let i = 0; !existsSync(at); i++) { if (i > 150) throw new Error('the browser did not start'); await rest(200); }
  await rest(200);
  const [port, path] = readFileSync(at, 'utf8').split('\n');
  const ws = new WebSocket(`ws://127.0.0.1:${port}${path.trim()}`); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let n = 0; const waiting = new Map(), workers = new Set();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w?.no(new Error(m.error.message)); else w?.ok(m.result); }
    else if (m.method === 'Target.attachedToTarget' && m.params.targetInfo.type === 'worker') workers.add(m.params.sessionId);
    else if (m.method === 'Target.detachedFromTarget') { workers.delete(m.params.sessionId); for (const [id, w] of waiting) if (w.session === m.params.sessionId) { waiting.delete(id); w.no(new Error('ended')); } }
  };
  const send = (method, params = {}, session) => new Promise((ok, no) => { const id = ++n; waiting.set(id, { ok, no, session }); ws.send(JSON.stringify({ id, method, params, ...(session ? { sessionId: session } : {}) })); });
  const { targetId } = await send('Target.createTarget', { url: address });
  const { sessionId: page } = await send('Target.attachToTarget', { targetId, flatten: true });
  await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, page);
  await send('Performance.enable', {}, page);
  const run = async expression => {
    const r = await send('Runtime.evaluate', { expression: `(async () => { const s = await import('/src/app/state.ts'), a = await import('/src/app/actions.ts'), o = await import('/src/core/ops.ts'); ${expression} })()`, awaitPromise: true, returnByValue: true }, page);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  const cycle = which => run(`
    const wait = ms => new Promise(r => setTimeout(r, ms)), bytes = new Uint8Array(await (await fetch('/__soak/${which}')).arrayBuffer());
    const had = s.controller.list().length; await a.openFiles([{ name: '${which}.pdf', bytes }]);
    const id = s.state.activeDoc; if (!id || s.controller.list().length !== had + 1) throw new Error('the file did not open');
    for (const w of ['home', 'edit', 'inspect', 'home']) { s.state.workspace = w; s.refresh('chrome', 'workspace', 'doc', 'status'); await wait(200); }
    for (let i = 0; i < 6; i++) await s.renderer.page(id, i, 1.5);
    await s.controller.apply(id, o.rotate([0], 90)); await wait(200); await a.closeDoc(id, true);`);
  /** A worker's WebAssembly memory, in MB (0 for one that has none, or has ended). */
  const engineOf = async w => {
    try {
      const { result } = await send('Runtime.evaluate', { expression: 'WebAssembly.Memory.prototype', objectGroup: 'soak' }, w);
      const { objects } = await send('Runtime.queryObjects', { prototypeObjectId: result.objectId, objectGroup: 'soak' }, w);
      const v = await send('Runtime.callFunctionOn', { objectId: objects.objectId, returnByValue: true, functionDeclaration: 'function () { return this.reduce((n, m) => n + m.buffer.byteLength, 0); }' }, w);
      await send('Runtime.releaseObjectGroup', { objectGroup: 'soak' }, w);
      return v.result.value / MB;
    } catch { return 0; }
  };
  const look = async name => {
    for (let i = 0; i < 3; i++) await send('HeapProfiler.collectGarbage', {}, page);
    const heap = await send('Runtime.getHeapUsage', {}, page), m = Object.fromEntries((await send('Performance.getMetrics', {}, page)).metrics.map(x => [x.name, x.value]));
    const engine = (await Promise.all([...workers].map(engineOf))).reduce((x, y) => x + y, 0);
    const kept = await run('return { files: s.controller.list().length, bytes: s.controller.memoryUsed(), loaded: s.renderer.loaded.size + s.renderer.files.size, pictures: s.renderer.urls.size };');
    const r = { heap: heap.usedSize / MB, buffers: (heap.backingStorageSize ?? 0) / MB, engine, nodes: m.Nodes, listeners: m.JSEventListeners, kept };
    console.log(`${name.padEnd(22)} JavaScript ${r.heap.toFixed(1)} MB, buffers ${r.buffers.toFixed(0)} MB, engine ${engine.toFixed(0)} MB, elements ${r.nodes}, listeners ${r.listeners}, kept for closed files ${JSON.stringify(Object.values(kept))}`);
    return r;
  };

  /* (a first start from source may load the page again while its parts are prepared) */
  for (let i = 0; ; i++) { try { await rest(4000); await cycle('small'); await cycle('small'); break; } catch (e) { if (i >= 5) throw e; } }
  await run('for (const d of s.controller.list()) await a.closeDoc(d.id, true);');
  for (let i = 0; i < FIRST; i++) await cycle('small');
  const bad = [], first = await look(`${FIRST} files`);
  for (let i = FIRST; i < FILES; i++) await cycle('small');
  const last = await look(`${FILES} files`);
  for (const [k, most] of Object.entries(GROW)) if (last[k] - first[k] > most) bad.push(`${k}: ${first[k].toFixed(0)} after ${FIRST} files, ${last[k].toFixed(0)} after ${FILES} (at most ${most} more)`);
  if (!first.engine) bad.push('the PDF engine\'s memory could not be read');
  await cycle('big'); const big = await look('a large file, closed');
  await rest(20_000); const after = await look('20 seconds later');
  if (after.engine > RESTED) bad.push(`engine: still ${after.engine.toFixed(0)} MB with nothing open (${big.engine.toFixed(0)} before; at most ${RESTED})`);
  if (after.buffers > BUFFERS) bad.push(`buffers: ${after.buffers.toFixed(0)} MB with nothing open, so a closed file is still held (at most ${BUFFERS})`);
  for (const r of [last, after]) if (Object.values(r.kept).some(Boolean)) bad.push(`kept for closed files: ${JSON.stringify(r.kept)}`);
  /* a small file stays open while a large one comes and goes: the engine is renewed under it, and nothing of it is lost */
  const open = which => run(`const bytes = new Uint8Array(await (await fetch('/__soak/${which}')).arrayBuffer()); return (await a.openFiles([{ name: '${which}.pdf', bytes }]))[0];`);
  const keep = await open('small');
  await run(`s.state.workspace = 'home'; s.refresh('chrome', 'workspace', 'doc', 'status'); await s.renderer.page('${keep}', 0, 1.5);`);
  await cycle('big'); const under = await look('one small left open');
  const shown = await run(`a.switchDoc('${keep}'); await new Promise(r => setTimeout(r, 1500)); const d = s.renderer.get('${keep}'); globalThis.__pages = [...document.querySelectorAll('img')].filter(i => i.src.startsWith('blob:')); return [__pages.length, d.doc.pages.length];`);
  await rest(20_000); const renewed = await look('20 seconds later');
  if (renewed.engine > RESTED) bad.push(`engine: still ${renewed.engine.toFixed(0)} MB with one small file open (${under.engine.toFixed(0)} before; at most ${RESTED})`);
  const after2 = await run(`const same = __pages.every(i => i.isConnected && i.naturalWidth > 0), t0 = performance.now(), url = await s.renderer.page('${keep}', 4, 1.37), first = performance.now() - t0, t1 = performance.now(); await s.renderer.page('${keep}', 5, 1.37); return { same, words: (await s.renderer.pageText('${keep}', 2)).includes('Page 3'), url: url.startsWith('blob:'), first, next: performance.now() - t1 };`);
  console.log(`pages on screen ${shown[0]}, untouched: ${after2.same}; first page after ${after2.first.toFixed(0)} ms, the next ${after2.next.toFixed(0)} ms`);
  if (!after2.same || !after2.words || !after2.url) bad.push(`the small file after the engine was renewed: ${JSON.stringify(after2)}`);
  /* a large one left open after a job on it */
  const big1 = await open('big');
  await run(`const v = s.controller.current('${big1}'), b = v.bytes; await s.renderer.sync('${big1}', v.id, b); for (let i = 0; i < 4; i++) await s.renderer.page('${big1}', i, 1.5); await s.renderer.withDoc(b.slice(), (e, d) => s.renderer.withDoc(b.slice(), async (e2, d2) => { await s.renderer.pixels(e, d, 0, 2); await s.renderer.pixels(e2, d2, 1, 2); }));`);
  const busy = await look('large, after a job'); await rest(20_000); const calm = await look('20 seconds later');
  const again = await run(`const t0 = performance.now(); await s.renderer.page('${big1}', 9, 1.37); const first = performance.now() - t0, t1 = performance.now(); await s.renderer.page('${big1}', 10, 1.37); return [first, performance.now() - t1];`);
  await look('and a page of it shown');
  console.log(`first page of the large file ${again[0].toFixed(0)} ms, the next ${again[1].toFixed(0)} ms`);
  if (calm.engine > busy.engine * 0.75) bad.push(`engine: ${calm.engine.toFixed(0)} MB after a job on a large file (${busy.engine.toFixed(0)} during it)`);
  await run(`await a.closeDoc('${big1}', true); await a.closeDoc('${keep}', true);`);
  /* the new engine opens the next file */
  await cycle('small');
  if (bad.length) console.error(`\nMemory grows:\n- ${bad.join('\n- ')}`); else { console.log('\nNothing keeps growing.'); code = 0; }
} catch (e) { console.error(e); }
await end();
