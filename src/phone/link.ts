// The PC side of the phone link: shows the QR code, decrypts what the phone sends, and turns it
// into pages (scans), a signature, page turns, a laser pointer or ink.
import nacl from 'tweetnacl';
import qrcode from 'qrcode-generator';
import { PDFDocument } from 'pdf-lib';
import { state, controller, renderer, refresh } from '../app/state';
import { esc, toast } from '../app/dom';
import { drawings } from '../draw/store';
import { uid } from '../draw/model';

const isTauri = () => '__TAURI_INTERNALS__' in window;
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

let key: Uint8Array | null = null, unlisten: (() => void)[] = [], stateTimer = 0, lastState = '';

export async function openPhone() {
  if (!isTauri()) { toast('The phone link works in the desktop app (it needs a small local server).', 'bad'); return; }
  const { invoke } = await import('@tauri-apps/api/core');
  const { listen } = await import('@tauri-apps/api/event');
  await stopPhone();
  let started: { url: string; ip: string };
  try { started = await invoke('phone_start'); } catch (e) { toast(`The phone link could not start: ${String(e)}`, 'bad'); return; }
  key = nacl.randomBytes(32);
  const link = `${started.url}#k=${b64(key).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
  const qr = qrcode(0, 'M'); qr.addData(link); qr.make();
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog wide phone" role="dialog" aria-modal="true" aria-label="Connect your phone"><h2>Use your phone</h2>
    <p class="hint">Scan with the phone's camera. The phone must be on the same Wi-Fi as this PC.</p>
    <p class="hint">The first time, Windows asks whether PDFBrick may use the network: tick <b>Private networks</b> only (your home or office Wi-Fi), untick Public networks, then Allow.</p>
    <div class="qr">${qr.createSvgTag({ cellSize: 5, margin: 2, scalable: true })}</div>
    <p class="hint">Scan paper pages, sign, turn pages and point while presenting, or draw on the open page. Everything is encrypted with a key that only this QR code carries, and the link closes after 10 quiet minutes.</p>
    <details><summary class="hint">Phone can't connect?</summary><p class="hint">Check both are on the same Wi-Fi (guest and office networks often keep devices apart). Windows Firewall may also block PDFBrick; on a work PC your IT team may need to allow it. Address: ${esc(started.ip)}</p></details>
    <div class="row"><button class="secondary press" data-stop>Stop phone link</button><button class="primary press" data-x>Keep it on and close</button></div></div>`;
  document.body.append(wrap);
  wrap.querySelector('[data-x]')!.addEventListener('click', () => wrap.remove());
  wrap.querySelector('[data-stop]')!.addEventListener('click', () => { void stopPhone(); wrap.remove(); toast('Phone link stopped.'); });
  unlisten.push(await listen<string>('phone-up', e => void handle(e.payload)));
  unlisten.push(await listen('phone-stopped', () => { toast('Phone link closed after 10 quiet minutes.'); void stopPhone(); }));
  stateTimer = window.setInterval(pushState, 1500);
}

export async function stopPhone() {
  unlisten.forEach(u => u()); unlisten = [];
  clearInterval(stateTimer); key = null; lastState = '';
  if (isTauri()) { const { invoke } = await import('@tauri-apps/api/core'); await invoke('phone_stop').catch(() => {}); }
}

async function send(o: unknown) {
  if (!key) return;
  const n = nacl.randomBytes(24), c = nacl.secretbox(new TextEncoder().encode(JSON.stringify(o)), n, key);
  const { invoke } = await import('@tauri-apps/api/core');
  await invoke('phone_send', { msg: `${b64(n)}.${b64(c)}` }).catch(() => {});
}

function pushState() {
  const id = state.activeDoc; if (!id) return;
  const pg = renderer.get(id)?.doc.pages[state.currentPage];
  const present = document.querySelector('.present .hud')?.textContent;
  const s = JSON.stringify({ t: 'state', page: state.currentPage + 1, pages: controller.current(id).pageCount, aspect: pg ? pg.size.height / pg.size.width : 1.414, present });
  if (s !== lastState) { lastState = s; void send(JSON.parse(s)); }
}

async function handle(body: string) {
  if (!key) return;
  const [n, c] = body.split('.');
  let msg: Record<string, unknown> | null = null;
  try { const plain = nacl.secretbox.open(unb64(c), unb64(n), key); if (plain) msg = JSON.parse(new TextDecoder().decode(plain)); } catch { /* ignored: not from our phone */ }
  if (!msg) return; // wrong key or tampered: dropped silently
  const id = state.activeDoc;
  switch (msg.t) {
    case 'scan': {
      const doc = await PDFDocument.create();
      for (const d of msg.pages as string[]) {
        const img = await doc.embedJpg(unb64(d.split(',')[1]));
        const k = 72 / 200; // phone photos treated as 200 dpi pages
        doc.addPage([img.width * k, img.height * k]).drawImage(img, { x: 0, y: 0, width: img.width * k, height: img.height * k });
      }
      const { openFiles } = await import('../app/actions');
      await openFiles([{ name: `Phone scan ${new Date().toLocaleTimeString().replace(/:/g, '.')}.pdf`, bytes: await doc.save() }]);
      const d = controller.list().at(-1); if (d) d.savedRevisionId = null;
      toast(`${(msg.pages as string[]).length} scanned page${(msg.pages as string[]).length === 1 ? '' : 's'} arrived. Use Make searchable (OCR) to search the text.`);
      break;
    }
    case 'sign': {
      if (!id) { toast('Open a PDF to place the signature on.'); return; }
      const src = String(msg.png);
      if (!/^data:image\/png;base64,/.test(src)) return;
      const im = new Image(); im.src = src; await im.decode();
      const w = 150, h = (im.height / im.width) * w;
      const pg = renderer.get(id)?.doc.pages[state.currentPage];
      const pid = uid('DP:');
      drawings.change(id, state.currentPage, p => p.pics.push({ id: pid, x: (pg?.size.width ?? 595) / 2 - w / 2, y: (pg?.size.height ?? 842) * 0.7, w, h, src }));
      state.workspace = 'draw'; refresh('chrome', 'workspace', 'status');
      toast('Signature placed. Drag it into position, then Put drawing into the PDF.');
      break;
    }
    case 'remote': {
      const dir = msg.cmd === 'next' ? 1 : -1;
      if (document.querySelector('.present')) document.dispatchEvent(new KeyboardEvent('keydown', { key: dir > 0 ? 'ArrowRight' : 'ArrowLeft', bubbles: true }));
      else if (id) {
        const nx = state.currentPage + dir;
        if (nx >= 0 && nx < controller.current(id).pageCount) { state.currentPage = nx; refresh('pages', 'status'); const { scrollToPage } = await import('../workspaces/home'); if (state.workspace === 'home') scrollToPage(nx); }
      }
      break;
    }
    case 'laser': {
      const stage = document.querySelector<HTMLElement>('.present .stage'), dot = document.querySelector<HTMLElement>('.present .dot');
      if (!stage || !dot) return;
      const x = Number(msg.x), y = Number(msg.y);
      if (x < 0) { dot.hidden = true; return; }
      const r = stage.getBoundingClientRect();
      dot.hidden = false; dot.style.transform = `translate(${r.left + x * r.width}px, ${r.top + y * r.height}px)`;
      break;
    }
    case 'draw': {
      if (!id) return;
      const pg = renderer.get(id)?.doc.pages[state.currentPage], W = pg?.size.width ?? 595, H = pg?.size.height ?? 842;
      const pts = (msg.pts as [number, number][]).filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1])).map(p => [+(p[0] * W).toFixed(1), +(p[1] * H).toFixed(1), 2] as [number, number, number]);
      if (pts.length < 2) return;
      const col = /^#[0-9a-f]{6}$/i.test(String(msg.col)) ? String(msg.col) : '#E5484D';
      drawings.change(id, state.currentPage, p => p.ink.push({ id: uid('K:'), col, kind: 'pen', pts }));
      break;
    }
    case 'undo': if (id) drawings.undo(id); break;
  }
}
