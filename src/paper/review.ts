// Checking what Paper to Data was unsure of, one value at a time, beside the part of the scan it came from: the
// person confirms it or types what the paper says, then the next. "Check the rest later" keeps the rest amber and on
// the Check these sheet. The scan picture is drawn here, never sent anywhere.
import { esc } from '../core/esc';
import type { Renderer } from '../engine/pdfium';
import { readNumber, settle, withDigits, type PaperTable } from './table';
import { t } from '../i18n/i18n';

const SCALE = 2.5;

export async function reviewFlags(read: { page: number; t: PaperTable }[], renderer: Renderer, bytes: Uint8Array): Promise<number> {
  const todo = read.flatMap(x => {
    // one stop per cell, even when a cell has two reasons
    const seen = new Set<string>();
    return x.t.flags.filter(f => { const k = `${f.r},${f.c}`; if (seen.has(k)) return false; seen.add(k); return true; }).map(f => ({ x, f }));
  });
  if (!todo.length) return 0;
  const pics = new Map<number, HTMLCanvasElement>();
  const pageImage = async (page: number) => {
    if (pics.has(page)) return pics.get(page)!;
    const px = await renderer.withDoc(bytes, (e, doc) => renderer.pixels(e, doc, page, SCALE));
    const c = document.createElement('canvas'); c.width = px.width; c.height = px.height;
    c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height), 0, 0);
    /* (one page at a time: the values are asked about page by page, and each picture is some 12 MB) */
    pics.clear(); pics.set(page, c); return c;
  };
  return new Promise(resolve => {
    let i = 0, fixed = 0;
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    document.body.append(wrap);
    const finish = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); resolve(fixed); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); finish(); } };
    document.addEventListener('keydown', onKey, true);
    const show = async () => {
      if (i >= todo.length) { finish(); return; }
      const { x, f } = todo[i], tb = x.t;
      const cell = tb.boxes[f.r]?.[f.c];
      // the whole line of the paper, so the value is seen with its label
      const line = tb.boxes[f.r]?.filter(Boolean) ?? [];
      let crop = '';
      // the scan picture is a help, not a must: if it cannot be drawn the value is still asked about, with a note
      const img = cell ? await pageImage(x.page).catch(() => null) : null;
      if (cell && img) {
        const x0 = Math.max(0, Math.min(...line.map(b => b!.x)) - 8) * SCALE, x1 = Math.min(img.width / SCALE, Math.max(...line.map(b => b!.x + b!.w)) + 8) * SCALE;
        const y0 = Math.max(0, cell.y - 6) * SCALE, y1 = Math.min(img.height / SCALE, cell.y + cell.h + 6) * SCALE;
        const c = document.createElement('canvas'); c.width = Math.max(1, x1 - x0); c.height = Math.max(1, y1 - y0);
        const g = c.getContext('2d')!;
        g.drawImage(img, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
        g.strokeStyle = '#E5A100'; g.lineWidth = 3; g.strokeRect((cell.x - 3) * SCALE - x0, (cell.y - 3) * SCALE - y0, (cell.w + 6) * SCALE, (cell.h + 6) * SCALE);
        crop = c.toDataURL('image/png');
      }
      const why = tb.flags.filter(g2 => g2.r === f.r && g2.c === f.c).map(g2 => g2.why).join('; ');
      const label = tb.rows[f.r].filter((v, k) => v && k !== f.c).join(' ').slice(0, 60);
      /* letters read as digits: both are offered. An amount (1O.5O) starts as the number, a code (1B) as it is printed */
      const printed = tb.rows[f.r][f.c], digits = readNumber(printed)?.fixed ? withDigits(printed) : '', amount = /[.,]\w{1,2}$/.test(printed);
      const first = digits && amount ? digits : printed, other = digits ? (amount ? printed : digits) : '';
      wrap.innerHTML = `<form class="dialog p2d-review" role="dialog" aria-modal="true" aria-labelledby="p2d-h">
        <div class="p2d-top"><h2 id="p2d-h">${esc(t('Check what the paper says'))}</h2><span class="hint">${esc(t('{n} of {total}', { n: i + 1, total: todo.length }))}</span></div>
        ${crop ? `<img class="p2d-crop" src="${crop}" alt="${esc(t('The part of page {n} this value was read from', { n: x.page + 1 }))}">` : cell ? `<p class="hint">${esc(t('The scan of page {n} could not be drawn here; check the value against the paper.', { n: x.page + 1 }))}</p>` : ''}
        <p class="hint">${label ? `${esc(label)}: ` : ''}${esc(why)}</p>
        <label class="lbl" for="p2d-v">${esc(t('Value on page {n}', { n: x.page + 1 }))}</label>
        <input id="p2d-v" value="${esc(first)}" autocomplete="off" spellcheck="false">
        ${other ? `<button type="button" class="lnk" data-other>${esc(t('Use {value} instead', { value: other }))}</button>` : ''}
        <div class="row"><button type="button" class="lnk p2d-later" data-later>${esc(t('Check the rest later'))}</button><div class="spacer"></div>
          <button type="submit" class="primary press">${esc(t('Looks right'))}</button></div>
      </form>`;
      const input = wrap.querySelector<HTMLInputElement>('#p2d-v')!, ok = wrap.querySelector<HTMLButtonElement>('[type="submit"]')!;
      const was = printed;
      input.oninput = () => { ok.textContent = input.value.trim() === first.trim() ? t('Looks right') : t('Save and next'); };
      const swap = wrap.querySelector<HTMLButtonElement>('[data-other]');
      swap?.addEventListener('click', () => { const v = input.value; input.value = swap.dataset.v ?? other; swap.dataset.v = v; swap.textContent = t('Use {value} instead', { value: v }); input.dispatchEvent(new Event('input')); input.focus(); });
      input.focus(); input.select();
      wrap.querySelector('[data-later]')!.addEventListener('click', finish);
      wrap.querySelector('form')!.addEventListener('submit', e => {
        e.preventDefault();
        if (input.value.trim() !== was.trim()) fixed++;
        settle(tb, f.r, f.c, input.value.trim());
        // a fixed number can raise a new question (the subtotal now right, the total not): it joins the queue
        // (a cell already looked at is not asked again: if the paper itself does not add up, it stays amber)
        for (const g of tb.flags) if (!todo.some(q => q.x === x && q.f.r === g.r && q.f.c === g.c)) todo.push({ x, f: g });
        // and a stop whose question the fix answered (the total that now adds up) goes
        for (let k = todo.length - 1; k > i; k--) { const q = todo[k]; if (q.x === x && !tb.flags.some(g => g.r === q.f.r && g.c === q.f.c)) todo.splice(k, 1); }
        i++; void show();
      });
    };
    void show();
  });
}
