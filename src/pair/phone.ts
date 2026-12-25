// "To my PC" on the phone: the PC's code is read with the camera (or its link was opened), then files go straight there.
// The connection stays for the next file until one side closes it.
import { esc, toast, chooseFiles } from '../app/dom';
import { WEB_APP } from '../phone/link';
import { sheet } from '../mobile/shell';
import { t, tn } from '../i18n/i18n';
import { Pair, readCode, type Code } from './link';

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

/** Files to send: made ready, then sent (after connecting, when it is not connected yet). None: they are picked first. */
export async function toPc(give?: () => Promise<File[]>, code?: Code | null) {
  if (!linked() || code) { code ??= await readQr(); if (!code) return; link?.stop(); link = null; }
  sheet(t('To my PC'), '<div class="mb-shares pairphone"></div>', s => {
    const box = s.querySelector<HTMLElement>('.pairphone')!; let sent = 0, busy = false;
    const wait = (w: string) => { box.innerHTML = `<p class="mb-shwait" role="status"><i></i><span>${esc(w)}</span></p>`; };
    const pick = () => { box.innerHTML = `<p class="mb-note" role="status">${esc(sent ? tn(sent, '{n} file is on your PC.', '{n} files are on your PC.') : t('Connected to your PC.'))}</p><button class="mb-sharego press" data-k="pick">${esc(sent ? t('Send more') : t('Choose files'))}</button>`; };
    const lost = (failed: boolean) => { box.innerHTML = `<p class="mb-note" role="status">${esc(failed ? t('The phone and the PC could not reach each other. Put both on the same Wi-Fi and try again; some work networks do not allow it.') : t('The PC is no longer connected.'))}</p><button class="mb-sharego press" data-k="scan">${esc(t('Scan the code again'))}</button>`; };
    const send = async (files: File[]) => {
      if (!files.length || busy) { if (!files.length) pick(); return; } busy = true;
      try { for (const f of files) { wait(t('Sending {name}', { name: f.name })); await link!.send(f); sent++; } pick(); }
      catch (e) { if ((e as Error).message === 'large') { toast(t('A file of more than 500 MB cannot be sent this way.'), 'bad'); pick(); } else lost(false); }
      finally { busy = false; }
    };
    const ready = async () => {
      if (!give) { pick(); return; }
      wait(t('Getting it ready…'));
      try { await send(await give()); } catch (e) { toast(t('Could not share: {reason}', { reason: (e as Error).message }), 'bad'); pick(); }
    };
    s.addEventListener('click', async e => {
      const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k;
      if (k === 'pick') { const l = await chooseFiles('', true); if (l.length) await send(l); }
      else if (k === 'scan') { s.closest<HTMLElement>('.mb-sheetwrap')?.click(); await toPc(give); }
    });
    if (linked()) { void ready(); return; }
    wait(t('Connecting…'));
    link = new Pair(code!, 'phone', {
      state: x => { if (x === 'on') void ready(); else if (x === 'failed' || x === 'off') { if (s.isConnected && !busy) lost(x === 'failed'); } },
      /* (the last part is still on its way when it has been handed over) */
      progress: (d, of, sending, name) => { if (!sending || !s.isConnected) return; const p = Math.round(d / Math.max(1, of) * 100), w = box.querySelector('.mb-shwait span'); if (w) w.textContent = p < 100 ? `${t('Sending {name}', { name })} · ${p}%` : t('Sending {name}', { name }); },
      file: f => { toast(t('{name} came from your PC.', { name: f.name })); void import('../app/actions').then(A => A.openFiles([{ name: f.name, bytes: f.bytes }])); },
    });
    void link.start();
  });
}
