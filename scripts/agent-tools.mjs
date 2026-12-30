// Writes geo/agent-tools.json: every tool as `pdfbrick tools --json` lists it (id, whether it can be scripted, each
// setting with its values and default) with its description, asked of the app itself in a real browser. npm run seo
// publishes it as pdfbrick.com/agents/tools.json. Run after adding a tool or changing a tool's settings:
//   npm run agent-tools        (CHROME=path\to\browser to choose one)
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'vite';

const rest = ms => new Promise(r => setTimeout(r, ms));
const browser = [process.env.CHROME,
  ...['ProgramFiles', 'ProgramFiles(x86)', 'LOCALAPPDATA'].flatMap(k => process.env[k] ? [join(process.env[k], 'Google/Chrome/Application/chrome.exe'), join(process.env[k], 'Microsoft/Edge/Application/msedge.exe')] : []),
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/microsoft-edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(p => p && existsSync(p));
if (!browser) { console.error('No Chrome or Edge found: give its path in CHROME.'); process.exit(1); }

const server = await createServer({ logLevel: 'error', server: { port: 0, host: '127.0.0.1' } });
await server.listen();
const profile = mkdtempSync(join(tmpdir(), 'pdfbrick-tools-'));
const child = spawn(browser, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' });
let code = 1;
const limit = setTimeout(() => { console.error('Took longer than 3 minutes.'); process.exit(1); }, 180_000);
try {
  const at = join(profile, 'DevToolsActivePort');
  for (let i = 0; !existsSync(at); i++) { if (i > 150) throw new Error('the browser did not start'); await rest(200); }
  await rest(200);
  const [port, path] = readFileSync(at, 'utf8').split('\n'), ws = new WebSocket(`ws://127.0.0.1:${port}${path.trim()}`);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let n = 0; const waiting = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data), w = waiting.get(m.id); if (!w) return; waiting.delete(m.id); if (m.error) w.no(new Error(m.error.message)); else w.ok(m.result); };
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++n; waiting.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const { targetId } = await send('Target.createTarget', { url: `http://127.0.0.1:${server.httpServer.address().port}/` });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  let lines;
  /* (a first start from source may load the page again while its parts are prepared) */
  for (let i = 0; !lines; i++) {
    await rest(4000);
    const r = await send('Runtime.evaluate', { expression: `(async () => { const [T, A] = await Promise.all([import('/src/terminal/toolcmds.ts'), import('/src/tools/about.ts')]); return (await T.toolSchemas(null)).map(l => { const t = JSON.parse(l); return { ...t, description: A.ABOUT[t.id] }; }); })()`, awaitPromise: true, returnByValue: true }, sessionId).catch(e => ({ exceptionDetails: { text: e.message } }));
    if (!r.exceptionDetails) lines = r.result.value; else if (i >= 4) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  }
  /* a tool that works on files given beside the PDF asks for them before it shows its settings: said as that */
  const tools = lines.map(({ id, label, description, group, needsPdf, scriptable, settings, error, needs }) => ({ id, label, description, group, needsPdf, scriptable, settings, ...(needs ? { settingsNote: `Needs --with FILE (over MCP: the with list): ${needs}.` } : settings === null ? { settingsNote: /--with FILE/.test(error) ? 'Works on other files too: give them with --with (over MCP: the with list). Its settings cannot be listed ahead; without any, its defaults are used.' : 'Its settings depend on the file, and cannot be listed ahead.' } : {}) }));
  /* defaults that come from the blank page they were read from, or from today, are not a tool's own */
  for (const x of tools) for (const s of x.settings ?? []) if (/^blank$|^pdf-lib \(|^[A-Z][a-z]{2} \d{1,2}, 20\d\d$/.test(String(s.default))) s.default = null;
  writeFileSync('geo/agent-tools.json', `${JSON.stringify(tools, null, 1)}\n`);
  console.log(`${tools.length} tools, ${tools.filter(t => t.scriptable).length} for scripts and AI apps, written to geo/agent-tools.json`);
  code = 0;
} catch (e) { console.error(e.message); }
clearTimeout(limit); child.kill(); await server.close().catch(() => {}); await rest(500);
try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* the browser still has it */ }
process.exit(code);
