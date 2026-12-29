// "To my PC" on the phone: the PC's code is read with the camera (or its link was opened), then files go straight there.
// The connection stays for the next file until one side closes it.
import { esc, toast, chooseFiles } from '../app/dom';
import { WEB_APP } from '../phone/link';
import { sheet } from '../mobile/shell';
import { t, tn } from '../i18n/i18n';
import { sizeText } from '../library/files';
import { LINKED, SAME_WIFI } from './pictures';
import { Pair, readCode, type Code, type Got } from './link';

let link: Pair | null = null;
export const linked = () => link?.state === 'on';
const svg = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

/** The camera until it sees a code of PDFBrick's; null when it was closed. */
function readQr(): Promise<Code | null> {
  return new Promise(resolve => {
    const el = document.createElement('div'); el.className = 'scanapp camapp qrcam'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t('To my PC'));
    el.innerHTML = `<header class="cam-top"><button class="cam-b press" data-x aria-label="${esc(t('Close'))}">${svg('<path d="M6 6l12 12M18 6 6 18"/>')}</button></header><div class="cam-view"><video playsinline muted autoplay></video><span class="qrframe" aria-hidden="true"></span></div><p class="qrsay" role="status">${esc(t('On your PC, open pdfbrick.com/app and choose From my phone. Point the camera at the code.'))}</p>`;
    document.body.append(el);
    const video = el.querySelector('video')!, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!; let stream: MediaStream | null = null, done = false;
    const end = (x: Code | null) => { if (done) return; done = true; stream?.getTracks().forEach(k => k.stop()); video.srcObject = null; removeEventListener('keydown', key, true); el.remove(); resolve(x); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); end(null); } };
    addEventListener('keydown', key, true); el.querySelector('[data-x]')!.addEventListener('click', () => end(null));
    /* (the camera is asked for before anything is loaded: iPhone allows it only soon after the tap) */
    const cam = navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } });
    if (!cam) { toast(t('The camera could not be opened.'), 'bad'); end(null); return; }
    void Promise.all([cam, import('jsqr')]).then(async ([s, m]) => {
      stream = s; if (done) { s.getTracks().forEach(k => k.stop()); return; }
      video.srcObject = s; await video.play().catch(() => {});
      const read = (m.default as unknown as { default?: typeof m.default }).default ?? m.default;
      const look = () => {
        if (done) return;
        if (video.videoWidth) {
          const k = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight)); c.width = Math.round(video.videoWidth * k); c.height = Math.round(video.videoHeight * k); g.drawImage(video, 0, 0, c.width, c.height);
          const hit = read(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' }), code = hit ? readCode(hit.data, WEB_APP) : null;
          if (code) { navigator.vibrate?.(15); end(code); return; }
        }
        setTimeout(look, 120);
      };
      look();
    }).catch(() => { toast(t('The camera could not be opened.'), 'bad'); end(null); });
  });
}

/** The screen stays on while files go: a phone that sleeps stops sending. */
async function awake<T>(work: () => Promise<T>): Promise<T> {
  const lock: { now?: WakeLockSentinel | null } = {}, on = async () => { if (document.visibilityState === 'visible') lock.now = await navigator.wakeLock?.request('screen').catch(() => null); };
  await on(); document.addEventListener('visibilitychange', on);
  try { return await work(); } finally { document.removeEventListener('visibilitychange', on); void lock.now?.release().catch(() => {}); }
}

/** The whole of sending, in a box: connecting, choosing, how far it is, what went. `came`: a file the PC sent here. */
export function panel(box: HTMLElement, o: { code?: Code | null; give?: () => Promise<File[]>; again: () => void; came: (f: Got) => void }) {
  const went: File[] = []; let sent = 0, stop: AbortController | null = null, said = '';
  const here = () => box.isConnected;
  const wait = (w: string) => { box.innerHTML = `<p class="mb-shwait" role="status"><i></i><span>${esc(w)}</span></p>`; };
  const pick = () => {
    const about = [t('Photos, videos, PDFs and any other file, several at once.'), t('They are kept on your PC. Nothing is put online.'), t('Keep this page open. Closing it ends the connection.')];
    box.innerHTML = `<div class="pairon">${LINKED}<p role="status"><b>${esc(sent ? tn(sent, '{n} file is on your PC.', '{n} files are on your PC.') : t('Connected to your PC.'))}</b></p></div>${said ? `<p class="mb-note pairbad" role="alert">${esc(said)}</p>` : ''}<button class="mb-sharego press" data-k="pick">${esc(sent ? t('Send more') : t('Choose files'))}</button>${list()}<ul class="pairtips">${about.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  };
  const list = () => (went.length ? `<ul class="pairwent">${went.map(f => `<li>${svg('<path d="m5 12 5 5 9-10"/>')}<span dir="auto">${esc(f.name)}</span><small>${esc(sizeText(f.size))}</small></li>`).join('')}</ul>` : '');
  const lost = (failed: boolean) => { const fix = [t('Connect this phone to the same Wi-Fi as the PC. A guest Wi-Fi does not work.'), t('Turn off VPN on the phone and on the PC.'), t('Press New code on the PC and scan it.')];
    box.innerHTML = `<p class="mb-note" role="status">${esc(failed ? t('The phone and the PC could not reach each other.') : t('The PC is no longer connected.'))}</p>${failed ? `<ol class="mb-steps">${fix.map(x => `<li>${esc(x)}</li>`).join('')}</ol><p class="mb-note">${esc(t('Some work and public networks block this. Turn on this phone\'s hotspot, connect the PC to it and try again.'))}</p>` : ''}${sent ? `<p class="mb-note">${esc(tn(sent, '{n} file is on your PC.', '{n} files are on your PC.'))}</p>` : ''}<button class="mb-sharego press" data-k="scan">${esc(t('Scan the code again'))}</button>`; };
  const going = (f: File, i: number, of: number) => { box.innerHTML = `<div class="pairgo" role="status"><b dir="auto">${esc(f.name)}</b><small>${esc([sizeText(f.size), of > 1 ? t('{n} of {all}', { n: i + 1, all: of }) : ''].filter(Boolean).join(' · '))}</small><i><b style="width:0"></b></i></div><p class="mb-note">${esc(t('Keep this page open until it is done.'))}</p><button class="mb-sharego press pairstop" data-k="stop">${esc(t('Stop'))}</button>`; };
  const send = (files: File[]) => awake(async () => {
    if (!files.length || stop) { if (!files.length) pick(); return; } stop = new AbortController(); said = ''; const not: string[] = [];
    for (const [i, f] of files.entries()) {
      going(f, i, files.length);
      try { await link!.send(f, files.length, stop.signal); sent++; went.unshift(f); }
      catch (e) {
        const why = (e as Error).message;
        if (why === 'large') not.push(t('{name} is too large for this PC.', { name: f.name }));
        else if (why === 'read') not.push(t('{name} could not be read.', { name: f.name }));
        else { if (why === 'save') not.push(t('The PC could not keep {name}. Its disk may be full.', { name: f.name })); else if (why === 'still') not.push(t('Nothing moved for a minute, so it was stopped.')); break; }
      }
    }
    stop = null; said = not.join(' '); if (!here()) return; if (linked()) pick(); else lost(false);
  });
  const ready = async () => {
    if (!o.give) { pick(); return; }
    wait(t('Getting it ready…'));
    try { await send(await o.give()); } catch (e) { toast(t('Could not share: {reason}', { reason: (e as Error).message }), 'bad'); pick(); }
  };
  box.addEventListener('click', async e => {
    const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k;
    if (k === 'pick') { const l = await chooseFiles('', true); if (l.length) await send(l); }
    else if (k === 'stop') stop?.abort();
    else if (k === 'scan') o.again();
  });
  if (linked()) { void ready(); return; }
  box.innerHTML = `<div class="pairon">${SAME_WIFI}<p role="status"><b>${esc(t('Connecting…'))}</b></p><p class="mb-note">${esc(t('The phone and the PC must be on the same Wi-Fi.'))}</p></div>`;
  link = new Pair(o.code!, 'phone', {
    state: x => { if (x === 'asking') { box.innerHTML = `<div class="pairask" role="status"><output>${esc(link!.number)}</output><p class="mb-note">${esc(t('If your PC shows the same number, press Allow there.'))}</p></div>`; navigator.vibrate?.(15); } else if (x === 'on') void ready(); else if (x === 'failed' || x === 'off') { if (here() && !stop) lost(x === 'failed'); } },
    /* (what the PC has written down is not far behind what was handed over) */
    progress: (d, of, sending) => { if (!sending || !here()) return; const w = box.querySelector<HTMLElement>('.pairgo i b'); if (w) w.style.width = `${d / Math.max(1, of) * 100}%`; },
    file: o.came,
  });
  void link.start();
}

/** Files to send: made ready, then sent (after connecting, when it is not connected yet). None: they are picked first. */
export async function toPc(give?: () => Promise<File[]>, code?: Code | null) {
  if (!linked() || code) { code ??= await readQr(); if (!code) return; link?.stop(); link = null; }
  sheet(t('To my PC'), '<div class="mb-shares pairphone"></div>', s => panel(s.querySelector<HTMLElement>('.pairphone')!, {
    code, give, again: () => { s.closest<HTMLElement>('.mb-sheetwrap')?.click(); void toPc(give); },
    came: f => { toast(t('{name} came from your PC.', { name: f.name })); void Promise.all([import('../app/actions'), f.blob!.arrayBuffer()]).then(([A, b]) => A.openFiles([{ name: f.name, bytes: new Uint8Array(b) }])); },
  }));
}

/** The PC's code read with the phone's own camera: a page with only this on it, for someone who has never seen PDFBrick. */
export function sendPage(at: HTMLElement, code: Code | null) {
  document.title = t('Send files to your PC'); document.documentElement.classList.add('sendonly');
  at.innerHTML = `<main class="sendpage"><header><img src="./favicon.svg" alt="" width="36" height="36"><b>PDFBrick</b></header><h1>${esc(t('Send files to your PC'))}</h1><div class="pairphone"></div><ul class="sendcame" hidden></ul><footer><p>${esc(t('Straight from this phone to the PC. Nothing is put online.'))}</p><a href="./">${esc(t('Open PDFBrick'))}</a></footer></main>`;
  const box = at.querySelector<HTMLElement>('.pairphone')!, list = at.querySelector<HTMLElement>('.sendcame')!, came: Got[] = [];
  const begin = (c: Code | null) => { const fresh = document.createElement('div'); fresh.className = 'pairphone'; at.querySelector('.pairphone')!.replaceWith(fresh); link?.stop(); link = null;
    if (!c) { fresh.innerHTML = `<p class="mb-note" role="status">${esc(t('This code cannot be read. Show a new one on the PC.'))}</p><button class="mb-sharego press">${esc(t('Scan the code again'))}</button>`; fresh.querySelector('button')!.addEventListener('click', again); return; }
    panel(fresh, { code: c, again, came: f => { came.push(f); list.hidden = false; list.innerHTML = came.map((g, i) => `<li><span dir="auto">${esc(g.name)}</span><small>${esc(sizeText(g.size))}</small><button class="press" data-i="${i}">${esc(t('Save'))}</button></li>`).join(''); } }); };
  const again = () => { void readQr().then(c => { if (c) begin(c); }); };
  /* (the phone's own Share saves to Photos or Files; without it, a download) */
  list.addEventListener('click', async e => {
    const i = (e.target as Element).closest<HTMLElement>('[data-i]')?.dataset.i; if (i === undefined) return; const g = came[Number(i)], f = new File([g.blob!], g.name, { type: g.type });
    if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }).catch(() => {}); else (await import('./keep')).downloadBlob(g.name, g.blob!);
  });
  box.replaceChildren(); begin(code);
  /* (leaving in the middle would end a file on its way) */
  addEventListener('beforeunload', e => { if (at.querySelector('.pairgo')) e.preventDefault(); });
}
