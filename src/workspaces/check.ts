/* Inspect ▸ Check: what a careful reader would catch before a document goes out. Totals that do not add up, the same
   date given two ways, references to pages, tables or sections that are not there; then the person's own rules (the
   Terminal's check conditions: page count, text it must contain, fonts in the file…). All read from the file here:
   nothing leaves the PC. */
import { state, controller, renderer, refresh } from '../app/state';
import { esc, toast } from '../app/dom';
import { t, tn, dateTime } from '../i18n/i18n';
import type { Consistency, Finding, CheckPage } from '../inspect/consistency';

const ICON = { ok: '<path d="m5 12 5 5 9-10"/>', look: '<path d="M12 4 2 20h20zM12 10v4M12 17v.5"/>', bad: '<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>' };
const CLS = { ok: 'ok', look: 'note', bad: 'warn' } as const;

/* the reading of each version of a file, kept while it is open: switching tabs does not read it again */
const read = new WeakMap<Uint8Array, Promise<{ result: Consistency; text: boolean }>>();
/* the view showing progress now (a later visit to the tab takes over a reading already under way) */
let shown: { body: HTMLElement; still: () => boolean } | null = null;
class Left extends Error {}

// ---------------------------------------------------------------- my rules
/** The person's own rules: kept on this PC (Settings ▸ What PDFBrick keeps clears them). */
export const RULES_KEY = 'pdfbrick.check.rules';
interface Rule { k: string; v?: string }
const MAX_RULES = 50;
const ruleKey = (r: Rule) => `${r.k}\u0000${r.v ?? ''}`;
/* each rule's answer for a version of the file, so adding one rule does not check the others again */
const answers = new WeakMap<Uint8Array, Map<string, Promise<{ ok: boolean; why: string }>>>();
let drawing = 0;
const KINDS = (): [string, string, boolean][] => [
  ['contains', t('Contains this text'), true], ['pages', t('Exactly this many pages'), true], ['min-pages', t('At least this many pages'), true],
  ['max-pages', t('At most this many pages'), true], ['max-size', t('No larger than (for example 5MB)'), true], ['fonts-embedded', t('Every font is in the file'), false],
  ['no-javascript', t('No JavaScript'), false], ['no-metadata', t('No hidden details (metadata)'), false], ['signed', t('Signed'), false], ['fields-filled', t('Every form field filled in'), false],
];
function rules(): Rule[] {
  const known = new Set(KINDS().map(k => k[0]));
  try { const r = JSON.parse(localStorage.getItem(RULES_KEY) ?? '[]'); return Array.isArray(r) ? r.filter((x): x is Rule => known.has(x?.k) && (x.v === undefined || typeof x.v === 'string')).slice(0, MAX_RULES) : []; } catch { return []; }
}
function keep(r: Rule[]) { try { localStorage.setItem(RULES_KEY, JSON.stringify(r)); } catch { /* storage full or off: the rules last until closing */ } }

/** A document read for checking: each page's paragraphs (headings marked) and tables (a table that runs over a page
 *  break is one), what the rules find in them, and whether it has text at all. `onPage` may throw to stop. */
export async function readForCheck(bytes: Uint8Array, onPage?: (i: number, n: number) => void): Promise<{ result: Consistency; text: boolean; pages: CheckPage[] }> {
  const { extract } = await import('../rebuild/extract');
  const { consistency, joinBroken } = await import('../inspect/consistency');
  const doc = await extract(renderer, bytes, { pictures: false, pageImages: false }, onPage);
  const pages: CheckPage[] = doc.pages.map(p => ({ paras: p.blocks.flatMap(b => (b.kind === 'para' ? [{ text: b.spans.map(s => s.text).join(''), heading: b.heading > 0 }] : [])), tables: [] }));
  /* a running header, footer or page number ("Page 3 of 9") is not between two parts of a table */
  const furniture = (b: (typeof doc.pages)[number]['blocks'][number], h: number) => b.kind === 'pic' || (b.kind === 'para' && (b.y + b.h < h * 0.08 || b.y > h * 0.92 || /^\s*(page\s+)?\d+(\s*(of|\/)\s*\d+)?\s*$/i.test(b.spans.map(x => x.text).join(''))));
  const joined = joinBroken(doc.pages.map(p => {
    const blocks = p.blocks.filter(b => !furniture(b, p.h));
    return { tables: blocks.flatMap((b, i) => (b.kind === 'table' ? [{ rows: b.rows, first: i === 0, last: i === blocks.length - 1 }] : [])) };
  }));
  joined.forEach((tb, i) => { pages[i].tables = tb; });
  const text = pages.some(p => p.paras.some(x => x.text.trim()) || p.tables.length);
  return { result: consistency(pages), text, pages };
}

// ---------------------------------------------------------------- the view
export async function mountCheck(body: HTMLElement, still: () => boolean) {
  if (!state.activeDoc) { body.innerHTML = `<div class="empty"><div class="drop"><h1>${esc(t('Before sending'))}</h1><p>${esc(t('Open a document to check its totals, dates and references before it goes out.'))}</p></div></div>`; return; }
  const d = controller.get(state.activeDoc), rev = controller.current(d.id);
  body.innerHTML = `<p class="hint" style="padding:24px" role="status">${esc(t('Reading the document…'))}</p>`;
  shown = { body, still };
  let job = read.get(rev.bytes);
  if (!job) {
    job = readForCheck(rev.bytes, (i, n) => {
      if (!shown?.still()) throw new Left();
      const st = shown.body.querySelector('[role="status"]'); if (st) st.textContent = t('Reading page {n} of {total}…', { n: i + 1, total: n });
    }).then(r => ({ result: r.result, text: r.text }));
    read.set(rev.bytes, job);
    job.catch(() => read.delete(rev.bytes));
  }
  let got: Awaited<typeof job>;
  try { got = await job; }
  catch (e) { if (e instanceof Left) return; if (still()) body.innerHTML = `<p class="hint" style="padding:24px">${esc(t('The file could not be examined: {reason}', { reason: (e as Error).message }))}</p>`; return; }
  if (!still()) return;
  const { result, text } = got;
  const bad = result.findings.filter(f => f.level === 'bad').length, look = result.findings.length - bad;
  const worst = bad ? 'bad' : look || !text ? 'look' : 'ok';
  const head = !text ? t('No text to check') : [bad ? tn(bad, '{n} problem to fix', '{n} problems to fix') : '', look ? tn(look, '{n} thing to look at', '{n} things to look at') : ''].filter(Boolean).join(' · ') || t('Nothing found');
  const sub = !text ? t('This looks like a scan. Make it searchable first, then check it.') : d.name;
  const p = result.passed;
  /* what was checked and found fine: a bar each; a kind with nothing to check says so (a table PDFBrick could not
     read as one is not a table whose totals are fine) */
  const found = (id: Finding['id'][]) => result.findings.filter(f => id.includes(f.id)).length;
  const fine: [string, number, number][] = [[t('Totals'), p.totals, found(['total'])], [t('Dates'), p.dates, found(['date'])], [t('References'), p.refs, found(['page', 'label'])]];
  body.innerHTML = `<div class="dreport ckview">
    <header class="verdict ${CLS[worst]}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[worst]}</svg><div><h1>${esc(head)}</h1><p>${esc(sub)}</p></div>${text ? '' : `<button class="secondary press" data-fix="ocr">${esc(t('Make searchable (OCR)'))}</button>`}</header>
    ${result.findings.length ? `<section class="dsec">${result.findings.map(f => `<div class="finding ${CLS[f.level]}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[f.level]}</svg><div><b>${esc(say(f))}</b> <span class="pill">${esc(f.id === 'date' && f.page2 !== f.page ? t('Pages {a} and {b}', { a: f.page, b: f.page2 }) : t('Page {n}', { n: f.page }))}</span></div><div class="ck-acts">${f.id === 'total' ? `<button class="secondary press" data-simtotal="${f.page}" data-label="${esc(f.label)}">${esc(t('Try the numbers'))}</button>` : ''}<button class="secondary press" data-keeptest="${f.id === 'total' ? 'totals' : f.id === 'date' ? 'dates' : 'refs'}" title="${esc(t('Checked every time before it is printed, shared or saved as'))}">${esc(t('Keep as a test'))}</button><button class="secondary press" data-go="${f.page}" aria-label="${esc(t('Show page {n}', { n: f.page }))}">${esc(t('Show'))}</button></div></div>`).join('')}</section>` : ''}
    ${text && !fine.some(([, ok, no]) => ok + no) ? `<section class="dsec"><p class="hint">${esc(t('No totals, dates or references to check in this file.'))}</p></section>` : ''}
    ${text && fine.some(([, ok, no]) => ok + no) ? `<section class="dsec"><h2>${esc(t('Checked and fine'))}</h2><div class="ck-fine">${fine.map(([label, ok, no]) => ok + no ? `<div><span>${esc(label)}</span><span class="ck-bar" aria-hidden="true"><i style="width:${(ok / (ok + no)) * 100}%"></i></span><span class="num">${ok}</span></div>` : `<div><span>${esc(label)}</span><span class="hint">${esc(t('None found to check'))}</span><span></span></div>`).join('')}</div>
      <p class="hint">${esc(t('Dates and references are read in English.'))}</p></section>` : ''}
    <section class="dsec ck-tests"><h2>${esc(t('Tests in this file'))}</h2><p class="hint">${esc(t('Run before Print, Share and Save as.'))}</p><div class="ck-tlist"><p class="hint" role="status">${esc(t('Running the tests…'))}</p></div>
      <form class="ck-tadd"><label class="sr-hide" for="ck-tkind">${esc(t('Test'))}</label><select id="ck-tkind"></select><input id="ck-tvalue" aria-label="${esc(t('Value'))}" maxlength="200"><button class="secondary press">${esc(t('Add test'))}</button><p class="hint ck-twrong" role="alert"></p></form></section>
    <section class="dsec ck-rules"><h2>${esc(t('My rules'))}</h2><p class="sr-hide ck-said" role="status"></p><div class="ck-list"></div>
      <form class="ck-add"><label class="sr-hide" for="ck-kind">${esc(t('Rule'))}</label><select id="ck-kind">${KINDS().map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select><input id="ck-value" aria-label="${esc(t('Value'))}" aria-describedby="ck-wrong" maxlength="200"><button class="secondary press">${esc(t('Add rule'))}</button><p class="hint ck-wrong" id="ck-wrong" role="alert"></p></form></section></div>`;
  void drawCitations(body, d.id, still);
  const kind = body.querySelector<HTMLSelectElement>('#ck-kind')!, value = body.querySelector<HTMLInputElement>('#ck-value')!;
  const valued = () => KINDS().find(k => k[0] === kind.value)?.[2] ?? false;
  const wrong = body.querySelector<HTMLElement>('.ck-wrong')!;
  const sync = () => {
    value.hidden = !valued(); wrong.textContent = '';
    /* a page count is a whole number; a size is a number with KB, MB or GB */
    const pages = /pages$/.test(kind.value);
    value.type = pages ? 'number' : 'text'; value.min = pages ? '1' : ''; value.step = pages ? '1' : '';
    value.placeholder = kind.value === 'max-size' ? '5MB' : '';
  };
  kind.onchange = sync; sync();
  body.querySelector<HTMLFormElement>('.ck-add')!.onsubmit = e => {
    e.preventDefault();
    const v = value.value.trim(); if (valued() && !v) { value.focus(); return; }
    const bad = /pages$/.test(kind.value) && !/^[1-9]\d{0,5}$/.test(v) ? t('Type a whole number of pages, such as 3.')
      : kind.value === 'max-size' && !/^\d+(?:[.,]\d+)?\s*(?:b|kb|mb|gb)?$/i.test(v) ? t('Type a size such as 500KB or 5MB.') : '';
    wrong.textContent = bad; if (bad) { value.focus(); return; }
    if (rules().some(x => x.k === kind.value && (x.v ?? '') === (valued() ? v : ''))) { toast(t('That rule is already there.')); return; }
    if (rules().length >= MAX_RULES) { toast(t('That is the most rules there can be ({n}). Remove one to add another.', { n: MAX_RULES })); return; }
    keep([...rules().filter(r => !(r.k === kind.value && r.k !== 'contains')), valued() ? { k: kind.value, v } : { k: kind.value }]);
    value.value = ''; void drawRules(body, rev.bytes, still);
  };
  const list = body.querySelector<HTMLElement>('.ck-list')!;
  body.querySelector<HTMLElement>('.ckview')!.onclick = async e => {
    const el = e.target as HTMLElement;
    const go = el.closest<HTMLElement>('[data-go]')?.dataset.go;
    if (go) { state.currentPage = Number(go) - 1; state.workspace = 'edit'; refresh('chrome', 'workspace', 'doc'); return; }
    const drop = el.closest<HTMLElement>('[data-drop]')?.dataset.drop;
    /* removed by what the rule is (a second click before the list is drawn again removes nothing more) */
    if (drop !== undefined) { keep(rules().filter(x => ruleKey(x) !== drop)); list.inert = true; kind.focus(); void drawRules(body, rev.bytes, still); return; }
    if (el.closest('[data-fix="ocr"]')) await (await import('../app/actions')).runTool('ocr');
    const sim = el.closest<HTMLElement>('[data-simtotal]');
    if (sim) { (await import('./simulate')).simulateTable([[sim.dataset.label ?? '']], d.name, d.id, Number(sim.dataset.simtotal)); (await import('./inspect')).showTab('simulator'); return; }
    const kt = el.closest<HTMLElement>('[data-keeptest]')?.dataset.keeptest;
    if (kt) {
      const D = await import('../inspect/doc-tests'), bytes = controller.current(d.id).bytes;
      const now = await D.readTests(bytes);
      if (now.tests.some(x => x.k === kt)) { toast(t('That test is already there.')); return; }
      if (now.tests.length >= D.MAX) { toast(t('A file can have {n} tests. Remove one first.', { n: D.MAX }), 'bad'); return; }
      if (await D.isSigned(bytes)) { toast(t('This file is signed: changing it would break the signature. Add tests before signing.'), 'bad'); return; }
      await controller.apply(d.id, D.writeTests({ ...now, tests: [...now.tests, { k: kt }] }, t('Added a test')));
      toast(t('Kept as a test: it runs every time before this file is printed, shared or saved as.'), 'ok'); refresh('workspace', 'status');
    }
  };
  void drawRules(body, rev.bytes, still);
  void drawTests(body, d.id, rev.bytes, still);
}

/** A Write document's citations (research/check-cites.ts): first in the report, with the fixes Check can make itself
 *  (write the reference list again, add one) and a way to the sentence for the rest. */
async function drawCitations(body: HTMLElement, id: string, still: () => boolean) {
  const { drawings } = await import('../draw/store'), { flowFrame } = await import('../office/flow');
  const f = flowFrame(drawings.allPages(id).get(0));
  if (!f || !still() || (!/data-cite=/.test(f.html) && !f.flow?.sources?.length)) return;
  const C = await import('../research/check-cites'), style = f.flow!.citeStyle ?? 'apa';
  const r = C.checkCitations(f.html, f.flow!.sources ?? [], style, `[${t('needs a source')}]`);
  const say = (i: (typeof r.issues)[number]) => ({
    broken: tn(i.n, '{n} citation names a work this document does not have', '{n} citations name works this document does not have'),
    needs: tn(i.n, '{n} sentence still needs a source', '{n} sentences still need a source'),
    nolist: t('Citations, but no reference list yet'),
    unlisted: tn(i.n, '{n} cited work is missing from the reference list', '{n} cited works are missing from the reference list'),
    uncited: tn(i.n, '{n} work in the list is never cited', '{n} works in the list are never cited'),
    noyear: tn(i.n, '{n} cited work has no year', '{n} cited works have no year'),
    stale: t('The reference list is not in the order or style the citations now need'),
  })[i.id];
  const fix = (i: (typeof r.issues)[number]) => (i.id === 'unlisted' || i.id === 'stale' || i.id === 'uncited' ? `<button class="secondary press" data-cite-fix="relist">${esc(t('Write the list again'))}</button>`
    : i.id === 'nolist' ? `<button class="secondary press" data-cite-fix="addlist">${esc(t('Add the reference list'))}</button>`
    : `<button class="secondary press" data-cite-fix="edit">${esc(t('Show'))}</button>`);
  const sec = document.createElement('section');
  sec.className = 'dsec ck-cites';
  sec.innerHTML = `<h2>${esc(t('Citations'))}</h2>${r.issues.length ? r.issues.map(i => `<div class="finding ${CLS[i.level]}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[i.level]}</svg><div><b>${esc(say(i))}</b></div><div class="ck-acts">${fix(i)}</div></div>`).join('')
    : `<div class="finding ok"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON.ok}</svg><div><b>${esc(tn(r.cited, '{n} citation, each with its work in the reference list', '{n} citations, each with its work in the reference list'))}</b></div></div>`}`;
  if (!still()) return;
  body.querySelector('.ckview .verdict')?.after(sec);
  sec.onclick = async e => {
    const how = (e.target as HTMLElement).closest<HTMLElement>('[data-cite-fix]')?.dataset.citeFix; if (!how) return;
    if (how === 'edit') { state.workspace = 'edit'; refresh('chrome', 'workspace', 'doc'); return; }
    const W = await import('../research/write-cite');
    drawings.change(id, 0, q => {
      const g = flowFrame(q); if (!g) return;
      const box = document.createElement('div'); box.innerHTML = g.html;
      if (how === 'addlist') box.insertAdjacentHTML('beforeend', W.bibliographyHtml(g.flow!.sources ?? [], style, W.citedOrder(box)));
      W.refreshCitations(box, g.flow!.sources ?? [], style);
      g.html = box.innerHTML;
    });
    toast(how === 'addlist' ? t('Reference list added at the end.') : t('Reference list written again.'), 'ok');
    refresh('workspace', 'doc');
  };
}

/** The file's own tests, each run on this version of it, and adding or removing one (an undoable change to the file). */
async function drawTests(body: HTMLElement, id: string, bytes: Uint8Array, still: () => boolean) {
  const R = await import('../app/doc-tests'), D = await import('../inspect/doc-tests');
  const box = body.querySelector<HTMLElement>('.ck-tlist'), form = body.querySelector<HTMLFormElement>('.ck-tadd'); if (!box || !form) return;
  const kinds = R.TEST_KINDS();
  const kind = form.querySelector<HTMLSelectElement>('#ck-tkind')!, value = form.querySelector<HTMLInputElement>('#ck-tvalue')!, wrong = form.querySelector<HTMLElement>('.ck-twrong')!;
  kind.innerHTML = kinds.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('');
  const sync = () => { const k = kinds.find(x => x[0] === kind.value)!; value.hidden = !k[2]; value.placeholder = k[3]; value.type = /pages$/.test(k[0]) ? 'number' : 'text'; wrong.textContent = ''; };
  kind.onchange = sync; sync();
  let got: Awaited<ReturnType<typeof R.runTests>>;
  try { got = await R.runTests(bytes); } catch (e) { if (still()) box.innerHTML = `<p class="hint">${esc((e as Error).message)}</p>`; return; }
  if (!still() || !box.isConnected) return;
  const { results, tests } = got;
  box.innerHTML = results.length ? `<p class="ck-tsum"><span class="ck-bar" aria-hidden="true"><i style="width:${(results.filter(r => r.ok).length / results.length) * 100}%"></i></span>${esc(tn(results.filter(r => r.ok).length, '{n} of {all} passes', '{n} of {all} pass', { all: results.length }))}</p>${results.map((r, i) => `<div class="finding ${r.ok ? 'ok' : 'warn'}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[r.ok ? 'ok' : 'bad']}</svg><div><b>${esc(R.testName(r.test))}</b>${r.test.v ? ` <span class="pill">${esc(r.test.v)}</span>` : ''}<span class="sr-hide"> ${esc(r.ok ? t('Passes') : t('Fails'))}</span>${r.ok || !r.why ? '' : `<p><bdi>${esc(r.why)}</bdi></p>`}</div><button class="secondary press" data-tdrop="${i}" aria-label="${esc(t('Remove test: {test}', { test: R.testName(r.test) }))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`).join('')}${tests.overrides.length ? `<p class="hint">${esc(tn(tests.overrides.length, 'Went out once with tests failing (last: {when}).', 'Went out {n} times with tests failing (last: {when}).', { when: dateTime(Date.parse(tests.overrides[tests.overrides.length - 1].at)) }))}</p>` : ''}`
    : `<p class="hint">${esc(t('No tests yet.'))}</p>`;
  const change = async (next: typeof tests, label: string) => {
    if (await D.isSigned(bytes)) { toast(t('This file is signed: changing it would break the signature. Add tests before signing.'), 'bad'); return; }
    await controller.apply(id, D.writeTests(next, label));
    refresh('workspace', 'status');
  };
  box.onclick = async e => { const i = (e.target as HTMLElement).closest<HTMLElement>('[data-tdrop]')?.dataset.tdrop; if (i === undefined) return; const x = results[Number(i)].test; await change({ ...tests, tests: tests.tests.filter(z => z !== x) }, t('Removed a test')); };
  form.onsubmit = async e => {
    e.preventDefault();
    const k = kind.value, needs = kinds.find(x => x[0] === k)![2], v = value.value.trim();
    const x = needs ? { k, v } : { k };
    if (!D.valid(x)) { wrong.textContent = k === 'value' ? t('Write a label, a comparison and a value, such as Total <= 10,000.') : /pages$/.test(k) ? t('Type a whole number of pages, such as 3.') : k === 'max-size' ? t('Type a size such as 500KB or 5MB.') : t('Type what the test needs.'); value.focus(); return; }
    if (tests.tests.some(z => z.k === x.k && (z.v ?? '') === (x.v ?? ''))) { toast(t('That test is already there.')); return; }
    if (tests.tests.length >= D.MAX) { toast(t('A file can have {n} tests. Remove one first.', { n: D.MAX }), 'bad'); return; }
    await change({ ...tests, tests: [...tests.tests, x] }, t('Added a test'));
  };
}

/** Each finding as one sentence, in the chosen language. */
function say(f: Finding): string {
  /* each value kept whole in a right-to-left sentence ("1 March 2026 و…") */
  const v = (x: string | number) => `\u2068${x}\u2069`;
  f = { ...f, ...('a' in f ? { a: v(f.a), b: v(f.b) } : {}), ...('said' in f ? { said: v(f.said), sum: v(f.sum), label: v(f.label) } : {}), ...('label' in f && f.id === 'label' ? { label: v(f.label) } : {}) } as Finding;
  switch (f.id) {
    case 'total': return f.level === 'bad' ? t('The {label} row says {said}, but the rows above add up to {sum}', { label: f.label, said: f.said, sum: f.sum }) : t('The {label} row says {said}; the rows above add up to {sum}. Rounding, or a mistake?', { label: f.label, said: f.said, sum: f.sum });
    case 'date': return ({
      signed: t('Signed on two different dates: {a} and {b}', { a: f.a, b: f.b }), dated: t('Dated two different ways: {a} and {b}', { a: f.a, b: f.b }),
      effective: t('Two different effective dates: {a} and {b}', { a: f.a, b: f.b }), issued: t('Issued on two different dates: {a} and {b}', { a: f.a, b: f.b }),
    } as Record<string, string>)[f.kind] ?? `${f.a} · ${f.b}`;
    case 'page': return tn(f.pages, 'Points to page {p}, but the document has {n} page', 'Points to page {p}, but the document has {n} pages', { p: f.n });
    case 'label': return t('Points to {label}, which the document does not have', { label: f.label });
  }
}

/** The rules, each checked against the file now: a tick or a cross, and the reason on hover. */
async function drawRules(body: HTMLElement, bytes: Uint8Array, still: () => boolean) {
  const list = body.querySelector<HTMLElement>('.ck-list'); if (!list) return;
  const all = rules();
  if (!all.length) { drawing++; list.inert = false; const said = body.querySelector('.ck-said'); if (said) said.textContent = ''; list.innerHTML = `<p class="hint">${esc(t('Kept for every document you check.'))}</p>`; return; }
  const me = ++drawing;
  const { checkPdf } = await import('../terminal/check');
  const names = new Map(KINDS().map(([k, l]) => [k, l]));
  const mine = answers.get(bytes) ?? answers.set(bytes, new Map()).get(bytes)!;
  const answer = (r: Rule) => {
    const key = ruleKey(r);
    let a = mine.get(key);
    if (!a) {
      a = checkPdf(bytes, new Map([[r.k, r.v === undefined ? [] : [r.v]]]), renderer)
        .then(res => ({ ok: res.length > 0 && res.every(x => x.ok), why: res.map(x => `${x.check}: ${x.detail}`).join('; ') }), e => ({ ok: false, why: (e as Error).message }));
      mine.set(key, a);
    }
    return a;
  };
  const got = await Promise.all(all.map(answer));
  /* a newer drawing (a rule added or removed meanwhile) wins */
  if (me !== drawing || !still() || !list.isConnected) return;
  list.inert = false;
  list.innerHTML = all.map((r, i) => {
    const { ok, why } = got[i], lv = ok ? 'ok' : 'bad', name = names.get(r.k) ?? r.k;
    return `<div class="finding ${CLS[lv]}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[lv]}</svg><div><b>${esc(name)}</b>${r.v ? ` <span class="pill">${esc(r.v)}</span>` : ''}<span class="sr-hide"> ${esc(ok ? t('Passes') : t('Fails'))}</span>${ok ? '' : `<p><bdi dir="ltr">${esc(why)}</bdi></p>`}</div><button class="secondary press" data-drop="${esc(ruleKey(r))}" aria-label="${esc(t('Remove rule: {rule}', { rule: r.v ? `${name} ${r.v}` : name }))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
  }).join('');
  const fails = got.filter(x => !x.ok).length;
  const said = body.querySelector('.ck-said'); if (said) said.textContent = fails ? tn(fails, '{n} rule fails', '{n} rules fail') : t('Every rule passes');
}
