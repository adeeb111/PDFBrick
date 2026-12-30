// Inspect ▸ Simulator: "what if?" on any table of the document in view. Type over a number; the line's worked-out
// cells and every total that counts it follow, and so do the places elsewhere in the document that say an old total.
// The document is never changed: the simulation can be kept as a document of its own (said to be a simulation) or
// opened in Sheets with real formulas, to keep trying.
import { esc, toast } from '../app/dom';
import { sendTo, sendButton } from '../app/sendto';
import { state, controller } from '../app/state';
import { t, tn, dateTime } from '../i18n/i18n';
import { may, refused, rightsOf } from '../core/rights';
import type { CheckPage } from '../inspect/consistency';
import { emptyDrop } from '../ui/drop';

let mounts = 0;
const read = new WeakMap<Uint8Array, Promise<CheckPage[]>>();
/* the table chosen and the numbers typed, per document (kept while PDFBrick is open) */
const chosen = new Map<string, number>(), typed = new Map<string, Map<string, string>>();
/* a table sent here (Send to ▸ Simulator): from a page of a file, or on its own (Collect's table, a drawn table) */
let given: { rows: string[][]; name: string; docId?: string; page?: number } | null = null;
/** Opens the Simulator on this table next time it is shown. */
export function simulateTable(rows: string[][], name: string, docId?: string, page?: number) { given = { rows, name, docId, page }; }

export async function mountSimulator(body: HTMLElement, outer: () => boolean) {
  const gen = ++mounts, still = () => outer() && gen === mounts;
  /* a table on its own: simulated without a document around it */
  if (given && !given.docId) { const g = given; given = null; return mountOn(body, still, [{ page: 0, rows: g.rows }], g.name, `given:${g.name}`, []); }
  if (!state.activeDoc) { body.innerHTML = emptyDrop(t('Simulator'), t('Open a document with a table to try other numbers in it.')); return; }
  const id = state.activeDoc, d = controller.get(id), bytes = controller.current(id).bytes;
  body.innerHTML = `<p class="hint" style="padding:24px" role="status">${esc(t('Reading the document…'))}</p>`;
  let job = read.get(bytes);
  if (!job) { job = import('./check').then(m => m.readForCheck(bytes)).then(r => r.pages); read.set(bytes, job); }
  let pages: CheckPage[];
  try { pages = await job; } catch { read.delete(bytes); if (still()) body.innerHTML = `<p class="hint" style="padding:24px">${esc(t('The document could not be read.'))}</p>`; return; }
  if (!still()) return;
  const { readNumber } = await import('../inspect/amount');
  const tables = pages.flatMap((p, i) => p.tables.map(rows => ({ page: i + 1, rows }))).filter(x => x.rows.flat().filter(c => readNumber(c)).length >= 2);
  if (!tables.length) { body.innerHTML = `<div class="empty"><div class="drop"><h1>${esc(t('Simulator'))}</h1><p>${esc(t('No table with numbers was found in {name}.', { name: d.name }))}</p></div></div>`; return; }
  /* sent from a page: that page's table (the one with the same cells, else the first there) */
  if (given?.docId === id) {
    const g = given, label = g.rows.length === 1 ? g.rows[0][0]?.trim() : '';
    /* (a finding sends only its total's label: the table on its page that has that row) */
    const at = tables.findIndex(x => x.page === g.page && (JSON.stringify(x.rows) === JSON.stringify(g.rows) || (!!label && x.rows.some(r => r.some(c => c.trim() === label)))));
    const first = tables.findIndex(x => x.page === given!.page);
    if (at >= 0 || first >= 0) chosen.set(id, at >= 0 ? at : first);
    given = null;
  }
  return mountOn(body, still, tables, d.name, id, pages);
}

async function mountOn(body: HTMLElement, still: () => boolean, tables: { page: number; rows: string[][] }[], docName: string, id: string, pages: CheckPage[]) {
  if (!still()) return;
  const S = await import('../inspect/simulate');
  const { readNumber } = await import('../inspect/amount');
  const d = { name: docName };
  const ti = Math.min(chosen.get(id) ?? 0, tables.length - 1), tb = tables[ti];
  const key = `${id}:${ti}`, edits = typed.get(key) ?? new Map<string, string>(); typed.set(key, edits);
  const m = S.model(tb.rows);
  const totalRows = new Set(m.totals.map(x => x.r));
  const mixed = S.mixedUnits(tb.rows, m.start, Math.max(...tb.rows.map(r => r.length))).some(Boolean);

  const draw = () => {
    const sim = S.simulate(tb.rows, edits, m);
    const ch = new Map(sim.changed.map(c => [`${c.r},${c.c}`, c]));
    const said = S.mentions(pages, sim.changed);
    const totals = sim.changed.filter(c => c.why === 'total');
    const diff = (c: { was: string; now: string }) => { const a = readNumber(c.was), b = readNumber(c.now); if (!a || !b) return ''; const dv = b.value - a.value; return `${dv >= 0 ? '+' : '−'}${S.formatLike(Math.abs(dv), c.now)}`; };
    const cell = (r: number, c: number) => {
      const v = sim.rows[r][c] ?? '', was = tb.rows[r][c] ?? '', x = ch.get(`${r},${c}`), isNum = S.isNumber(was);
      const head = r < m.start;
      if (head) return `<th scope="col">${esc(v)}</th>`;
      if (!isNum) return c === 0 ? `<th scope="row" dir="auto">${esc(v)}</th>` : `<td dir="auto">${esc(v)}</td>`;
      return `<td class="sm-num${x ? ` sm-${x.why}` : ''}"><input data-cell="${r},${c}" value="${esc(v)}" inputmode="decimal" aria-label="${esc(t('{row}, {col}', { row: tb.rows[r][0] || t('Row {n}', { n: r + 1 }), col: tb.rows[0]?.[c] || t('Column {n}', { n: c + 1 }) }))}"${totalRows.has(r) ? ' class="sm-total"' : ''}>${x && x.why !== 'edit' ? `<s aria-label="${esc(t('was {value}', { value: was }))}">${esc(was)}</s>` : ''}</td>`;
    };
    const cols = Math.max(...tb.rows.map(r => r.length));
    const focus = (document.activeElement as HTMLElement | null)?.dataset?.cell;
    body.innerHTML = `<div class="dreport smview">
      <header class="verdict note"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19h16M7 16V9M12 16V5M17 16v-4"/></svg>
        <div><h1>${esc(t('Simulator'))}</h1><p>${esc(t('A simulation: {name} is not changed.', { name: d.name }))}</p></div>
        ${tables.length > 1 ? `<label class="smpick">${esc(t('Table'))} <select data-sm="table">${tables.map((x, i) => `<option value="${i}"${i === ti ? ' selected' : ''}>${esc(t('Table {n} · page {page}', { n: i + 1, page: x.page }))}</option>`).join('')}</select></label>` : ''}</header>
      <section class="dsec"><p class="hint">${esc(t('Type over any number. Totals and worked-out cells follow; a total you type over keeps your number.'))}${mixed ? ` ${esc(t('A column with more than one currency or unit is not added up.'))}` : ''}${S.hasTaxLine(tb.rows, m) ? ` ${esc(t('A tax line stays as printed.'))}` : ''}</p>${m.unsure.length ? `<p class="hint" role="note">${esc(t('Not worked out, because the lines do not add up to it: {labels}', { labels: m.unsure.map(x => x.label.slice(0, 40)).slice(0, 3).join(', ') + (m.unsure.length > 3 ? '…' : '') }))}</p>` : ''}
        <div class="cl-scroll"><table class="cl-table smgrid">${tb.rows.map((_row, r) => `<tr${totalRows.has(r) ? ' class="sm-totalrow"' : ''}>${Array.from({ length: cols }, (_, c) => cell(r, c)).join('')}</tr>`).join('')}</table></div>
        <div class="cl-do"><button class="secondary press" data-sm="reset"${edits.size ? '' : ' disabled'}>${esc(t('Start again'))}</button><button class="primary press" data-sm="doc">${esc(t('Keep as a document'))}</button><button class="secondary press" data-sm="sheet">${esc(t('Keep trying in Sheets'))}</button>${sendButton('data-sm="send"')}</div></section>
      <section class="dsec"><h2>${esc(t('What changes'))}</h2>
        ${totals.length ? `<ul class="smchanges">${totals.map(c => `<li><span dir="auto">${esc(tb.rows[c.r].find(x => x.trim() && !readNumber(x)) ?? '')}</span><s>${esc(c.was)}</s> → <b>${esc(c.now)}</b> <span class="pill">${esc(diff(c))}</span></li>`).join('')}</ul>` : `<p class="hint">${esc(t('Nothing yet: change a number above.'))}</p>`}
        ${said.length ? `<h3>${esc(t('Also said elsewhere in the document'))}</h3><ul class="smchanges">${said.map(x => `<li>${esc(t('Page {n}', { n: x.page }))}: <span dir="auto">${esc(x.text)}</span> → <b>${esc(x.now)}</b></li>`).join('')}</ul>` : ''}
      </section></div>`;
    if (focus) { const el = body.querySelector<HTMLInputElement>(`[data-cell="${focus}"]`); el?.focus(); el?.setSelectionRange(el.value.length, el.value.length); }
    return { sim, said, totals };
  };
  let last = draw();

  body.oninput = e => {
    const inp = (e.target as HTMLElement).closest<HTMLInputElement>('[data-cell]'); if (!inp) return;
    const [r, c] = inp.dataset.cell!.split(',').map(Number);
    if (inp.value === tb.rows[r][c]) edits.delete(inp.dataset.cell!);
    else if (readNumber(inp.value)) edits.set(inp.dataset.cell!, inp.value);
    else {
      /* emptied, or not a number yet: worked out with the number on the paper, never with the last one typed. What is in
         the box stays there while it is typed; leaving it puts the paper's number back */
      const said = inp.value, at = inp.dataset.cell!; edits.delete(at); last = draw();
      const box = body.querySelector<HTMLInputElement>(`[data-cell="${at}"]`); if (box) box.value = said;
      return;
    }
    last = draw();
  };
  body.onchange = e => {
    const box = (e.target as HTMLElement).closest<HTMLInputElement>('[data-cell]');
    if (box && !readNumber(box.value)) { const [r, c] = box.dataset.cell!.split(',').map(Number); box.value = tb.rows[r][c]; }
    const sel = (e.target as HTMLElement).closest<HTMLSelectElement>('[data-sm="table"]');
    if (sel) { chosen.set(id, Number(sel.value)); void mountOn(body, still, tables, docName, id, pages); }
  };
  body.onclick = async e => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-sm]')?.dataset.sm;
    if (a === 'reset') { edits.clear(); last = draw(); return; }
    /* each of these takes the table out of the document */
    if ((a === 'send' || a === 'doc' || a === 'sheet') && !may(id, 'copy')) { toast(refused('copy', rightsOf(id)), 'bad'); return; }
    if (a === 'send') { sendTo((e.target as HTMLElement).closest<HTMLElement>('[data-sm="send"]')!, { kind: 'table', rows: last.sim.rows, name: `${docName.replace(/\.[^.]+$/, '')} (${t('simulation')})` }); return; }
    const base = d.name.replace(/\.[^.]+$/, '');
    if (a === 'doc') {
      const rowsHtml = last.sim.rows.map((row, r) => `<tr>${row.map((v, c) => { const x = last.sim.changed.find(y => y.r === r && y.c === c); const tag = r < m.start ? 'th' : 'td'; return `<${tag}${x ? ' style="background:#F6E9E4"' : ''}>${x ? `<b>${esc(v)}</b> <s>${esc(x.was)}</s>` : esc(v)}</${tag}>`; }).join('')}</tr>`).join('');
      const html = `<p style="color:#A6321F"><b>${esc(t('Simulation'))}</b> · ${esc(t('Made from {name} on {date}. Not the original: nothing in {name} was changed.', { name: d.name, date: dateTime(Date.now()) }))}</p>
        <h1>${esc(t('What if: {name}', { name: base }))}</h1>
        <table border="1" style="border-collapse:collapse;width:100%">${rowsHtml}</table>
        <h2>${esc(t('What changes'))}</h2>${last.totals.length ? `<ul>${last.totals.map(c => `<li>${esc(tb.rows[c.r].find(x => x.trim() && !readNumber(x)) ?? '')}: ${esc(c.was)} → <b>${esc(c.now)}</b></li>`).join('')}</ul>` : `<p>${esc(t('Nothing changed.'))}</p>`}
        ${last.said.length ? `<h2>${esc(t('Also said elsewhere in the document'))}</h2><ul>${last.said.map(x => `<li>${esc(t('Page {n}', { n: x.page }))}: ${esc(x.text)} → <b>${esc(x.now)}</b></li>`).join('')}</ul>` : ''}`;
      await (await import('../office/newfile')).newDocument(undefined, html, `${base} (${t('simulation')}).pdf`);
      toast(t('Simulation kept as its own document. {name} is as it was.', { name: d.name }), 'ok');
    }
    if (a === 'sheet') {
      const { newSheet, key: k } = await import('../office/sheet-io');
      const sh = newSheet(t('Simulation'));
      S.asFormulas(last.sim.rows, m).forEach((row, r) => row.forEach((v, c) => { if (v === '') return; sh.cells.set(k(r, c), v); const look = v.startsWith("'") ? undefined : S.lookOf(last.sim.rows, m, r, c); if (look) sh.styles.set(k(r, c), look); }));
      for (let c = 0; c < (last.sim.rows[0]?.length ?? 0); c++) if (m.start) sh.styles.set(k(0, c), { b: true });
      (await import('../office/sheet')).openSheet(undefined, { id: `SIM${Date.now().toString(36)}`, name: `${base} (${t('simulation')})`, book: [sh] });
      toast(tn(m.totals.length, 'Opened in Sheets with its total as a formula: change any number there.', 'Opened in Sheets with its {n} totals as formulas: change any number there.'));
    }
  };
}
