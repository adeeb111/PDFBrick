// "From my phone" on the PC: the QR code, then the files as they arrive (each opens by itself), and the open file sent the
// other way.
import qrcode from 'qrcode-generator';
import { esc, toast } from '../app/dom';
import { state, controller } from '../app/state';
import { WEB_APP } from '../phone/link';
import { t } from '../i18n/i18n';
import { Pair, newCode, codeLink } from './link';

let now: Pair | null = null;
export function openPairWindow() {
  now?.stop();
  const wrap = document.createElement('div'); wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog phone pairwin" role="dialog" aria-modal="true" aria-label="${esc(t('Files from my phone'))}"><h2>${esc(t('Files from my phone'))}</h2><div class="pairbody"></div><div class="row"><button class="secondary press" data-x>${esc(t('Close'))}</button></div></div>`;
  document.body.append(wrap);
  const box = wrap.querySelector<HTMLElement>('.pairbody')!, got: string[] = [];
  let pair: Pair, bar = '';
  const close = () => { pair.stop(); now = null; wrap.remove(); removeEventListener('keydown', key, true); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  const said = (h: string) => `<p class="pairsay" role="status">${h}</p>`;
  const draw = () => {
    if (pair.state === 'waiting') return;
    if (pair.state === 'joining') { box.innerHTML = said(`<i class="pairspin"></i>${esc(t('Connecting…'))}`); return; }
    if (pair.state === 'on') {
      const id = state.activeDoc, name = id ? controller.get(id).name : '';
      box.innerHTML = said(`<i class="pairdot"></i>${esc(t('Your phone is connected'))}`) + bar
        + (got.length ? `<ul class="pairgot">${got.map(n => `<li><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5 9-10"/></svg><span dir="auto">${esc(n)}</span></li>`).join('')}</ul>` : `<p class="hint">${esc(t('Pick files on the phone. They open here.'))}</p>`)
        + (id ? `<button class="secondary press" data-send="${esc(id)}">${esc(t('Send {name} to the phone', { name }))}</button>` : '');
      return;
    }
    box.innerHTML = said(esc(pair.state === 'failed' ? t('The phone and the PC could not reach each other. Put both on the same Wi-Fi and try again; some work networks do not allow it.') : t('The phone is no longer connected.'))) + `<button class="primary press" data-again>${esc(t('New code'))}</button>`;
  };
  const begin = () => {
    const code = newCode(), qr = qrcode(0, 'M'); qr.addData(codeLink(code, WEB_APP)); qr.make(); bar = '';
    box.innerHTML = `<div class="qr">${qr.createSvgTag({ cellSize: 5, margin: 4, scalable: true })}</div>
      <ol class="pairhow"><li>${esc(t('Point the phone\'s camera here'))}</li><li>${esc(t('Pick the files'))}</li></ol><p class="hint">${esc(t('They go straight from the phone to this PC. No file is put online.'))}</p>`;
    let last = 0;
    pair = now = new Pair(code, 'pc', {
      state: draw,
      progress: (d, of, sending, name) => { const p = Math.round(d / Math.max(1, of) * 100); if (p === last && p < 100) return; last = p; bar = p < 100 ? `<div class="pairbar"><span dir="auto">${esc(sending ? t('Sending {name}', { name }) : name)}</span><i><b style="width:${p}%"></b></i></div>` : ''; draw(); },
      file: f => { got.unshift(f.name); bar = ''; draw(); void import('../app/actions').then(A => A.openFiles([{ name: f.name, bytes: f.bytes }])).then(() => { if (wrap.isConnected && pair.state === 'on') draw(); }); },
    });
    void pair.start();
  };
  begin();
  wrap.addEventListener('click', async e => {
    const el = e.target as Element;
    if (el.closest('[data-x]')) close();
    else if (el.closest('[data-again]')) begin();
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
