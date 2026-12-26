// "From my phone" on the PC: the QR code, then the files as they arrive (each opens by itself), and the open file sent the
// other way.
import qrcode from 'qrcode-generator';
import { esc, toast } from '../app/dom';
import { state, controller } from '../app/state';
import { WEB_APP } from '../phone/link';
import { t } from '../i18n/i18n';
import { downloadBlob } from './keep';
import { readPaths, showInFolder } from '../app/native';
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
  wrap.innerHTML = `<div class="dialog phone pairwin" role="dialog" aria-modal="true" aria-label="${esc(t('Files from my phone'))}"><h2>${esc(t('Files from my phone'))}</h2><div class="pairbody"></div><div class="row"><button class="secondary press" data-x>${esc(t('Close'))}</button></div></div>`;
  document.body.append(wrap);
  const box = wrap.querySelector<HTMLElement>('.pairbody')!, got: Got[] = [], bad: string[] = [];
  let pair: Pair, bar = '';
  const close = () => { clearTimeout(fresh); pair.stop(); now = null; wrap.remove(); removeEventListener('keydown', key, true); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); /* (a key pressed by chance does not end a file on its way) */ if (!pair.taking) close(); } };
  const save = (g: Got) => downloadBlob(g.name, g.blob!);
  const open = async (g: Got) => { const f = g.path ? await readPaths([g.path]) : [{ name: g.name, bytes: new Uint8Array(await g.blob!.arrayBuffer()) }]; if (f.length) await (await import('../app/actions')).openFiles(f); if (wrap.isConnected && pair.state === 'on') draw(); };
  const said = (h: string) => `<p class="pairsay" role="status">${h}</p>`;
  const draw = () => {
    if (pair.state === 'waiting') return;
    if (pair.state === 'joining') { box.innerHTML = said(`<i class="pairspin"></i>${esc(t('Connecting…'))}`); return; }
    if (pair.state === 'asking') {
      clearTimeout(fresh); const who = pair.phone ? t('{phone} wants to connect', { phone: pair.phone }) : t('A phone wants to connect');
      box.innerHTML = `<div class="pairask"><p>${esc(who)}</p><output>${esc(pair.number)}</output><p class="hint">${esc(t('Allow it only if your phone shows the same number.'))}</p><div class="row"><button class="secondary press" data-no>${esc(t('No'))}</button><button class="primary press" data-yes>${esc(t('Allow this phone'))}</button></div></div>`;
      return;
    }
    if (pair.state === 'on') {
      const id = state.activeDoc, name = id ? controller.get(id).name : '';
      box.innerHTML = said(`<i class="pairdot"></i>${esc(t('Your phone is connected'))}`) + bar
        + (got.length ? `<ul class="pairgot">${got.map((g, i) => `<li><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg><span dir="auto">${esc(g.name)}</span><small>${esc(sizeText(g.size))}</small>${opens(g) ? `<button class="lnk" data-open="${i}">${esc(t('Open'))}</button>` : ''}${g.path ? '' : `<button class="lnk" data-keep="${i}">${esc(t('Save'))}</button>`}</li>`).join('')}</ul>` : `<p class="hint">${esc(t('Pick files on the phone. They are kept on this PC.'))}</p>`)
        + (bad.length ? `<p class="hint pairbad" role="status">${esc(t('Did not arrive: {names}', { names: bad.join(', ') }))}</p>` : '')
        + (got.some(g => g.path) ? `<button class="secondary press" data-folder>${esc(t('Show in folder'))}</button>` : '')
        + (id ? `<button class="secondary press" data-send="${esc(id)}">${esc(t('Send {name} to the phone', { name }))}</button>` : '');
      return;
    }
    box.innerHTML = said(esc(pair.state === 'failed' ? t('The phone and the PC could not reach each other. Put both on the same Wi-Fi and try again; some work networks do not allow it.') : t('The phone is no longer connected.'))) + `<button class="primary press" data-again>${esc(t('New code'))}</button>`;
  };
  /* (a code is good for two minutes: one photographed earlier opens nothing. A window left open stops after a while) */
  let fresh = 0, renewed = 0;
  const begin = () => {
    clearTimeout(fresh); fresh = window.setTimeout(() => { if (pair.state !== 'waiting') return; pair.stop(); if (++renewed < 5) begin(); else box.innerHTML = `${said(esc(t('The code has expired.')))}<button class="primary press" data-again>${esc(t('Show a new code'))}</button>`; }, 120_000);
    const code = newCode(), qr = qrcode(0, 'M'); qr.addData(codeLink(code, WEB_APP)); qr.make(); bar = '';
    box.innerHTML = `<div class="qr">${qr.createSvgTag({ cellSize: 5, margin: 4, scalable: true })}</div>
      <ol class="pairhow"><li>${esc(t('Point the phone\'s camera here'))}</li><li>${esc(t('Pick the files'))}</li></ol><p class="hint">${esc(t('They go straight from the phone to this PC. No file is put online.'))}</p>`;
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
