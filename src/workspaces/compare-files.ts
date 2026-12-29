// Compare files: two to six files of any kind PDFBrick opens, compared line by line with a base, side by side.
import { controller, renderer } from '../app/state';
import { esc, toast, readFiles, openPicker } from '../app/dom';
import { textUnits } from '../search/extract';
import { lineRows, tally, type Row, type Options } from '../inspect/linediff';
import { insist } from '../core/controller';
import { refusedOf } from '../core/pdf-rights';
import { t, tn, currentLang } from '../i18n/i18n';

interface Src { name: string; bytes: Uint8Array; lines: string[]; cut: string[]; drawing: boolean }
const MAX_FILES = 6, CONTEXT = 3;
let files: Src[] = [];
let stepper: { body: HTMLElement; step: (d: number) => void } | null = null;
document.addEventListener('keydown', e => {
  if (e.key !== 'F7' || !stepper || !stepper.body.isConnected) return;
  e.preventDefault(); stepper.step(e.shiftKey ? -1 : 1);
});
let base = 0, pick = 1, at = -1;
const opts: Options = { ignoreSpace: false, ignoreCase: false };
const expanded = new Set<number>();
// what the list shows: every change with a few lines around it, or the changed lines only; and a word to look for
let onlyChanges = false, find = '';
// drawings: compare where boxes sit and how big they are too
let positions = false;

/** fileLines, with what was cut short and whether the file has a drawing (so the positions option makes sense). */
export async function fileCanon(name: string, bytes: Uint8Array, withPositions = positions): Promise<{ lines: string[]; cut: string[]; drawing: boolean }> {
  const { MAX } = await import('../inspect/canonical');
  const capped = (lines: string[], drawing = false) => ({ lines: lines.slice(0, MAX), cut: lines.length > MAX ? [t('{name}: only the first {max} of {total} lines are compared', { name, max: MAX.toLocaleString(currentLang()), total: lines.length.toLocaleString(currentLang()) })] : [], drawing });
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (ext === 'pdf' || (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) {
    const text = await renderer.withDoc(bytes, async (e, doc) => {
      const out: string[] = [];
      for (let i = 0; i < doc.pages.length; i++) out.push(...(await e.extractText(doc, [i]).toPromise()).split(/\r?\n/));
      return out;
    });
    // a PDFBrick drawing on the pages: compared by what it says (boxes, links, text), not by where things sit
    const { readDrawings } = await import('../draw/pdf');
    const { drawingLines } = await import('../inspect/canonical');
    const drawn = [...(await readDrawings(bytes).catch(() => new Map()))].flatMap(([i, p]) => drawingLines(p, `page ${i + 1} drawing: `, withPositions));
    return capped([...text, ...drawn], drawn.length > 0);
  }
  if (['docx', 'pptx'].includes(ext)) return capped(textUnits(name, bytes).map(u => u.text));
  const { canonical } = await import('../inspect/canonical');
  const c = await canonical(name, bytes, withPositions).catch(e => { throw new Error(t('{name} could not be read: {reason}', { name, reason: (e as Error).message })); });
  if (c) return { ...c, drawing: ext === 'vsdx' };
  if (bytes.subarray(0, 8000).includes(0)) throw new Error(t('{name} is not a kind of file Compare can read (it has no text and no format PDFBrick reads).', { name }));
  return capped(new TextDecoder().decode(bytes).replace(/\n$/, '').split(/\r?\n/));
}

/** Comparing writes a file's words out, on screen and in the report. `id`: an open file, whose bytes no longer say what its author allows. */
async function mayCompare(f: { name: string; bytes: Uint8Array; id?: string }) {
  if (f.id) { insist(f.id, 'copy'); return; }
  const no = f.bytes[0] === 0x25 && f.bytes[1] === 0x50 ? await refusedOf(f.bytes, 'copy') : ''; if (no) throw new Error(`${f.name}: ${no}`);
}

/** Starts Compare files with these files (the first is the base), as when they were picked by hand. */
export async function compareThese(list: { name: string; bytes: Uint8Array }[]) {
  for (const f of list.slice(0, MAX_FILES)) await mayCompare(f);
  files = await Promise.all(list.slice(0, MAX_FILES).map(async f => ({ ...f, ...(await fileCanon(f.name, f.bytes)) })));
  base = 0; pick = 1; at = -1; expanded.clear();
}

export function mountFiles(body: HTMLElement) {
  if (!files.length) { empty(body); return; }
  view(body);
}

function empty(body: HTMLElement) {
  const open = controller.list();
  body.innerHTML = `<div class="empty"><div class="drop fdrop"><h1>${esc(t('Compare files'))}</h1>
    <p>${esc(t('Pick two to six files. The first is the base and the others are compared with it line by line. Any file PDFBrick opens works: configs and logs, PDF and Word, every cell of a workbook, the boxes and links of a drawing or Visio file, a statement\'s entries, a graph, a family tree, a picture\'s details.'))}</p>
    <div class="row"><button class="primary press" data-add>${esc(t('Choose files'))}</button>${open.length >= 2 ? `<button class="secondary press" data-open>${esc(t('Use the {n} open files', { n: open.length }))}</button>` : ''}</div>
    <p class="hint">${esc(t('Or drop files here.'))}</p></div></div>`;
  wire(body);
}

function wire(body: HTMLElement) {
  body.querySelector('[data-add]')?.addEventListener('click', () => choose(body));
  body.querySelector('[data-open]')?.addEventListener('click', () => void add(body, controller.list().slice(0, MAX_FILES).map(d => ({ name: d.name, bytes: controller.current(d.id).bytes, id: d.id }))));
  body.ondragover = e => { e.preventDefault(); };
  body.ondrop = e => { e.preventDefault(); e.stopPropagation(); void readFiles([...(e.dataTransfer?.files ?? [])]).then(f => add(body, f)); };
}

function choose(body: HTMLElement) {
  const input = document.createElement('input');
  input.type = 'file'; input.multiple = true;
  input.onchange = async () => add(body, await readFiles([...(input.files ?? [])]));
  openPicker(input);
}

async function add(body: HTMLElement, picked: { name: string; bytes: Uint8Array; id?: string }[]) {
  if (!picked.length) return;
  const room = MAX_FILES - files.length;
  if (picked.length > room) toast(tn(room, 'Up to {max} files at once. The first {n} was added.', 'Up to {max} files at once. The first {n} were added.', { max: MAX_FILES }));
  for (const f of picked.slice(0, room)) {
    try { await mayCompare(f); files.push({ name: f.name, bytes: f.bytes, ...(await fileCanon(f.name, f.bytes)) }); }
    catch (e) { toast((e as Error).message, 'bad'); }
  }
  if (files.length < 2) { toast(t('Add one more file to compare with.')); empty(body); return; }
  if (pick === base || pick >= files.length) pick = base === 0 ? 1 : 0;
  at = -1; expanded.clear();
  view(body);
}

// each file's comparison with the base is worked out once and reused until the base, the lines or the options change,
// so typing in Find or stepping through changes does not compare every file again
const memo = new WeakMap<object, { a: unknown; b: unknown; k: string; rows: Row[] }>();
function rowsFor(baseLines: typeof files[number]['lines'], f: typeof files[number]) {
  const k = JSON.stringify(opts), m = memo.get(f);
  if (m && m.a === baseLines && m.b === f.lines && m.k === k) return m.rows;
  const rows = lineRows(baseLines, f.lines, opts);
  memo.set(f, { a: baseLines, b: f.lines, k, rows });
  return rows;
}

function view(body: HTMLElement) {
  const others = files.map((f, i) => ({ f, i })).filter(x => x.i !== base);
  const results = new Map(others.map(({ f, i }) => [i, rowsFor(files[base].lines, f)]));
  const rows = results.get(pick)!;
  /* F7 and the arrows step through the changes on screen: Find and Only changes can leave some out */
  const shown = lineTable(rows, find, onlyChanges), changes = shown.steps;
  body.innerHTML = `<div class="cmpbar">
      <label>${esc(t('Base'))} <select data-base>${files.map((f, i) => `<option value="${i}" ${i === base ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select></label>
      <label class="chk"><input type="checkbox" data-o="ignoreSpace" ${opts.ignoreSpace ? 'checked' : ''}> ${esc(t('Ignore spacing'))}</label>
      <label class="chk"><input type="checkbox" data-o="ignoreCase" ${opts.ignoreCase ? 'checked' : ''}> ${esc(t('Ignore case'))}</label>
      <label class="chk"><input type="checkbox" data-only ${onlyChanges ? 'checked' : ''}> ${esc(t('Only changes'))}</label>
      ${files.some(f => f.drawing) ? `<label class="chk" title="${esc(t('Also compare where boxes sit and how big they are'))}"><input type="checkbox" data-pos-opt ${positions ? 'checked' : ''}> ${esc(t('Box positions'))}</label>` : ''}
      <label class="cmpfind">${'<svg class="ico sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/></svg>'}<input data-find type="search" placeholder="${esc(t('Find in lines'))}" value="${esc(find)}" aria-label="${esc(t('Show only lines containing'))}"></label>
      <span class="grow"></span>
      <button class="secondary press" data-report title="${esc(t('Save the comparison as a page to keep, send or print'))}">${esc(t('Save report'))}</button>
      ${[base, pick].every(i => /\.docx$/i.test(files[i].name)) ? `<button class="secondary press" data-redline>${esc(t('Word file with the changes'))}</button>` : ''}
      ${files.length < MAX_FILES ? `<button class="secondary press" data-add>${esc(t('Add files'))}</button>` : ''}<button class="secondary press" data-clear>${esc(t('Start over'))}</button>
    </div>
    ${incomplete().length ? `<div class="cmpcut" role="note"><b>${esc(t('This comparison is incomplete.'))}</b> ${incomplete().map(esc).join('. ')}.</div>` : ''}
    <div class="cmpgrid"><nav class="cmplist" aria-label="${esc(t('Files'))}">${others.map(({ f, i }) => {
      const tl = tally(results.get(i)!), diff = tl.added + tl.removed + tl.changed;
      return `<button data-f="${i}" class="${diff ? 'chg' : ''}" aria-current="${i === pick}" title="${esc(f.name)}"><span class="fname">${esc(f.name)}</span>
        <small>${diff ? [tl.changed && tn(tl.changed, '{n} changed', '{n} changed'), tl.added && tn(tl.added, '{n} added', '{n} added'), tl.removed && tn(tl.removed, '{n} removed', '{n} removed')].filter(Boolean).join(', ') : esc(t('Same as the base'))}</small></button>`;
    }).join('')}</nav>
    <div class="lview">
      <div class="lhead"><span class="lname">${esc(files[base].name)}</span><span class="lright"><span class="lname">${esc(files[pick].name)}</span><span class="lnav">${changes.length ? `<span class="hint" data-pos>${at >= 0 ? t('Change {n} of {total}', { n: at + 1, total: changes.length }) : tn(changes.length, '{n} change', '{n} changes')}</span>
          <button class="iconbtn press" data-step="-1" aria-label="${esc(t('Previous change'))}" title="${esc(t('Previous change ({key})', { key: 'Shift+F7' }))}"><svg class="ico" viewBox="0 0 24 24"><path d="m18 15-6-6-6 6"/></svg></button>
          <button class="iconbtn press" data-step="1" aria-label="${esc(t('Next change'))}" title="${esc(t('Next change ({key})', { key: 'F7' }))}"><svg class="ico" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></button>` : `<span class="hint">${esc(t('No differences'))}</span>`}</span></span></div>
      <div class="ltable" tabindex="0" aria-label="${esc(t('Lines side by side'))}">${shown.html}</div>
    </div></div>`;
  wire(body);
  body.querySelector('[data-clear]')!.addEventListener('click', () => { files = []; base = 0; pick = 1; find = ''; empty(body); });
  body.querySelector<HTMLInputElement>('[data-only]')!.onchange = e => { onlyChanges = (e.target as HTMLInputElement).checked; at = -1; view(body); };
  const po = body.querySelector<HTMLInputElement>('[data-pos-opt]');
  if (po) po.onchange = async () => {
    positions = po.checked;
    // the lines are read again with (or without) where each box sits
    files = await Promise.all(files.map(async f => ({ ...f, ...(await fileCanon(f.name, f.bytes, positions)) })));
    at = -1; expanded.clear(); view(body);
  };
  const fi = body.querySelector<HTMLInputElement>('[data-find]')!;
  let timer = 0;
  fi.oninput = () => { clearTimeout(timer); timer = window.setTimeout(() => { find = fi.value; at = -1; view(body); const f2 = body.querySelector<HTMLInputElement>('[data-find]'); f2?.focus(); f2?.setSelectionRange(find.length, find.length); }, 200); };
  body.querySelector('[data-report]')!.addEventListener('click', async () => {
    const { compareReport } = await import('../inspect/cmp-report');
    const { download } = await import('../app/dom');
    download(`Comparison - ${files[base].name.replace(/\.[^.]+$/, '')}.html`, new TextEncoder().encode(compareReport(files, base, opts, new Date(), incomplete())), 'text/html');
  });
  body.querySelector<HTMLButtonElement>('[data-redline]')?.addEventListener('click', async e => {
    const b = e.currentTarget as HTMLButtonElement, [a, z] = [files[base], files[pick]]; b.disabled = true;
    try {
      const r = await (await import('../office/redline')).redline(a, z), { download } = await import('../app/dom');
      if (r.bytes && !await download(`${a.name.replace(/\.[^.]+$/, '')} - ${t('changes')}.docx`, r.bytes, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')) return;
      /* (never "the same" when something beside the words is not) */
      const place: Record<string, string> = { text: t('text'), notes: t('notes'), 'headers and footers': t('headers and footers'), pictures: t('pictures'), links: t('links'), formatting: t('formatting'), comments: t('comments'), 'page setup': t('page setup'), 'check boxes': t('check boxes'), fields: t('fields'), 'hidden text': t('hidden text'), 'phonetic guides': t('phonetic guides'), 'empty paragraphs': t('empty paragraphs'), 'tracked changes': t('tracked changes') };
      const where = Object.entries(r.where ?? {}).map(([k, n]) => `${place[k]} (${n})`).join(', ');
      toast(r.left ? `${tn(r.left, '{n} difference could not be marked (a picture, say).', '{n} differences could not be marked (pictures, say).')} ${t('Not marked: {what}.', { what: where })}` : r.bytes ? t('Each difference is a tracked change: accept or reject it.') : t('Their text says the same.'), r.left ? 'bad' : 'ok');
    } catch (x) { toast(t('That could not be made: {reason}', { reason: String((x as Error)?.message ?? x) }), 'bad'); }
    b.disabled = false;
  });
  body.querySelector<HTMLSelectElement>('[data-base]')!.onchange = e => { base = Number((e.target as HTMLSelectElement).value); if (pick === base) pick = base === 0 ? 1 : 0; at = -1; expanded.clear(); view(body); };
  body.querySelectorAll<HTMLInputElement>('[data-o]').forEach(c => (c.onchange = () => { opts[c.dataset.o as keyof Options] = c.checked; at = -1; expanded.clear(); view(body); }));
  body.querySelector('.cmplist')!.addEventListener('click', e => { const f = (e.target as HTMLElement).closest<HTMLElement>('[data-f]')?.dataset.f; if (f != null) { pick = Number(f); at = -1; expanded.clear(); view(body); } });
  body.querySelector('.ltable')!.addEventListener('click', e => { const g = (e.target as HTMLElement).closest<HTMLElement>('[data-gap]')?.dataset.gap; if (g != null) { expanded.add(Number(g)); view(body); } });
  const step = (d: number) => {
    if (!changes.length) return;
    at = at < 0 ? (d > 0 ? 0 : changes.length - 1) : (at + d + changes.length) % changes.length;
    body.querySelector('[data-pos]')!.textContent = t('Change {n} of {total}', { n: at + 1, total: changes.length });
    const row = body.querySelector<HTMLElement>(`[data-r="${changes[at]}"]`);
    body.querySelectorAll('.lrow.cur').forEach(r => r.classList.remove('cur'));
    row?.classList.add('cur'); row?.scrollIntoView({ block: 'center' });
  };
  body.querySelectorAll<HTMLElement>('[data-step]').forEach(b => (b.onclick = () => step(Number(b.dataset.step))));
  // F7 steps through the changes wherever the focus is, while the comparison is on screen
  stepper = { body, step };
}

/** Everything left out of the comparison, in words: lines or values cut short. */
function incomplete(): string[] {
  return files.flatMap(f => f.cut);
}

/** Index of the first row of each run of changed rows. */
function changeStarts(rows: Row[]) {
  const out: number[] = [];
  rows.forEach((r, i) => { if (r.k !== 'same' && (i === 0 || rows[i - 1].k === 'same')) out.push(i); });
  return out;
}

/** The most lines Find or Only changes shows at once. */
export const SHOWN_MAX = 5000;

/** The lines on screen, and the first row of each run of changes among them (where F7 goes). */
export function lineTable(all: Row[], find: string, onlyChanges: boolean): { html: string; steps: number[] } {
  // Find: only the lines that contain the word (either side); Only changes: no lines of context, no folded runs
  const q = find.trim().toLowerCase();
  const hit = (r: Row) => !q || [r.k !== 'add' ? r.a.text : '', r.k !== 'del' ? r.b.text : ''].some(s => s.toLowerCase().includes(q));
  if (q || onlyChanges) {
    const keep = all.map((r, i) => ({ r, i })).filter(({ r }) => (!onlyChanges || r.k !== 'same') && hit(r));
    if (!keep.length) return { html: `<p class="hint lnone">${q ? esc(onlyChanges ? t('No changed lines contain “{word}”.', { word: find }) : t('No lines contain “{word}”.', { word: find })) : esc(t('No differences.'))}</p>`, steps: [] };
    const on = keep.slice(0, SHOWN_MAX);
    /* a change starts a new step unless the row just before it is a change on screen too */
    const steps = on.filter(({ r, i }, k) => r.k !== 'same' && !(k > 0 && on[k - 1].i === i - 1 && on[k - 1].r.k !== 'same')).map(x => x.i);
    const cut = keep.length > on.length ? `<p class="hint lcut" role="note">${esc(t('Only the first {n} of {total} lines are shown. Find in lines narrows them down.', { n: SHOWN_MAX.toLocaleString(currentLang()), total: keep.length.toLocaleString(currentLang()) }))}</p>` : '';
    return { html: cut + on.map(({ r, i }) => line(r, i)).join(''), steps };
  }
  const rows = all;
  // long runs of equal lines are folded, keeping a few lines of context around each change
  const near = new Uint8Array(rows.length);
  rows.forEach((r, i) => { if (r.k !== 'same') for (let k = Math.max(0, i - CONTEXT); k <= Math.min(rows.length - 1, i + CONTEXT); k++) near[k] = 1; });
  const out: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].k === 'same' && !near[i]) {
      let j = i; while (j < rows.length && rows[j].k === 'same' && !near[j]) j++;
      if (j - i > 1 && !expanded.has(i)) { out.push(`<button class="lgap" data-gap="${i}">${esc(tn(j - i, '{n} matching line', '{n} matching lines'))}</button>`); i = j - 1; continue; }
      if (expanded.has(i)) { for (let k = i; k < j; k++) out.push(line(rows[k], k)); i = j - 1; continue; }
    }
    out.push(line(rows[i], i));
  }
  return { html: out.join(''), steps: changeStarts(rows) };
}

function line(r: Row, i: number): string {
  const cell = (side: { n: number; text: string } | undefined, html?: string) => side ? `<span class="ln">${side.n}</span><span class="lt">${html ?? esc(side.text)}</span>` : '<span class="ln"></span><span class="lt none"></span>';
  if (r.k === 'chg') {
    const a = r.words.filter(w => w.k !== 'add').map(w => w.k === 'del' ? `<del>${esc(w.s)}</del>` : esc(w.s)).join('');
    const b = r.words.filter(w => w.k !== 'del').map(w => w.k === 'add' ? `<ins>${esc(w.s)}</ins>` : esc(w.s)).join('');
    return `<div class="lrow chg" data-r="${i}">${cell(r.a, a)}${cell(r.b, b)}</div>`;
  }
  return `<div class="lrow ${r.k}" data-r="${i}">${cell(r.k === 'add' ? undefined : r.a)}${cell(r.k === 'del' ? undefined : r.b)}</div>`;
}
