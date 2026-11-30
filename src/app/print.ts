// Print (Ctrl+P, the Print button): a print window like a PDF reader's. Pick the pages, how they sit on the paper
// (fit, actual size, shrink, a custom scale), the paper and its orientation, several pages on one sheet, black and
// white, with or without comments and form fields; a preview shows each sheet as it will come out. Printing then draws
// the chosen pages with PDFium at print resolution into a print-only layer and opens the system print window, where the
// printer, copies and two-sided printing are chosen. Unsaved drawings and text boxes are put into the PDF first, as Save
// does. Drawing the pages ourselves means it prints the same in the browser and the desktop app.
import { state, controller, renderer } from './state';
import { drawings } from '../draw/store';
import { toast, esc } from './dom';
import { chosenPages, layoutSheets, type PrintOpts, type Sheet, type Cell, type Which, type Subset, type Handling, type Sizing, type Paper, type Orient } from './print-layout';
const KEY = 'pdfbrick.print';

function remembered(): Partial<PrintOpts> { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } }
function remember(o: PrintOpts) { const { which: _w, range: _r, subset: _s, reverse: _v, ...keep } = o; try { localStorage.setItem(KEY, JSON.stringify(keep)); } catch { /* not kept */ } }

const pct = (v: number, of: number) => `${(v / of * 100).toFixed(4)}%`;
const cellHtml = (sh: Sheet, c: Cell, src: string, gray: boolean) =>
  `<img src="${src}" alt="" style="left:${pct(c.x, sh.w)};top:${pct(c.y, sh.h)};width:${pct(c.w, sh.w)};height:${pct(c.h, sh.h)}${gray ? ';filter:grayscale(1)' : ''}">`;

let busy = false;

export async function printActive() {
  const id = state.activeDoc;
  if (!id) { toast('Open a file to print it.'); return; }
  if (busy || document.querySelector('.printdlg')) return;
  busy = true;
  try {
    if (drawings.isDirty(id)) { const { commitDrawings } = await import('../draw/commit'); if (!(await commitDrawings(id, 'editable', true))) return; }
    const rev = controller.current(id);
    const pc = await import('../core/page-color');
    const { PDFDocument } = await import('pdf-lib');
    const colored = pc.hasPageColor(await PDFDocument.load(rev.bytes, { updateMetadata: false }));
    const loaded = await renderer.sync(id, rev.id, rev.bytes);
    const sizes = loaded.doc.pages.map(p => ({ w: p.size.width, h: p.size.height }));
    const o = await askPrint(id, controller.get(id).name, sizes, colored);
    if (!o) return;
    await printWith(id, o, sizes);
  } catch (e) {
    toast(`Could not print: ${String((e as Error).message ?? e)}`, 'bad');
  } finally { busy = false; }
}

const SEL = (name: string, value: string, opts: [string, string][]) =>
  `<select name="${name}">${opts.map(([v, l]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;

/** The print window. Resolves with the choices, or null for Cancel. */
function askPrint(docId: string, name: string, sizes: { w: number; h: number }[], colored: boolean): Promise<PrintOpts | null> {
  const r = remembered();
  const o: PrintOpts = {
    which: 'all', range: '', subset: 'all', reverse: false, handling: r.handling ?? 'scale', sizing: r.sizing ?? 'fit', scale: r.scale ?? 100, paper: r.paper ?? 'auto',
    orient: r.orient ?? 'auto', perSheet: r.perSheet ?? 1, gray: r.gray ?? false, marks: r.marks ?? true, white: r.white ?? false,
  };
  const total = sizes.length;
  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    const RADIO = (name: string, value: string, label: string, on: boolean, extra = '') => extra ? `<div class="prow"><label class="chk"><input type="radio" name="${name}" value="${value}" ${on ? 'checked' : ''}> ${label}</label>${extra}</div>` : `<label class="chk"><input type="radio" name="${name}" value="${value}" ${on ? 'checked' : ''}> ${label}</label>`;
    const HANDLE: [Handling, string][] = [['scale', 'Scale'], ['multi', 'Multiple pages per sheet'], ['booklet', 'Booklet'], ['tile', 'Tile large pages']];
    wrap.innerHTML = `<form class="dialog printdlg" role="dialog" aria-modal="true" aria-label="Print">
      <h2>Print <span class="pname">${esc(name)}</span></h2>
      <div class="pcols">
        <div class="popts">
          <div class="ptop">
            <label class="chk"><input type="checkbox" name="gray" ${o.gray ? 'checked' : ''}> Print as grayscale</label>
            ${colored ? `<label class="chk"><input type="checkbox" name="white" ${o.white ? 'checked' : ''}> White paper (no page colour)</label>` : ''}
          </div>
          <fieldset><legend>Print range</legend>
            ${RADIO('which', 'current', `Current page (${state.currentPage + 1})`, false)}
            ${RADIO('which', 'all', `All pages (${total})`, true)}
            ${RADIO('which', 'custom', 'Pages', false, `<div class="prange"><input name="range" placeholder="Example: 1-3, 5, 8-" autocomplete="off" spellcheck="false" aria-label="Pages to print"><span>/ ${total}</span></div>`)}
            <div class="pline"><span>Subset</span>${SEL('subset', 'all', [['all', 'All pages in range'], ['odd', 'Odd pages only'], ['even', 'Even pages only']])}</div>
            <label class="chk"><input type="checkbox" name="reverse"> Reverse pages</label>
          </fieldset>
          <fieldset><legend>Print handling</legend>
            <div class="pseg" role="radiogroup" aria-label="Print handling">${HANDLE.map(([v, l]) => `<label><input type="radio" name="handling" value="${v}" ${v === o.handling ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
            <div class="ph" data-h="scale">
              ${RADIO('sizing', 'actual', 'None (actual size)', o.sizing === 'actual')}
              ${RADIO('sizing', 'fit', 'Fit to printer margins', o.sizing === 'fit')}
              ${RADIO('sizing', 'shrink', 'Reduce to printer margins', o.sizing === 'shrink')}
              ${RADIO('sizing', 'custom', 'Custom scale', o.sizing === 'custom', `<span class="withunit pscale"><input type="number" name="scale" min="10" max="400" step="5" value="${o.scale}" aria-label="Custom scale"><em>%</em></span>`)}
            </div>
            <div class="ph" data-h="multi"><div class="pline"><span>Pages per sheet</span>${SEL('perSheet', String(o.perSheet > 1 ? o.perSheet : 2), [['2', '2'], ['4', '4'], ['6', '6'], ['9', '9']])}</div></div>
            <div class="ph" data-h="booklet"><p class="hint">Two pages on each side of a sheet. Print on both sides, flipping on the short edge, then fold the stack in half.</p></div>
            <div class="ph" data-h="tile"><p class="hint">Pages bigger than the paper print at full size over several sheets that overlap a little, ready to tape together.</p></div>
          </fieldset>
          <div class="ptwo">
            <fieldset><legend>Orientation</legend>${SEL('orient', o.orient, [['auto', 'Auto portrait/landscape'], ['portrait', 'Portrait'], ['landscape', 'Landscape']])}</fieldset>
            <fieldset><legend>Paper</legend>${SEL('paper', o.paper, [['auto', 'Same as the pages'], ['letter', 'Letter (8.5 × 11 in)'], ['legal', 'Legal (8.5 × 14 in)'], ['a4', 'A4 (210 × 297 mm)'], ['a3', 'A3 (297 × 420 mm)']])}</fieldset>
          </div>
          <fieldset><legend>Print what</legend>${SEL('marks', o.marks ? 'yes' : 'no', [['yes', 'Document and markups'], ['no', 'Document only']])}</fieldset>
        </div>
        <div class="pprev">
          <div class="pinfo"><span>Document: <b class="pdoc"></b></span><span>Paper: <b class="ppaper"></b></span></div>
          <div class="pstage"><div class="psheet"></div></div>
          <div class="pnav"><button type="button" class="iconbtn press" data-p="prev" aria-label="Previous sheet"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
            <span class="pcount" aria-live="polite"></span>
            <button type="button" class="iconbtn press" data-p="next" aria-label="Next sheet"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button></div>
        </div>
      </div>
      <p class="hint">The printer, copies and two-sided printing are chosen in the next window.</p>
      <div class="row"><button type="button" class="secondary press" data-x>Cancel</button><button class="primary press" data-go>Print</button></div>
    </form>`;
    document.body.append(wrap);
    const form = wrap.querySelector<HTMLFormElement>('form')!;
    const el = <T extends HTMLElement>(n: string) => form.elements.namedItem(n) as unknown as T;
    const range = el<HTMLInputElement>('range'), stage = wrap.querySelector<HTMLElement>('.pstage')!, sheetEl = wrap.querySelector<HTMLElement>('.psheet')!;
    let sheets: Sheet[] = [], at = 0, bad = '';
    const thumbs = new Map<number, string>();

    const radio = (n: string) => (form.querySelector<HTMLInputElement>(`input[name="${n}"]:checked`)?.value ?? '');
    const read = () => {
      o.which = radio('which') as Which; o.range = range.value; o.subset = el<HTMLSelectElement>('subset').value as Subset; o.reverse = el<HTMLInputElement>('reverse').checked;
      o.handling = radio('handling') as Handling; o.sizing = radio('sizing') as Sizing; o.scale = Math.max(10, Math.min(400, Number(el<HTMLInputElement>('scale').value) || 100));
      o.perSheet = o.handling === 'multi' ? Number(el<HTMLSelectElement>('perSheet').value) : 1; o.paper = el<HTMLSelectElement>('paper').value as Paper; o.orient = el<HTMLSelectElement>('orient').value as Orient;
      o.gray = el<HTMLInputElement>('gray').checked; o.marks = el<HTMLSelectElement>('marks').value === 'yes'; o.white = !!(form.elements.namedItem('white') as HTMLInputElement | null)?.checked;
    };
    const inches = (pt: { w: number; h: number }) => `${(pt.w / 72).toFixed(1)} × ${(pt.h / 72).toFixed(1)} in`;
    const draw = async () => {
      const sh = sheets[at];
      wrap.querySelector('.pcount')!.textContent = bad || (sheets.length ? `Sheet ${at + 1} of ${sheets.length}` : '');
      if (sh) wrap.querySelector('.ppaper')!.textContent = inches(sh);
      (wrap.querySelector('[data-p="prev"]') as HTMLButtonElement).disabled = at <= 0;
      (wrap.querySelector('[data-p="next"]') as HTMLButtonElement).disabled = at >= sheets.length - 1;
      if (!sh) { sheetEl.innerHTML = ''; sheetEl.style.width = sheetEl.style.height = '0'; return; }
      // the sheet as large as the preview allows, in its own proportions
      const k = Math.min((stage.clientWidth - 32) / sh.w, (stage.clientHeight - 32) / sh.h);
      sheetEl.style.width = `${sh.w * k}px`; sheetEl.style.height = `${sh.h * k}px`;
      sheetEl.innerHTML = sh.cells.map(c => cellHtml(sh, c, thumbs.get(c.i) ?? '', o.gray)).join('');
      const want = at;
      for (const [j, c] of sh.cells.entries()) {
        if (thumbs.has(c.i)) continue;
        const url = await renderer.page(docId, c.i, Math.min(1, (c.w * k * devicePixelRatio) / (sizes[c.i].w * 96 / 72))).catch(() => '');
        thumbs.set(c.i, url);
        if (at !== want) return;
        const img = sheetEl.querySelectorAll('img')[j]; if (img) img.src = url;
      }
    };
    const update = () => {
      read();
      range.classList.toggle('off', o.which !== 'custom');
      el<HTMLSelectElement>('subset').disabled = o.which === 'current';
      el<HTMLInputElement>('scale').disabled = o.sizing !== 'custom';
      wrap.querySelectorAll<HTMLElement>('.ph').forEach(p => { p.hidden = p.dataset.h !== o.handling; });
      range.setCustomValidity('');
      try { bad = ''; sheets = layoutSheets(sizes, chosenPages(o, total, state.currentPage), o); }
      catch (e) { bad = (e as Error).message; sheets = []; range.setCustomValidity(bad); }
      at = Math.min(at, Math.max(0, sheets.length - 1));
      const firstPage = sheets[0]?.cells[0] ? sizes[sheets[0].cells[0].i] : sizes[state.currentPage];
      wrap.querySelector('.pdoc')!.textContent = firstPage ? inches(firstPage) : '';
      wrap.querySelector('.ppaper')!.textContent = sheets[at] ? inches(sheets[at]) : '';
      (wrap.querySelector('[data-go]') as HTMLButtonElement).textContent = sheets.length ? `Print ${sheets.length} sheet${sheets.length === 1 ? '' : 's'}` : 'Print';
      void draw();
    };
    form.addEventListener('input', update);
    form.addEventListener('change', update);
    wrap.querySelector('[data-p="prev"]')!.addEventListener('click', () => { if (at > 0) { at--; void draw(); } });
    wrap.querySelector('[data-p="next"]')!.addEventListener('click', () => { if (at < sheets.length - 1) { at++; void draw(); } });
    const done = (v: PrintOpts | null) => { wrap.remove(); removeEventListener('keydown', keys, true); resolve(v); };
    const keys = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
    addEventListener('keydown', keys, true);
    wrap.querySelector('[data-x]')!.addEventListener('click', () => done(null));
    wrap.addEventListener('mousedown', e => { if (e.target === wrap) done(null); });
    form.addEventListener('submit', e => {
      e.preventDefault(); update();
      if (bad || !sheets.length) { range.reportValidity(); return; }
      remember(o); done({ ...o });
    });
    update();
    form.querySelector<HTMLInputElement>('input[name="which"]:checked')?.focus();
    range.addEventListener('focus', () => { (form.querySelector('input[name="which"][value="custom"]') as HTMLInputElement).checked = true; update(); });
  });
}

/** Draws the chosen pages at print resolution and opens the system print window. */
async function printWith(id: string, o: PrintOpts, sizes: { w: number; h: number }[]) {
  let bytes = controller.current(id).bytes;
  if (o.white) { const pc = await import('../core/page-color'); bytes = await pc.withPageColor(bytes, null); }
  const pages = chosenPages(o, sizes.length, state.currentPage), sheets = layoutSheets(sizes, pages, o);
  const want = [...new Set(pages)];
  if (want.length > 20) toast(`Getting ${want.length} pages ready to print…`);
  // about 150 dpi at the size each page prints; long jobs a little less, so they do not run out of memory
  const dpi = want.length > 150 ? 110 : want.length > 60 ? 130 : 150;
  const printed = new Map<number, number>(); /* page -> its largest printed scale */
  for (const sh of sheets) for (const c of sh.cells) printed.set(c.i, Math.max(printed.get(c.i) ?? 0, c.w / sizes[c.i].w));
  const urls = new Map<number, string>();
  try {
    await renderer.withDoc(bytes, async (e, doc) => {
      for (const i of want) {
        const scale = Math.max(0.5, Math.min(4, (printed.get(i) ?? 1) * dpi / 72));
        const blob = await e.renderPage(doc, doc.pages[i], { scaleFactor: scale, withAnnotations: o.marks }).toPromise();
        urls.set(i, URL.createObjectURL(blob as Blob));
      }
    });
    document.querySelector('.printroot')?.remove();
    const root = document.createElement('div');
    root.className = 'printroot';
    root.setAttribute('aria-hidden', 'true');
    // one named @page per sheet size, so each sheet goes to the printer at its own size and orientation
    const names = new Map<string, string>();
    for (const sh of sheets) { const k = `${sh.w.toFixed(2)}x${sh.h.toFixed(2)}`; if (!names.has(k)) names.set(k, `ps${names.size}`); }
    const css = [...names].map(([k, n]) => { const [w, h] = k.split('x'); return `@page ${n} { size: ${w}pt ${h}pt; margin: 0; } .psheet.${n} { page: ${n}; width: ${w}pt; height: ${h}pt; }`; }).join('\n');
    root.innerHTML = `<style>${css}</style>${sheets.map(sh => `<div class="psheet ${names.get(`${sh.w.toFixed(2)}x${sh.h.toFixed(2)}`)}">${sh.cells.map(c => cellHtml(sh, c, urls.get(c.i)!, o.gray)).join('')}</div>`).join('')}`;
    document.body.append(root);
    await Promise.all([...root.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
    const done = () => { root.remove(); urls.forEach(u => URL.revokeObjectURL(u)); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    // some webviews never send afterprint; clean up once the dialog has had time to take the pages
    setTimeout(() => { if (root.isConnected) done(); }, 60_000);
  } catch (e) { urls.forEach(u => URL.revokeObjectURL(u)); throw e; }
}
