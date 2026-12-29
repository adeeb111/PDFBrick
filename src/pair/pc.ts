// "From my phone" on the PC: the QR code, then the files as they arrive (each opens by itself), and the open file sent the
// other way.
import qrcode from 'qrcode-generator';
import { esc, toast } from '../app/dom';
import { state, controller } from '../app/state';
import { WEB_APP } from '../phone/link';
import { t, tn } from '../i18n/i18n';
import { downloadBlob } from './keep';
import { isTauri, readPaths, showInFolder } from '../app/native';
import { LINKED, SAME_NUMBER, SAME_WIFI, SCAN } from './pictures';
import { ALL_EXTS, BY_CONTENT } from '../formats/registry';
import { sizeText } from '../library/files';
import { Pair, newCode, codeLink, type Got } from './link';
import { keeps } from './keep';

/** One PDFBrick opens (told by its name), and not so large that opening it by itself would be a surprise. */
const opens = (g: Got) => { const e = /\.([^.]+)$/.exec(g.name)?.[1].toLowerCase() ?? ''; return e === 'pdf' || (ALL_EXTS as readonly string[]).includes(e) || (BY_CONTENT as readonly string[]).includes(e); };
const BY_ITSELF = 200 * 1024 * 1024;

let now: Pair | null = null;
export function openPairWindow() {
  now?.stop();
  const wrap = document.createElement('div'); wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog phone pairwin" role="dialog" aria-modal="true" aria-label="${esc(t('Files from my phone'))}"><h2>${esc(t('Files from my phone'))}</h2><div class="pairbody"></div><div class="row"><button class="secondary press" data-x>${esc(t('Close'))}</button><button class="primary press" data-again hidden></button></div></div>`;
  document.body.append(wrap);
  const box = wrap.querySelector<HTMLElement>('.pairbody')!, got: Got[] = [], bad: string[] = [];
  let pair: Pair, bar = '', met = false;
  /* (the way on stands beside Close, only while there is one) */
  const again = (label = '') => { const b = wrap.querySelector<HTMLElement>('.dialog > .row [data-again]')!; b.hidden = !label; b.textContent = label; };
  const close = () => { clearTimeout(fresh); pair.stop(); now = null; wrap.remove(); removeEventListener('keydown', key, true); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); /* (a key pressed by chance does not end a file on its way) */ if (!pair.taking) close(); } };
  const save = (g: Got) => downloadBlob(g.name, g.blob!);
  const open = async (g: Got) => { const f = g.path ? await readPaths([g.path]) : [{ name: g.name, bytes: new Uint8Array(await g.blob!.arrayBuffer()) }]; if (f.length) await (await import('../app/actions')).openFiles(f); if (wrap.isConnected && pair.state === 'on') draw(); };
  const said = (h: string) => `<p class="pairsay" role="status">${h}</p>`;
  /* (what came stays to be seen after the phone has gone) */
  const came = () => (got.length ? `<p class="pairsum">${esc(tn(got.length, '{n} file came', '{n} files came'))} · ${esc(sizeText(got.reduce((n, g) => n + g.size, 0)))}</p><ul class="pairgot">${got.map((g, i) => `<li><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg><span dir="auto">${esc(g.name)}</span><small>${esc(sizeText(g.size))}</small>${opens(g) ? `<button class="lnk" data-open="${i}">${esc(t('Open'))}</button>` : ''}${g.path ? '' : `<button class="lnk" data-keep="${i}">${esc(t('Save'))}</button>`}</li>`).join('')}</ul>` : '')
    + (bad.length ? `<p class="hint pairbad" role="status">${esc(t('Did not arrive: {names}', { names: bad.join(', ') }))}</p>` : '')
    + (got.some(g => g.path) ? `<button class="secondary press" data-folder>${esc(t('Show in folder'))}</button>` : '');
  const draw = () => {
    if (pair.state === 'waiting') return;
    if (pair.state === 'joining') { met = true; box.innerHTML = said(`<i class="pairspin"></i>${esc(t('Connecting…'))}`); return; }
    if (pair.state === 'asking') {
      clearTimeout(fresh); const who = pair.phone ? t('{phone} wants to connect', { phone: pair.phone }) : t('A phone wants to connect');
      box.innerHTML = `<div class="pairask"><p>${esc(who)}</p><output>${esc(pair.number)}</output><p class="hint">${esc(t('Allow it only if your phone shows the same number.'))}</p><div class="row"><button class="secondary press" data-no>${esc(t('No'))}</button><button class="primary press" data-yes>${esc(t('Allow this phone'))}</button></div></div>`;
      return;
    }
    if (pair.state === 'on') {
      const id = state.activeDoc, name = id ? controller.get(id).name : '';
      const about: [string, string][] = [
        [t('On the phone'), t('Press Choose files. Photos, videos, PDFs and any other file, several at once.')],
        [t('Kept in'), isTauri() ? t('Downloads, in the folder From my phone') : t('The downloads of this browser')],
        [t('To the phone'), id ? t('Send the file that is open here with the button below.') : t('Open a file in PDFBrick first, then it can be sent from here.')],
        [t('To end it'), t('Close this window, or the page on the phone.')]];
      box.innerHTML = `<div class="pairon">${LINKED}<p role="status"><b>${esc(pair.phone ? t('{phone} is connected', { phone: pair.phone }) : t('Your phone is connected'))}</b></p><p class="hint">${esc(t('Files go straight between the two. Nothing is put online.'))}</p></div>` + bar + came()
        + `<dl class="pairabout">${about.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>`
        + (id ? `<button class="secondary press" data-send="${esc(id)}">${esc(t('Send {name} to the phone', { name }))}</button>` : '');
      return;
    }
    again(t('New code'));
    if (pair.state !== 'failed') { box.innerHTML = said(esc(t('The phone is no longer connected.'))) + came(); return; }
    if (!met) { box.innerHTML = said(esc(t('This PC could not get online to find the phone. Check its internet connection, then press New code.'))); return; }
    box.innerHTML = `<div class="pairfix"><p role="status"><b>${esc(t('The phone and the PC could not reach each other.'))}</b></p><ol>${[t('Connect the phone to the same Wi-Fi as this PC. A guest Wi-Fi does not work.'), t('Turn off VPN on the phone and on this PC.'), t('Press New code and scan it with the phone.')].map(x => `<li>${esc(x)}</li>`).join('')}</ol>
      <p><b>${esc(t('Still not connecting?'))}</b> ${esc(t('Some work and public networks block this. Turn on the phone\'s hotspot, connect this PC to it and try again.'))}</p></div>`;
  };
  /* (a code is good for two minutes: one photographed earlier opens nothing. A window left open stops after a while) */
  let fresh = 0, renewed = 0;
  const begin = () => {
    clearTimeout(fresh); fresh = window.setTimeout(() => { if (pair.state !== 'waiting') return; pair.stop(); if (++renewed < 5) begin(); else { box.innerHTML = said(esc(t('The code has expired.'))); again(t('Show a new code')); } }, 120_000);
    met = false; again();
    const code = newCode(), qr = qrcode(0, 'M'); qr.addData(codeLink(code, WEB_APP)); qr.make(); bar = '';
    const step = (pic: string, l: string) => `<li>${pic}<span>${esc(l)}</span></li>`;
    box.innerHTML = `<div class="pairstart"><div class="qr">${qr.createSvgTag({ cellSize: 5, margin: 4, scalable: true })}</div>
      <ol class="pairhow">${step(SAME_WIFI, t('Put the phone on the same Wi-Fi as this PC'))}${step(SCAN, t('Point the phone\'s camera at the code and open the link'))}${step(SAME_NUMBER, t('See the same number on both, then press Allow here'))}</ol></div><p class="hint">${esc(t('They go straight from the phone to this PC. No file is put online.'))}</p>`;
    let last = 0;
    pair = now = new Pair(code, 'pc', {
      state: draw,
      progress: (d, of, sending, name) => { const p = Math.round(d / Math.max(1, of) * 100); if (p === last && p < 100) return; last = p; bar = p < 100 ? `<div class="pairbar"><span dir="auto">${esc(sending ? t('Sending {name}', { name }) : name)}</span><i><b style="width:${p}%"></b></i></div>` : ''; draw(); },
...keeps(),
      lost: n => { bar = ''; last = 0; if (!bad.includes(n)) bad.unshift(n); draw(); },
      file: f => {
        got.unshift(f); const k = bad.indexOf(f.name); if (k >= 0) bad.splice(k, 1); bar = ''; last = 0; draw();
        /* (one sent by itself opens; of several, only when asked: thirty photos are not thirty tabs) */
        if (opens(f) && f.alone && f.size <= BY_ITSELF) void open(f); else if (!f.path) save(f);
      },
    });
    void pair.start();
  };
  begin();
  wrap.addEventListener('click', async e => {
    const el = e.target as Element;
    if (el.closest('[data-x]')) close();
    else if (el.closest('[data-yes]')) pair.allow();
    else if (el.closest('[data-no]')) { pair.stop(); renewed = 0; begin(); }
    else if (el.closest('[data-again]')) { renewed = 0; begin(); }
    else if (el.closest('[data-open]')) void open(got[Number(el.closest<HTMLElement>('[data-open]')!.dataset.open)]);
    else if (el.closest('[data-keep]')) save(got[Number(el.closest<HTMLElement>('[data-keep]')!.dataset.keep)]);
    else if (el.closest('[data-folder]')) void showInFolder(got.find(g => g.path)!.path!);
    else if (el.closest('[data-send]')) {
      const id = el.closest<HTMLElement>('[data-send]')!.dataset.send!; if (!controller.list().some(d => d.id === id)) return;
      const bytes = await (await import('../app/sign')).shareBytes(id); if (!bytes) return;
      try { await pair.send(new File([bytes as BlobPart], controller.get(id).name.replace(/(\.pdf)?$/i, '.pdf'), { type: 'application/pdf' })); toast(t('Sent to the phone.')); }
      catch { toast(t('It could not be sent.'), 'bad'); }
      draw();
    }
  });
  addEventListener('keydown', key, true); wrap.querySelector<HTMLElement>('[data-x]')!.focus();
}
