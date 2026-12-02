// Small JPEG screenshot as base64 text (it travels back in a check run's text): node thumb.mjs out.b64
import { writeFileSync } from 'node:fs';
const targets = await (await fetch('http://127.0.0.1:9222/json')).json();
const page = targets.find(t => t.type === 'page' && /tauri/.test(t.url)) ?? targets.find(t => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
const r = await new Promise(res => { ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id === 1) res(m); }; ws.send(JSON.stringify({ id: 1, method: 'Page.captureScreenshot', params: { format: 'jpeg', quality: 45, clip: { x: 0, y: 0, width: 1366, height: 768, scale: 0.6 } } })); });
writeFileSync(process.argv[2], r.result?.data || ''); console.log('thumb', (r.result?.data || '').length); ws.close(); process.exit(0);
