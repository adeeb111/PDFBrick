// "Chart from Excel": pick a spreadsheet, choose the cells and the kind of chart, and get a picture of the chart for a
// drawing or a document. A workbook kept in a project can chart live instead (Sheets ▸ Chart ▸ Brick).
import { esc, toast, readFiles } from '../app/dom';
import { chartSvg, chartData, chartPng, chartName, CHART_TYPES, type ChartType, type ChartData } from './chart';
import { Calc, show, addr, parseRef } from './formula';
import { newSheet, key, used, formulaCells, parseDelimited, guessSeparator, readXlsx, type Sheet } from './sheet-io';
import { decodeText } from '../formats/registry';
import { readNumber } from '../paper/table';
import { t } from '../i18n/i18n';

// numbers as people write them: 1,234.5, 1.234,5 and 1,5 (decimal comma), with a currency sign or a % (charted in
// percent points: 12% is 12)
export const numOf = (v: string) => { const t = v.trim().replace(/\s*%$/, ''); if (!t) return null; /* (very large and very small numbers are shown as 1.23E-10) */ if (/^[-+]?\d+(?:\.\d+)?e[-+]?\d+$/i.test(t)) return Number(t); const n = readNumber(t); return n ? n.v : null; };

export function pickBook(): Promise<{ name: string; book: Sheet[] } | null> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = '.xlsx,.xlsm,.csv,.tsv';
    input.onchange = async () => {
      const [f] = await readFiles([...(input.files ?? [])]);
      if (!f) { resolve(null); return; }
      try {
        if (/\.(xlsx|xlsm)$/i.test(f.name)) resolve({ name: f.name, book: readXlsx(f.bytes) });
        else {
          const text = decodeText(f.bytes), s = newSheet('Sheet1');
          parseDelimited(text, guessSeparator(text, f.name)).forEach((r, ri) => r.forEach((v, ci) => v !== '' && s.cells.set(key(ri, ci), v)));
          resolve({ name: f.name, book: [s] });
        }
      } catch (e) { toast(t('{name} could not be read: {why}', { name: f.name, why: (e as Error).message }), 'bad'); resolve(null); }
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}

/** Asks for a spreadsheet and a chart; resolves to the chart as a PNG, or null when cancelled. */
export async function chartFromFile(): Promise<{ src: string; w: number; h: number; title: string; origin: { file: string; where: string; at: number }; spec?: { type: ChartType; title: string; data: ChartData } } | null> {
  const got = await pickBook();
  if (!got) return null;
  const sheets = got.book.filter(s => used(s).rows);
  if (!sheets.length) { toast(t('{name} has no cells with values.', { name: got.name }), 'bad'); return null; }
  const st = (sn: string, r: number, c: number) => got.book.find(b => b.name === sn)?.styles.get(key(r, c));
  const calc = new Calc({ formulas: (sn: string) => formulaCells(got.book.find(b => b.name === sn)), names: (sn: string) => got.book.find(b => b.name === sn)?.names, raw: (s, r, c) => got.book.find(b => b.name === s)?.cells.get(key(r, c)) ?? '', sheets: () => got.book.map(b => b.name), text: (s, r, c) => st(s, r, c)?.fmt === 'text', fmt: (s, r, c) => st(s, r, c)?.fmt });
  const whole = (s: Sheet) => { const u = used(s); return `A1:${addr(u.rows - 1, u.cols - 1)}`; };
  let sheet = sheets[0], type: ChartType = 'bar', range = whole(sheet), title = got.name.replace(/\.[^.]+$/, '');
  const W = 560, H = 320, MAX_R = 500, MAX_C = 60;
  let cut = false;

  const cells = (): string[][] | null => {
    // a range may name its sheet as Excel writes it (Sheet2!A1:B9, 'My data'!A1:B9): that sheet is charted
    let text = range;
    const named = /^\s*(?:'((?:[^']|'')+)'|([^!:]+))!(.*)$/.exec(text);
    if (named) {
      const want = (named[1] ?? named[2]).replace(/''/g, "'").trim().toLowerCase(), found = sheets.find(s => s.name.toLowerCase() === want);
      if (!found) return null;
      sheet = found; text = named[3];
      if (pick) pick.value = String(sheets.indexOf(found));
    }
    // one cell (B2) is a range of one
    const [p, q] = text.split(':'), a = parseRef(p.trim()), b = parseRef((q ?? p).trim());
    if (!a || !b) return null;
    // a chart of more than 500 rows or 60 columns cannot be read: the top-left part is charted, and the preview says so
    cut = Math.abs(a.r - b.r) + 1 > MAX_R || Math.abs(a.c - b.c) + 1 > MAX_C;
    const out: string[][] = [];
    for (let r = Math.min(a.r, b.r); r <= Math.max(a.r, b.r) && out.length < MAX_R; r++) {
      const row: string[] = [];
      for (let c = Math.min(a.c, b.c); c <= Math.max(a.c, b.c) && row.length < MAX_C; c++) row.push(sheet.cells.has(key(r, c)) ? show(calc.value(sheet.name, r, c), calc.fmtAt(sheet.name, r, c)) : '');
      out.push(row);
    }
    return out;
  };
  /** the dialog's sheet list, shown on the sheet a range names */
  let pick: HTMLSelectElement | null = null;

  return new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'dialog-wrap';
    wrap.innerHTML = `<form class="dialog wide chartdlg" role="dialog" aria-modal="true" aria-label="${esc(t('Chart from Excel'))}"><h2>${esc(t('Chart from {name}', { name: got.name }))}</h2>
      <div class="chartgrid"><div class="chartopts">
        ${sheets.length > 1 ? `<label class="lbl" for="ch-sheet">${t('Sheet')}</label><select id="ch-sheet">${sheets.map((s, i) => `<option value="${i}">${esc(s.name)}</option>`).join('')}</select>` : ''}
        <label class="lbl" for="ch-range">${t('Cells')}</label><input id="ch-range" value="${range}" spellcheck="false" autocomplete="off">
        <p class="hint">${t('The first row and column are used as names when they hold text.')}</p>
        <span class="lbl">${t('Kind')}</span><div class="seg" role="radiogroup" aria-label="${esc(t('Kind of chart'))}">${CHART_TYPES.map(k => `<button type="button" role="radio" data-t="${k}" aria-checked="${k === type}">${esc(chartName(k))}</button>`).join('')}</div>
        <label class="lbl" for="ch-title">${t('Title')}</label><input id="ch-title" value="${esc(title)}" autocomplete="off">
      </div><div class="chartprev" aria-live="polite"></div></div>
      <div class="row"><button type="button" class="secondary press" data-x>${t('Cancel')}</button><button class="primary press">${t('Add chart')}</button></div></form>`;
    document.body.append(wrap);
    const form = wrap.querySelector('form')!, prev = wrap.querySelector<HTMLElement>('.chartprev')!;
    const rangeIn = wrap.querySelector<HTMLInputElement>('#ch-range')!;
    pick = wrap.querySelector<HTMLSelectElement>('#ch-sheet');
    let svg = '', data: ChartData | null = null;
    const draw = () => {
      const c = cells();
      const d = c ? chartData(c, numOf) : null;
      if (!d || !d.series.length) { svg = ''; prev.innerHTML = `<p class="hint">${c ? t('No numbers in these cells to chart.') : t('Write the cells like A1:D12 or Sheet2!A1:D12.')}</p>`; return; }
      // percentages are charted in percent points, so the axis says %
      if (c!.some(r => r.some(v => /%\s*$/.test(v)))) d.unit = '%';
      svg = chartSvg(type, d, title, W, H); data = d;
      prev.innerHTML = svg + (cut ? `<p class="hint">${t('Only the first {rows} rows and {cols} columns of these cells are charted.', { rows: MAX_R, cols: MAX_C })}</p>` : '');
    };
    wrap.querySelector<HTMLSelectElement>('#ch-sheet')?.addEventListener('change', e => { sheet = sheets[Number((e.target as HTMLSelectElement).value)]; range = whole(sheet); rangeIn.value = range; draw(); });
    rangeIn.addEventListener('input', () => { range = rangeIn.value.toUpperCase(); draw(); });
    wrap.querySelector<HTMLInputElement>('#ch-title')!.addEventListener('input', e => { title = (e.target as HTMLInputElement).value.slice(0, 120); draw(); });
    wrap.querySelector('.seg')!.addEventListener('click', e => {
      const k = (e.target as HTMLElement).closest<HTMLElement>('[data-t]')?.dataset.t as ChartType | undefined;
      if (!k) return;
      type = k;
      wrap.querySelectorAll('.seg [data-t]').forEach(b => b.setAttribute('aria-checked', String((b as HTMLElement).dataset.t === k)));
      draw();
    });
    const done = (v: Awaited<ReturnType<typeof chartFromFile>>) => { wrap.remove(); resolve(v); };
    wrap.querySelector('[data-x]')!.addEventListener('click', () => done(null));
    wrap.addEventListener('keydown', e => { if (e.key === 'Escape') done(null); });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (!svg) { rangeIn.focus(); return; }
      done({ ...(await chartPng(svg)), title, origin: { file: got.name, where: `${sheet.name} ${range}`, at: Date.now() }, ...(data ? { spec: { type, title, data, ...(cut ? { cut } : {}) } } : {}) });
    });
    draw();
    rangeIn.focus(); rangeIn.select();
  });
}
