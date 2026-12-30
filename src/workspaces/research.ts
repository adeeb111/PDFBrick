/* Research: the sources of a piece of work (papers, books, standards, web pages), the findings drawn from them (one
   sentence each, with the sources that back it), and the evidence (the exact passage on the page). Three columns on
   a computer; on a phone, one at a time with a tab bar. "Write with sources" turns the findings into a first draft
   in Write, each sentence cited and the reference list made, in the chosen style.
   Everything stays on this computer (research/library.ts); passages collected while reading join their source. */
import { esc, toast } from '../app/dom';
import { state, controller, refresh } from '../app/state';
import { t, tn } from '../i18n/i18n';
import { hintBtn } from '../ui/hint';
import { drawings } from '../draw/store';
import { flowFrame } from '../office/flow';
import { STYLES, styleCtx, cite, type StyleId } from '../research/styles';
import { sources, findings, saveSource, changeSource, saveFinding, removeFinding, removeSource, fileOf, stateOf, shortName, namesLine, citeCounts, matchSources, findingId, type Source, type Finding, type Ev } from '../research/library';
import type { RefKind } from '../research/ref';

type Filter = 'all' | 'toread' | 'cited' | 'notes';
type Pane = 'sources' | 'findings' | 'evidence';
type View = 'findings' | 'compare' | 'map' | 'timeline' | 'compile';
interface Clip { id: string; text: string; source: { name: string; page: number; fid?: string } }
interface Book { fid: string; pages: number; furthest: number }

let root: HTMLElement | null = null;
let topic = '', filter: Filter = 'all', q = '', pane: Pane = 'findings', reviewing = false, view: View = 'findings', year = 0;
let sel: { tag: string; finding?: string; ev?: number } | null = null;
let data: { sources: Source[]; findings: Finding[]; clips: Clip[]; books: Book[]; cited: Map<string, number>; stale: Set<string> } = { sources: [], findings: [], clips: [], books: [], cited: new Map(), stale: new Set() };
/* Compile: what was last worked out, the dataset shown, and what a rebuild is doing */
let compiled: import('../research/compile').Compiled | null = null, compSet = '', compBusy = '', compiling = false;
const STYLE_KEY = 'pdfbrick.research.style', TOPIC_KEY = 'pdfbrick.research.topic';
const style = (): StyleId => { try { const v = localStorage.getItem(STYLE_KEY); return STYLES.some(s => s.id === v) ? v as StyleId : 'apa'; } catch { return 'apa'; } };
const remember = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window: not remembered */ } };

const I = (d: string, cls = 'ico sm') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const KIND_ICON: Record<RefKind, string> = {
  article: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  conference: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 14h6"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/><path d="M4 20a2 2 0 0 0 2 2h13v-4"/>',
  chapter: '<path d="M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2z"/><path d="M9 8h6"/>',
  report: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/>',
  standard: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/>',
  thesis: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>',
  web: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  dataset: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  other: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/>',
};
const TABLE = '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>';
const OK = '<path d="m5 12 5 5 9-10"/>', WARN = '<path d="M12 3 2 21h20z"/><path d="M12 10v4M12 17h.01"/>', PLUS = '<path d="M12 5v14M5 12h14"/>';
const kindName = (k?: RefKind) => ({ article: t('Paper'), conference: t('Conference paper'), book: t('Book'), chapter: t('Chapter'), report: t('Report'), standard: t('Standard'), thesis: t('Thesis'), web: t('Web page'), dataset: t('Data'), other: t('Document') })[k ?? 'other'];

/** A source to bring into view once the list is drawn. */
let show = '';
/** Opens Research (from the start screen, a link, or a .bib file just added). */
export function openResearch(focus?: string) {
  if (focus) { sel = { tag: focus }; show = focus; }
  state.workspace = 'research'; state.atStart = false; refresh('chrome', 'workspace');
}

export function mountResearch(el: HTMLElement) {
  root = el;
  try { topic = localStorage.getItem(TOPIC_KEY) ?? ''; } catch { topic = ''; }
  el.innerHTML = `<div class="rs" data-pane="${pane}">
    <header class="rshead"></header>
    <div class="rsgrid">
      <section class="rscol rssrc" aria-label="${esc(t('Sources'))}"></section>
      <section class="rsmain" aria-label="${esc(t('Findings'))}"></section>
      <section class="rscol rsev" aria-label="${esc(t('Evidence'))}"></section>
    </div>
    <nav class="rstabs" aria-label="${esc(t('Research'))}">
      <button class="press" data-pane="sources">${I(KIND_ICON.book, 'ico')}<span>${esc(t('Sources'))}</span></button>
      <button class="press" data-pane="findings">${I(OK, 'ico')}<span>${esc(t('Findings'))}</span></button>
      <button class="press" data-pane="evidence">${I('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M9 13h6M9 17h4"/>', 'ico')}<span>${esc(t('Evidence'))}</span></button>
      <button class="press" data-act="add">${I(PLUS, 'ico')}<span>${esc(t('Add'))}</span></button>
    </nav></div>`;
  el.addEventListener('click', onClick);
  el.addEventListener('input', onInput);
  el.addEventListener('change', onChange);
  el.addEventListener('keydown', onKey);
  void load();
}

/** Reads everything again and draws. */
async function load() {
  const { all } = await import('../reader/store');
  const [ss, fs, clips, books] = await Promise.all([sources(), findings(), all<Clip>('clips'), all<Book>('books')]);
  const htmls = controller.list().map(d => flowFrame(drawings.allPages(d.id).get(0))?.html ?? '').filter(Boolean);
  data = { sources: ss, findings: fs, clips, books, cited: citeCounts(htmls), stale: await staleData(fs) };
  if (sel && !ss.some(s => s.tag === sel!.tag)) sel = null;
  draw();
  if (show) { root?.querySelector(`[data-src="${CSS.escape(show)}"]`)?.scrollIntoView({ block: 'center' }); show = ''; }
}

/** The findings' data links whose cells changed since the finding was last read against them ("finding:link"). */
async function staleData(fs: Finding[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (!fs.some(f => f.data?.length)) return out;
  const [P, L] = await Promise.all([import('../project/project'), import('../project/live-text')]);
  for (const f of fs) for (const [k, d] of (f.data ?? []).entries()) { const ref = L.readLiveAttr(d.attr), fp = ref ? await P.liveFingerprint(ref) : null; if (fp && fp !== d.fp) out.add(`${f.id}:${k}`); }
  return out;
}
const inTopic = <T extends { topics: string[] }>(x: T) => !topic || x.topics.includes(topic);
const topics = () => [...new Set([...data.sources, ...data.findings].flatMap(x => x.topics).concat(topic || []))].sort((a, b) => a.localeCompare(b));
const clipsOf = (s: Source) => data.clips.filter(c => (s.fid && c.source.fid === s.fid) || (!!s.file && c.source.name === s.file));
const progress = (s: Source) => { const b = s.fid ? data.books.find(x => x.fid === s.fid) : undefined; return b && b.pages ? Math.min(1, (b.furthest + 1) / b.pages) : s.read === 'read' ? 1 : 0; };
const byTag = (tag: string) => data.sources.find(s => s.tag === tag);

function draw() {
  if (!root?.isConnected) return;
  const r = root.querySelector<HTMLElement>('.rs')!;
  r.dataset.pane = pane;
  root.querySelectorAll<HTMLElement>('.rstabs [data-pane]').forEach(b => b.setAttribute('aria-current', String(b.dataset.pane === pane)));
  drawHead(); drawSources(); drawMain(); drawEvidence();
}

function drawHead() {
  const ss = data.sources.filter(inTopic), fs = data.findings.filter(inTopic);
  const h = root!.querySelector<HTMLElement>('.rshead')!;
  h.innerHTML = `<label class="rstopic"><span class="sr-hide">${esc(t('Topic'))}</span><select data-topic aria-label="${esc(t('Topic'))}"><option value="">${esc(t('All research'))}</option>${topics().map(x => `<option${x === topic ? ' selected' : ''}>${esc(x)}</option>`).join('')}<option value="\u0000new">${esc(t('New topic…'))}</option></select></label>
    <span class="rscount">${esc(tn(ss.length, '{n} source', '{n} sources'))} · ${esc(tn(fs.length, '{n} finding', '{n} findings'))}</span>
    <span class="spacer"></span>
    <label class="rsstyle"><span class="sr-hide">${esc(t('Citation style'))}</span><select data-style aria-label="${esc(t('Citation style'))}">${STYLES.map(s => `<option value="${s.id}"${s.id === style() ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
    <button class="secondary press rsadd" data-act="find">${I('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>')}${esc(t('Find papers'))}</button>
    <button class="secondary press rsadd" data-act="add">${I(PLUS)}${esc(t('Add'))}</button>
    <button class="${view === 'compile' ? 'secondary' : 'primary'} press" data-act="write">${I('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>')}${esc(t('Write with sources'))}</button>`;
}

function drawSources() {
  const host = root!.querySelector<HTMLElement>('.rssrc')!;
  let list = matchSources(data.sources.filter(inTopic), q);
  if (filter === 'toread') list = list.filter(s => progress(s) < 1 && s.read !== 'read');
  if (filter === 'cited') list = list.filter(s => (data.cited.get(s.tag) ?? 0) > 0 || data.findings.some(f => f.ev.some(e => e.ref === s.tag)));
  if (filter === 'notes') list = list.filter(s => clipsOf(s).length > 0);
  if (year) list = list.filter(s => Number(s.year) === year);
  list.sort((a, b) => b.added - a.added);
  const chip = (id: Filter, label: string) => `<button class="press" data-filter="${id}" aria-pressed="${filter === id}">${esc(label)}</button>`;
  const keep = host.querySelector<HTMLInputElement>('[data-q]') === document.activeElement;
  host.innerHTML = `<h2>${esc(t('Sources'))}${hintBtn(t('Papers, books, standards and web pages this work rests on. Add PDFs, a .bib or .ris file, or paste DOIs.'), t('Sources'))}</h2>
    <label class="rssearch">${I('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>')}<input type="search" data-q value="${esc(q)}" placeholder="${esc(t('Find a source'))}" aria-label="${esc(t('Find a source'))}"></label>
    <div class="rschips" role="group" aria-label="${esc(t('Show'))}">${chip('all', t('All'))}${chip('toread', t('To read'))}${chip('cited', t('Used'))}${chip('notes', t('Passages'))}${year ? `<button class="press" data-year="0" aria-pressed="true">${year} ×</button>` : ''}</div>
    <div class="rslist" role="list">${list.map(s => {
      const n = (data.cited.get(s.tag) ?? 0), p = progress(s), meta = [namesLine(s.author), s.year, kindName(s.kind), s.number].filter(Boolean).join(' · ');
      return `<button class="rssrow press${sel?.tag === s.tag && !sel.finding ? ' on' : ''}" role="listitem" data-src="${esc(s.tag)}">
        <span class="rsic">${I(KIND_ICON[s.kind ?? 'other'])}</span><b>${esc(s.title)}</b>${n ? `<span class="rsn" title="${esc(tn(n, 'Cited {n} time in open documents', 'Cited {n} times in open documents'))}">${n}×</span>` : '<span></span>'}
        <small>${esc(meta)}</small>${s.check?.length ? `<span class="rschk" title="${esc(t('Some details were read from the page: check them'))}">${I(WARN)}</span>` : ''}
        <span class="rsbar" role="img" aria-label="${esc(t('{n}% read', { n: Math.round(p * 100) }))}"><i style="width:${Math.round(p * 100)}%"></i></span></button>`;
    }).join('') || `<p class="hint rsempty">${esc(q || filter !== 'all' ? t('No source matches.') : t('No sources yet. Add PDFs, a .bib or .ris file, or paste DOIs.'))}</p>`}</div>`;
  if (keep) { const i = host.querySelector<HTMLInputElement>('[data-q]')!; i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}

const VIEWS = (): [View, string][] => [['findings', t('Findings')], ['compare', t('Compare')], ['map', t('Map')], ['timeline', t('Timeline')], ['compile', t('Compile')]];
const viewTabs = () => `<div class="rsseg" role="tablist" aria-label="${esc(t('View'))}">${VIEWS().map(([v, l]) => `<button class="press" role="tab" data-view="${v}" aria-selected="${view === v}">${esc(l)}</button>`).join('')}</div>`;
function drawMain() { if (view === 'compare') drawCompare(); else if (view === 'map') drawMap(); else if (view === 'timeline') drawTimeline(); else if (view === 'compile') drawCompile(); else drawFindings(); drawHead(); }

function drawFindings() {
  const host = root!.querySelector<HTMLElement>('.rsmain')!;
  const fs = data.findings.filter(inTopic).sort((a, b) => a.created - b.created);
  const disagree = fs.filter(f => stateOf(f) === 'disagree');
  const shown = reviewing ? disagree : fs;
  if (reviewing && !disagree.length) reviewing = false;
  const chip = (f: Finding, e: Ev, i: number) => {
    const s = byTag(e.ref), name = s ? shortName(s) : e.ref, cls = e.against ? 'warn' : 'ok', on = sel?.finding === f.id && sel.ev === i;
    return `<button class="rspill ${cls} press${on ? ' on' : ''}" data-ev="${f.id}:${i}">${I(e.against ? WARN : OK)}${esc(name)}${e.at ? `, ${esc(/^\d/.test(e.at) ? t('p. {n}', { n: e.at }) : e.at)}` : ''}${e.against ? ` · ${esc(t('says otherwise'))}` : ''}</button>`;
  };
  host.innerHTML = `<div class="rstop"><h2>${esc(reviewing ? t('Findings that disagree') : t('Findings'))}${hintBtn(t('One sentence each: what the sources show. Each one lists the sources that back it, and any that say otherwise.'), t('Findings'))}</h2>${reviewing ? `<button class="secondary press" data-act="allfind">${esc(t('All findings'))}</button>` : viewTabs()}</div>
    ${!reviewing && disagree.length ? `<div class="rsalert" role="status">${I(WARN)}<span>${esc(tn(disagree.length, '{n} finding has sources that disagree', '{n} findings have sources that disagree'))}</span><button class="press" data-act="review">${esc(t('Review'))}</button></div>` : ''}
    ${reviewing ? '' : `<form class="rsnew" data-newfind><input data-newtext placeholder="${esc(t('Write a finding, then press Enter'))}" aria-label="${esc(t('New finding'))}" maxlength="1000"><button class="secondary press" type="submit">${esc(t('Add'))}</button></form>`}
    <div class="rsfinds">${shown.map(f => {
      const st = stateOf(f);
      return `<article class="rscard ${st}" data-find="${f.id}">
        <p class="rsclaim">${esc(f.text)}</p>
        ${numbersDiffer(f)}<div class="rsevs">${f.ev.map((e, i) => chip(f, e, i)).join('')}<button class="rspill ${f.ev.length ? 'more' : 'need'} press" data-addev="${f.id}">${I(PLUS)}${esc(f.ev.length ? t('Source') : t('Needs a source'))}</button></div>
        <div class="rsevs">${(f.data ?? []).map((d, k) => { const old = data.stale.has(`${f.id}:${k}`); return `<button class="rspill data${old ? ' warn' : ''} press" data-fdata="${f.id}:${k}" title="${esc(old ? t('The data changed since this finding was last read against it. Read it again, then press to mark it read.') : t('The data this finding rests on. Press to take the link away.'))}">${I(old ? WARN : TABLE)}${esc(d.where)}${old ? ` · ${esc(t('data changed'))}` : ''}</button>`; }).join('')}<button class="rspill more press" data-adddata="${f.id}" title="${esc(t('Tie this finding to cells of a project workbook: when they change, the finding is flagged to read again'))}">${I(PLUS)}${esc(t('Data'))}</button></div>
        <div class="rsfoot">${st === 'disagree' ? `<button class="press" data-settle="${f.id}">${I(OK)}${esc(t('Settled'))}</button>` : ''}<span class="spacer"></span><button class="iconbtn press" data-editfind="${f.id}" aria-label="${esc(t('Edit'))}">${I('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>')}</button><button class="iconbtn press" data-delfind="${f.id}" aria-label="${esc(t('Delete'))}">${I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')}</button></div>
      </article>`;
    }).join('') || (reviewing ? '' : `<p class="hint rsempty">${esc(t('No findings yet. Write what a source shows, then link the source and the page.'))}</p>`)}</div>
    ${fs.length ? `<p class="rslegend"><span><i class="ok"></i>${esc(t('Backed by a source'))}</span><span><i class="disagree"></i>${esc(t('Sources disagree'))}</span><span><i class="needs"></i>${esc(t('Needs a source'))}</span></p>` : ''}`;
}

/* ---------------------------------------------------------------- Compile */
const USE_ICON: Record<string, string> = {
  item: '<rect x="3" y="4" width="18" height="14" rx="2"/><path d="M8 21h8"/>', value: '<path d="M5 6h14M5 12h9M5 18h6"/><path d="m15 17 2 2 4-4"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', claim: '<path d="M7 7h4v4c0 3-2 5-4 6M14 7h4v4c0 3-2 5-4 6"/>',
  book: KIND_ICON.book, file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
};
function drawCompile() {
  const host = root!.querySelector<HTMLElement>('.rsmain')!;
  const top = `<div class="rstop"><h2>${esc(t('Compile'))}${hintBtn(t("Everything made from the project's data: live values and charts, findings tied to data, and books built from them. When the data changes, Rebuild brings them up to date. Sentences are never rewritten: a finding whose data changed is flagged for you to read again."), t('Compile'))}</h2>${viewTabs()}</div>`;
  if (!compiled) {
    host.innerHTML = `${top}<p class="hint rsempty" role="status">${esc(t('Checking what the data feeds…'))}</p>`;
    if (!compiling) { compiling = true; void import('../research/compile').then(C => C.compile()).then(c => { compiled = c; }).catch(() => { compiled = { project: null, sets: [], uses: [] }; }).finally(() => { compiling = false; if (view === 'compile' && root?.isConnected) drawCompile(); }); }
    return;
  }
  const c = compiled;
  if (!c.project || !c.sets.length) {
    host.innerHTML = `${top}<div class="rsempty cpempty">${I(TABLE, 'ico')}<p>${esc(!c.project ? t('Open or start a project to compile: keep a workbook in it (Sheets ▸ Save as ▸ Keep in project), then link its cells.') : t("Nothing uses the project's data yet. In Write, Insert ▸ Live value puts a number or chart in the text; on a finding, + Data ties it to cells."))}</p></div>`;
    return;
  }
  const set = c.sets.find(x => x.key === compSet) ?? c.sets[0];
  const badge = (st: string) => `<span class="cpst ${st}">${esc(st === 'changed' ? t('Changed') : st === 'broken' ? t('Not found') : t('Up to date'))}</span>`;
  const act = (u: import('../research/compile').Use) => u.state !== 'changed' ? '' : u.kind === 'claim' ? `<button class="secondary press" data-cclaim="${esc(u.finding!)}">${esc(t('Read, keep'))}</button>` : `<small>${esc(u.kind === 'book' || u.kind === 'file' ? t('rebuild') : t('update'))}</small>`;
  const what = (u: import('../research/compile').Use) => u.kind === 'value' || (u.kind === 'item' && u.was !== undefined && u.now !== undefined) ? `<span class="cpwas">${u.state === 'changed' && u.now !== undefined ? `<s>${esc(u.was ?? '')}</s> ${esc(u.now)}` : esc(u.was ?? u.label)}</span>` : `<span>${esc(u.label)}</span>`;
  const plan = { items: 0, books: new Set<string>(), claims: 0 };
  for (const u of c.uses) if (u.state === 'changed') { if (u.kind === 'claim') plan.claims++; else if (u.kind === 'book') plan.books.add(u.book!); else if (u.kind !== 'file') plan.items++; }
  const total = plan.items + plan.books.size;
  host.innerHTML = `${top}
    <section class="cpsets" aria-label="${esc(t('Data'))}"><h3>${esc(t('Data'))}</h3>${c.sets.map(x => `<button class="cpset press${x === set ? ' on' : ''}" data-cset="${esc(x.key)}" aria-pressed="${x === set}">${I(TABLE)}<span>${esc(x.name)}</span><small>${esc(tn(x.uses.length, '{n} use', '{n} uses'))}</small>${badge(x.state)}</button>`).join('')}</section>
    <section class="cpuses" aria-label="${esc(t('Uses'))}"><h3>${esc(t('Uses {name}', { name: set.name }))}</h3><ul>${set.uses.map(u => `<li class="cpuse ${u.state}">${I(USE_ICON[u.kind])}<span class="cpwhat">${what(u)}<small>${esc(u.where)}</small></span>${u.docId ? `<button class="iconbtn press" data-copen="${esc(u.docId)}" aria-label="${esc(t('Open'))}">${I('<path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>')}</button>` : '<span></span>'}${act(u) || badge(u.state)}</li>`).join('')}</ul></section>
    <div class="cpfoot" role="status">${compBusy ? `<span class="hint">${esc(compBusy)}</span>` : `<span class="hint">${esc(plan.claims ? tn(plan.claims, '{n} finding to read again', '{n} findings to read again') : total ? '' : t('Everything matches the data.'))}</span>`}
      <span class="spacer"></span><button class="secondary press cpcheck" data-cact="refresh" aria-label="${esc(t('Check again'))}">${I('<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>')}<span>${esc(t('Check again'))}</span></button>
      <button class="primary press" data-cact="rebuild"${compBusy ? ' aria-busy="true"' : ''}>${esc(total ? t('Rebuild {n}', { n: total }) : t('Rebuild'))}</button></div>`;
}

async function rebuildAll() {
  if (compBusy) return;
  const C = await import('../research/compile');
  const c = compiled ?? await C.compile(), plan = C.toRebuild(c);
  if (!plan.items.length && !plan.books.length) { toast(t('Everything matches the data.')); return; }
  compBusy = t('Updating values and charts…'); drawCompile();
  try {
    const r = await C.rebuild(s => { compBusy = s; if (view === 'compile') drawCompile(); });
    const { linkedToast } = await import('../app/linked-undo');
    linkedToast(t('{items}, {files}.', { items: tn(r.items, '{n} value or chart updated', '{n} values and charts updated'), files: tn(r.files, '{n} file made again', '{n} files made again') }), r.steps);
    if (r.failed.length) toast(t('Not made again: {list}', { list: r.failed.slice(0, 3).join('; ') }), 'bad');
    refresh('doc');
  } catch (e) { toast(t('Rebuild stopped: {reason}', { reason: (e as Error).message }), 'bad'); }
  finally { compBusy = ''; compiled = null; if (root?.isConnected) drawCompile(); }
}

async function addData(id: string) {
  const f = data.findings.find(x => x.id === id); if (!f) return;
  const [{ pickCells }, P] = await Promise.all([import('../project/pick-cells'), import('../project/project')]);
  const got = await pickCells(t('Tie to data'), false); if (!got) return;
  const fp = await P.liveFingerprint(got.ref);
  if (!fp) { toast(t('Those cells could not be read.'), 'bad'); return; }
  await saveFinding({ ...f, data: [...(f.data ?? []).filter(d => d.attr !== got.attr), { attr: got.attr, fp, where: got.where }].slice(0, 20) });
  await load();
}
async function dataPill(v: string) {
  const [id, k] = v.split(':'), f = data.findings.find(x => x.id === id), d = f?.data?.[Number(k)];
  if (!f || !d) return;
  const { ask } = await import('../app/form');
  if (data.stale.has(v)) {
    if (!(await ask(t('Read "{text}" again against {where}. Does it still hold?', { text: f.text.slice(0, 120), where: d.where }), t('It still holds')))) return;
    const C = await import('../research/compile'); await C.claimChecked(f.id);
  } else {
    if (!(await ask(t('Take away the link to {where}?', { where: d.where }), t('Take away')))) return;
    await saveFinding({ ...f, data: f.data!.filter((_, i) => i !== Number(k)) });
  }
  await load();
}

function drawEvidence() {
  const host = root!.querySelector<HTMLElement>('.rsev')!;
  const s = sel ? byTag(sel.tag) : undefined;
  if (!s) { host.innerHTML = `<h2>${esc(t('Evidence'))}${hintBtn(t('The exact passage a finding rests on, and the source it is from.'), t('Evidence'))}</h2><p class="hint rsempty">${esc(t('Choose a source or a source on a finding to see it here.'))}</p>`; return; }
  const f = sel?.finding ? data.findings.find(x => x.id === sel!.finding) : undefined, e = f && sel?.ev !== undefined ? f.ev[sel.ev] : undefined;
  const clips = clipsOf(s), focus = e?.clip ? clips.find(c => c.id === e.clip) : undefined;
  const quote = focus?.text ?? e?.quote;
  const ctx = styleCtx(style(), data.sources);
  const clipRow = (c: typeof clips[number]) => `<li><button class="press" data-clip="${esc(c.id)}"><small>${esc(t('p. {n}', { n: c.source.page + 1 }))}</small>${esc(c.text.length > 180 ? `${c.text.slice(0, 180)}…` : c.text)}</button></li>`;
  const row = (k: string, label: string, v?: string) => (v ? `<dt>${esc(label)}</dt><dd>${esc(v)}${s.check?.includes(k) ? `<span class="rsguess">${esc(t('check'))}</span>` : ''}</dd>` : '');
  host.innerHTML = `<h2>${esc(t('Evidence'))}${hintBtn(t('The exact passage a finding rests on, and the source it is from.'), t('Evidence'))}</h2>
    ${quote ? `<figure class="rspage"><figcaption>${esc(focus ? t('p. {n}', { n: focus.source.page + 1 }) : e?.at ? t('p. {n}', { n: e.at }) : '')}</figcaption><blockquote><mark>${esc(quote)}</mark></blockquote></figure>` : ''}
    ${e ? `<label class="rsagainst"><input type="checkbox" data-against${e.against ? ' checked' : ''}> ${esc(t('This source says otherwise'))}</label>` : ''}
    <dl class="rsmeta">${row('title', t('Title'), s.title)}${row('author', t('Authors'), s.author)}${row('year', t('Year'), s.year)}${row('container', t('In'), [s.container, s.volume && `${s.volume}${s.issue ? `(${s.issue})` : ''}`, s.pages].filter(Boolean).join(', '))}${row('series', t('Series'), s.series)}${row('publisher', t('Publisher'), s.publisher)}${row('number', t('Number'), s.number)}${row('doi', 'DOI', s.doi)}${row('url', t('Link'), s.url)}
      <dt>${esc(t('Cite as'))}</dt><dd>${esc(cite(ctx, [{ tag: s.tag, ...(e?.at ? { at: e.at } : {}) }]))}</dd></dl>
    ${s.notKept ? `<p class="hint rsnotkept">${esc(t('This PDF is over 150 MB, so Research did not keep a copy. Open it from where it is saved.'))}</p>` : ''}
    ${clips.length ? `<h3>${esc(tn(clips.length, '{n} passage', '{n} passages'))}</h3><ul class="rsclips">${clips.slice(0, 50).map(clipRow).join('')}</ul>${clips.length > 50 ? `<details><summary>${esc(tn(clips.length - 50, 'and {n} more', 'and {n} more'))}</summary><ul class="rsclips">${clips.slice(50).map(clipRow).join('')}</ul></details>` : ''}` : `<p class="hint">${esc(s.fid ? t('Passages you collect while reading this source show here.') : t('Add the PDF to collect passages from it.'))}</p>`}
    <div class="rsact">${s.fid ? `<button class="secondary press" data-act="openpdf">${I(KIND_ICON.book)}${esc(t('Open at page'))}</button>` : ''}${s.doi && (s.check?.length || !s.container) ? `<button class="secondary press" data-act="filldoi" title="${esc(t('Asks Crossref for this DOI only'))}">${I('<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>')}${esc(t('Fill in from DOI'))}</button>` : ''}<button class="secondary press" data-act="editsrc">${I('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>')}${esc(s.check?.length ? t('Check details') : t('Edit details'))}</button>${e ? `<button class="secondary press" data-act="dropev">${esc(t('Remove from finding'))}</button>` : `<button class="iconbtn press" data-act="delsrc" aria-label="${esc(t('Remove source'))}">${I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')}</button>`}</div>`;
}

/* ---------------------------------------------------------------- actions */
function onInput(e: Event) {
  const el = e.target as HTMLElement;
  if (el.matches('[data-q]')) { q = (el as HTMLInputElement).value; drawSources(); }
  if (el.matches('[data-answer]')) { scheduleAnswer(el as HTMLTextAreaElement); }
}
async function onChange(e: Event) {
  const el = e.target as HTMLElement;
  if (el.matches('[data-why]')) { const s = byTag((el as HTMLSelectElement).dataset.why!); if (s) { const v = (el as HTMLSelectElement).value; await answersKept(); if (await changeIt(s.tag, x => { if (v) x.why = v; else delete x.why; })) await load(); } return; }
  if (el.matches('[data-style]')) { remember(STYLE_KEY, (el as HTMLSelectElement).value); drawEvidence(); return; }
  if (el.matches('[data-topic]')) {
    const v = (el as HTMLSelectElement).value;
    if (v === '\u0000new') {
      const { askText } = await import('../app/form');
      const name = (await askText(t('New topic'), ''))?.trim().slice(0, 80);
      if (name) { topic = name; remember(TOPIC_KEY, name); toast(t('New things you add go into {topic}.', { topic: name })); }
      drawHead(); return;
    }
    topic = v; remember(TOPIC_KEY, v); sel = null; draw(); return;
  }
  if (el.matches('[data-against]') && sel?.finding !== undefined && sel.ev !== undefined) {
    const f = data.findings.find(x => x.id === sel!.finding); if (!f) return;
    f.ev[sel.ev] = { ...f.ev[sel.ev], against: (el as HTMLInputElement).checked };
    delete f.settled; await saveFinding(f); await load();
  }
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && sel) { sel = null; draw(); }
}
async function onClick(e: Event) {
  const el = (e.target as HTMLElement).closest<HTMLElement>('button, [data-src]');
  if (!el || !root) return;
  if (el.closest('.hint-q')) return;
  const d = el.dataset;
  if (d.pane) { pane = d.pane as Pane; draw(); return; }
  if (d.filter) { filter = d.filter as Filter; drawSources(); return; }
  if (d.view) { view = d.view as View; if (view === 'compile') compiled = null; drawMain(); return; }
  if (d.cset !== undefined) { compSet = d.cset; drawCompile(); return; }
  if (d.cact === 'rebuild') { await rebuildAll(); return; }
  if (d.cact === 'refresh') { compiled = null; drawCompile(); return; }
  if (d.copen) { const A = await import('../app/actions'); A.switchDoc(d.copen); state.workspace = 'edit'; refresh('chrome', 'workspace', 'doc'); return; }
  if (d.cclaim) { const C = await import('../research/compile'); await C.claimChecked(d.cclaim); compiled = null; await load(); return; }
  if (d.adddata) { await addData(d.adddata); return; }
  if (d.fdata) { await dataPill(d.fdata); return; }
  if (d.year !== undefined) { year = Number(d.year); filter = 'all'; if (year && matchMedia('(max-width: 760px)').matches) pane = 'sources'; draw(); return; }
  if (d.screen) { await screen(d.screen, d.as as 'in' | 'out' | ''); return; }
  if (d.askq !== undefined) { await editQuestion(d.askq); return; }
  if (d.src) { sel = { tag: d.src }; if (matchMedia('(max-width: 760px)').matches) pane = 'evidence'; draw(); return; }
  if (d.ev) { const [id, i] = d.ev.split(':'); const f = data.findings.find(x => x.id === id), ev = f?.ev[Number(i)]; if (ev) { sel = { tag: ev.ref, finding: id, ev: Number(i) }; if (matchMedia('(max-width: 760px)').matches) pane = 'evidence'; draw(); } return; }
  if (d.addev) { await addEvidence(d.addev); return; }
  if (d.settle) { const f = data.findings.find(x => x.id === d.settle); if (f) { await saveFinding({ ...f, settled: true }); await load(); } return; }
  if (d.editfind) { await editFinding(d.editfind); return; }
  if (d.delfind) { await deleteFinding(d.delfind); return; }
  if (d.clip) { await clipToFinding(d.clip); return; }
  switch (d.act) {
    case 'add': await addMenu(); return;
    case 'find': await findPapersDialog(); return;
    case 'filldoi': await fillFromDoi(); return;
    case 'tosheet': await reviewToSheet(el); return;
    case 'write': await writeWithSources(); return;
    case 'review': reviewing = true; drawFindings(); return;
    case 'allfind': reviewing = false; drawFindings(); return;
    case 'openpdf': await openPdf(); return;
    case 'editsrc': await editSource(); return;
    case 'delsrc': await deleteSource(); return;
    case 'dropev': {
      const f = sel?.finding ? data.findings.find(x => x.id === sel!.finding) : undefined; if (!f || sel?.ev === undefined) return;
      f.ev.splice(sel.ev, 1); await saveFinding(f); sel = { tag: sel.tag }; await load(); return;
    }
  }
}

document.addEventListener('submit', e => {
  const form = (e.target as HTMLElement).closest('[data-newfind]'); if (!form || !root?.contains(form)) return;
  e.preventDefault();
  const input = form.querySelector<HTMLInputElement>('[data-newtext]')!, text = input.value.trim();
  if (!text) return;
  const now = Date.now(), f: Finding = { id: findingId(), text: text.slice(0, 1000), ev: [], topics: topic ? [topic] : [], created: now, updated: now };
  void saveFinding(f).then(async ok => { if (!ok) { toast(t('The finding could not be kept on this computer.'), 'bad'); return; } input.value = ''; await load(); root?.querySelector<HTMLInputElement>('[data-newtext]')?.focus(); });
});

/** A source (and its page and passage) on a finding, picked as a citation is. */
async function addEvidence(id: string) {
  const f = data.findings.find(x => x.id === id); if (!f) return;
  const anchor = root!.querySelector(`[data-addev="${CSS.escape(id)}"]`)?.getBoundingClientRect() ?? null;
  const { pickCitation } = await import('../research/write-cite');
  const got = await pickCitation(anchor, [], style()); if (!got) return;
  if (!byTag(got.source.tag)) { toast(t('Add the source to Research first.')); return; }
  f.ev.push({ ref: got.source.tag, ...(got.item.at ? { at: got.item.at } : {}), ...(got.clip ? { clip: got.clip.id, quote: got.clip.text.slice(0, 2000) } : {}) });
  await saveFinding(f); sel = { tag: got.source.tag, finding: f.id, ev: f.ev.length - 1 }; await load();
}
/** A collected passage becomes evidence: on the finding chosen, or a new finding in its words. */
async function clipToFinding(clipId: string) {
  const c = data.clips.find(x => x.id === clipId), s = sel ? byTag(sel.tag) : undefined; if (!c || !s) return;
  const fs = data.findings.filter(inTopic);
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Use this passage'), [
    { k: 'select', id: 'to', label: t('As evidence for'), value: '', raw: true, options: [['', t('A new finding')], ...fs.map(f => [f.id, f.text.length > 70 ? `${f.text.slice(0, 70)}…` : f.text] as [string, string])] },
    { k: 'text', id: 'text', label: t('New finding'), value: '', raw: true, placeholder: t('What it shows, in one sentence') },
  ], t('Use'));
  if (!v) return;
  const ev: Ev = { ref: s.tag, at: String(c.source.page + 1), clip: c.id, quote: c.text.slice(0, 2000) };
  let f = fs.find(x => x.id === v.to);
  if (f) f.ev.push(ev);
  else {
    const text = String(v.text ?? '').trim(); if (!text) { toast(t('Write the finding first.')); return; }
    f = { id: findingId(), text: text.slice(0, 1000), ev: [ev], topics: topic ? [topic] : [], created: Date.now(), updated: Date.now() };
  }
  await saveFinding(f); sel = { tag: s.tag, finding: f.id, ev: f.ev.length - 1 }; await load();
}
async function editFinding(id: string) {
  const f = data.findings.find(x => x.id === id); if (!f) return;
  const { askText } = await import('../app/form');
  const text = (await askText(t('Edit finding'), f.text))?.trim(); if (!text) return;
  await saveFinding({ ...f, text: text.slice(0, 1000) }); await load();
}
async function deleteFinding(id: string) {
  const f = data.findings.find(x => x.id === id); if (!f) return;
  await removeFinding(id);
  toast(t('Finding deleted.'), 'ok', { label: t('Undo'), run: () => void saveFinding(f).then(load) });
  await load();
}

/** The Add menu: PDFs, a reference file, or pasted text. */
async function addMenu() {
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Add sources'), [
    { k: 'select', id: 'how', label: t('From'), value: 'pdf', options: [['pdf', t('PDF files')], ['refs', t('A reference file (.bib, .ris, Zotero or Mendeley .json)')], ['paste', t('Pasted text: a reference list or DOIs')]] },
    { k: 'area', id: 'text', label: t('Paste here (for pasted text)'), value: '', rows: 5, raw: true },
  ], t('Add'), topic ? t('They go into {topic}.', { topic }) : '');
  if (!v) return;
  const A = await import('../research/add');
  if (v.how === 'paste') {
    const text = String(v.text ?? ''); if (!text.trim()) { toast(t('Paste a reference list or DOIs first.')); return; }
    let r: Awaited<ReturnType<typeof A.addText>>;
    try { r = await A.addText(text, topic || undefined); } catch (e) { toast(String((e as Error)?.message ?? e), 'bad'); await load(); return; }
    toast((r.added.length ? tn(r.added.length, '{n} source added.', '{n} sources added.') + (r.same ? ` ${tn(r.same, '{n} was already here.', '{n} were already here.')}` : '') : r.same ? tn(r.same, '{n} was already here.', '{n} were already here.') : t('No references or DOIs found in that text.')) + (r.cut ? ` ${cutNote(r.cut)}` : ''), r.added.length && !r.cut ? 'ok' : undefined);
    if (r.added[0]) sel = { tag: r.added[0].tag };
    await load(); return;
  }
  const { pickWith } = await import('../app/dom');
  const files = await pickWith(v.how === 'pdf' ? 'application/pdf,.pdf' : '.bib,.ris,.json,.txt', true);
  await addFiles(files);
}
/** The note for references a file was cut short inside: their later fields are missing. */
const cutNote = (n: number) => tn(n, 'The file ends inside {n} reference, so some of its details are missing: check it.', 'The file ends inside {n} references, so some of their details are missing: check them.');
/** Files into Research: PDFs become sources with their details read, reference files add their references. */
export async function addFiles(files: { name: string; bytes: Uint8Array; path?: string }[]) {
  if (!files.length) return;
  const A = await import('../research/add'), { decodeText } = await import('../formats/registry');
  let added = 0, same = 0, toCheck = 0, cut = 0, big = 0, last = '', lost = false;
  for (const f of files) {
    if (/\.pdf$/i.test(f.name) || (f.bytes[0] === 0x25 && f.bytes[1] === 0x50)) {
      const r = await A.addPdf(f, topic || undefined).catch(e => { if ((e as Error)?.message === A.notKept()) lost = true; return null; });
      if (!r) { if (lost) break; continue; }
      if (r.known) same++; else { added++; last = r.source.tag; if (r.source.check?.length) toCheck++; if (r.source.notKept) big++; }
    } else {
      const r = await A.addText(decodeText(f.bytes), topic || undefined).catch(e => { if ((e as Error)?.message !== A.notKept()) throw e; lost = true; return null; });
      if (!r) break;
      added += r.added.length; same += r.same; cut += r.cut; if (r.added[0]) last = r.added[0].tag;
    }
  }
  toast([added ? tn(added, '{n} source added.', '{n} sources added.') : t('Nothing new added.'), same ? tn(same, '{n} was already here.', '{n} were already here.') : '', toCheck ? tn(toCheck, 'Check the details of {n}: they were read from the page.', 'Check the details of {n}: they were read from the page.') : '', big ? tn(big, '{n} PDF is over 150 MB, so Research keeps its details but not a copy of the file.', '{n} PDFs are over 150 MB, so Research keeps their details but not a copy of the files.') : '', cut ? cutNote(cut) : ''].filter(Boolean).join(' '), added && !big && !cut ? 'ok' : undefined);
  if (lost) toast(A.notKept(), 'bad');
  if (last) sel = { tag: last };
  if (root?.isConnected) await load();
}

/** The source's details, to check or correct. */
async function editSource() {
  const s = sel ? byTag(sel.tag) : undefined; if (!s) return;
  const { askForm } = await import('../app/form');
  const K: RefKind[] = ['article', 'book', 'chapter', 'conference', 'report', 'standard', 'thesis', 'web', 'dataset', 'other'];
  const v = await askForm(t('Source details'), [
    { k: 'select', id: 'kind', label: t('Kind'), value: s.kind ?? 'other', options: K.map(k => [k, kindName(k)] as [string, string]) },
    { k: 'text', id: 'title', label: t('Title'), value: s.title, raw: true },
    { k: 'text', id: 'author', label: t('Authors (Last, First; Last, First)'), value: s.author, raw: true },
    { k: 'text', id: 'year', label: t('Year'), value: s.year, raw: true },
    { k: 'text', id: 'container', label: t('Journal, book or proceedings'), value: s.container ?? '', raw: true },
    { k: 'text', id: 'volume', label: t('Volume'), value: s.volume ?? '', raw: true },
    { k: 'text', id: 'issue', label: t('Issue'), value: s.issue ?? '', raw: true },
    { k: 'text', id: 'pages', label: t('Pages'), value: s.pages ?? '', raw: true },
    { k: 'text', id: 'series', label: t('Series'), value: s.series ?? '', raw: true },
    { k: 'text', id: 'publisher', label: t('Publisher'), value: s.publisher ?? '', raw: true },
    { k: 'text', id: 'number', label: t('Number (report, standard, RFC)'), value: s.number ?? '', raw: true },
    { k: 'text', id: 'doi', label: 'DOI', value: s.doi ?? '', raw: true },
    { k: 'text', id: 'url', label: t('Link'), value: s.url ?? '', raw: true },
    { k: 'text', id: 'topics', label: t('Topics (comma between)'), value: s.topics.join(', '), raw: true },
  ], t('Save'));
  if (!v) return;
  const { cleanRef } = await import('../research/ref');
  const put = (k: string) => String(v[k] ?? '').trim();
  const next = cleanRef({ ...s, kind: v.kind, title: put('title'), author: put('author'), year: put('year'), container: put('container'), volume: put('volume'), issue: put('issue'), pages: put('pages'), series: put('series'), publisher: put('publisher'), number: put('number'), doi: put('doi'), url: put('url') });
  if (!next) { toast(t('Give the source a title or an author.')); return; }
  const out: Source = { ...s, ...next, topics: put('topics').split(',').map(x => x.trim()).filter(Boolean).slice(0, 20) };
  for (const k of ['container', 'volume', 'issue', 'pages', 'series', 'publisher', 'number', 'doi', 'url'] as const) if (!put(k)) delete out[k];
  delete out.check;
  if (await changeIt(s.tag, x => takeDetails(x, out))) await load();
}
/** Changes one thing of a source as it is kept now, so two changes made together (two answers, an answer and Keep) both
 *  stay. False when it could not be kept (said), or is no longer there. */
async function changeIt(tag: string, change: (s: Source) => void): Promise<boolean> {
  const r = await changeSource(tag, change); if (r === null) { toast((await import('../research/add')).notKept(), 'bad'); return false; }
  if (!r) return false;
  const i = data.sources.findIndex(x => x.tag === tag); if (i >= 0) data.sources[i] = r; return true;
}
/** A source's details as given; its answers and screening stay as they are kept now. */
function takeDetails(x: Source, from: Source) {
  const { answers, screen: kept, why } = x;
  for (const k of Object.keys(x)) delete (x as unknown as Record<string, unknown>)[k];
  Object.assign(x, from); delete x.answers; delete x.screen; delete x.why;
  if (answers) x.answers = answers; if (kept) x.screen = kept; if (why) x.why = why;
}
/** Keeps a source, and says so when it could not be. */
async function keepIt(s: Source): Promise<boolean> { const ok = await saveSource(s); if (!ok) toast((await import('../research/add')).notKept(), 'bad'); return ok; }
async function deleteSource() {
  const s = sel ? byTag(sel.tag) : undefined; if (!s) return;
  const { askForm } = await import('../app/form');
  const used = data.findings.filter(f => f.ev.some(e => e.ref === s.tag)).length;
  if (!(await askForm(t('Remove {name}?', { name: shortName(s) }), [], t('Remove'), used ? tn(used, 'It is evidence for {n} finding: the finding stays, without it.', 'It is evidence for {n} findings: they stay, without it.') : t('Its kept PDF goes too. Documents that cite it keep their citation.'), { cancelFirst: true }))) return;
  await removeSource(s.tag); sel = null; await load();
}
/** The source's PDF, opened at the passage's page (or where reading stopped). */
async function openPdf() {
  const s = sel ? byTag(sel.tag) : undefined; if (!s?.fid) return;
  const f = await fileOf(s.fid);
  const ev = sel?.finding ? data.findings.find(x => x.id === sel!.finding)?.ev[sel.ev ?? -1] : undefined;
  const clip = ev?.clip ? data.clips.find(c => c.id === ev.clip) : undefined;
  const page = clip ? clip.source.page : ev?.at && /^\d+$/.test(ev.at) ? Number(ev.at) - 1 : undefined;
  const A = await import('../app/actions');
  if (f) await A.openFiles([{ name: f.name, bytes: f.bytes }]);
  else if (s.path) { const { readPaths } = await import('../app/native'); await A.openFiles(await readPaths([s.path]).catch(() => [])); }
  else { toast(s.notKept ? t('This PDF is over 150 MB, so Research did not keep a copy. Open it from where it is saved.') : t('The PDF is not kept here. Add it again to open it.')); return; }
  if (page !== undefined && state.activeDoc) {
    const { readDoc } = await import('../app/reader'); readDoc(state.activeDoc);
    const { scrollToPage } = await import('./home'); setTimeout(() => scrollToPage(page), 150);
  }
}

/** A first draft in Write: the topic as its title, each finding a paragraph with its citations (resting on their
 *  passages), and the reference list, all in the chosen style. Findings that still need a source are marked. */
async function writeWithSources() {
  const fs = data.findings.filter(inTopic).sort((a, b) => a.created - b.created);
  const used = [...new Set(fs.flatMap(f => f.ev.filter(e => !e.against).map(e => e.ref)))].map(byTag).filter((s): s is Source => !!s);
  const docSources = (used.length ? used : data.sources.filter(inTopic)).map(({ added: _a, topics: _t, fid: _f, file: _fl, path: _p, pageCount: _pc, check: _c, read: _r, abstract: _ab, keywords: _k, note: _n, lang: _l, ...r }) => r);
  if (!fs.length && !docSources.length) { toast(t('Add sources or findings first.')); return; }
  const C = await import('../research/write-cite'), { esc: e } = await import('../app/dom');
  const st = style();
  const paras = fs.map(f => {
    const backing = f.ev.filter(x => !x.against);
    const cites = backing.map(x => C.citationHtml([{ tag: x.ref, ...(x.at ? { at: x.at } : {}) }], docSources, st, x.clip)).join(' ');
    return `<p data-style="normal">${e(f.text.replace(/[.!?]\s*$/, ''))}${cites ? ` ${cites}` : ` <span style="color:#B54708">[${e(t('needs a source'))}]</span>`}.</p>`;
  }).join('');
  const title = topic || t('Research notes');
  const html = `<h1 data-style="h1">${e(title)}</h1>${paras || `<p data-style="normal"><br></p>`}${C.bibliographyHtml(docSources, st, [])}`;
  const { newDocument } = await import('../office/newfile');
  const id = await newDocument(undefined, html, `${title.replace(/[\\/:*?"<>|]/g, '').slice(0, 80) || 'Research'}.pdf`, undefined, false, false, undefined, undefined, undefined, undefined, undefined, undefined, { sources: docSources, citeStyle: st });
  if (!id) return;
  /* the numbers and the list follow the order the draft cites them in */
  setTimeout(() => { const ed = document.querySelector<HTMLElement>('.ork-frame[contenteditable]'); if (ed) { C.refreshCitations(ed, docSources, st); ed.dispatchEvent(new Event('input', { bubbles: true })); } }, 400);
  toast(tn(fs.length, 'A draft with {n} finding, cited, and the reference list.', 'A draft with {n} findings, cited, and the reference list.'), 'ok');
}

/* ---------------------------------------------------------------- step 2: compare, map, timeline, finding papers */
/** "Numbers differ" under a finding whose sources give different values in one unit (research/analyze.ts). */
function numbersDiffer(f: Finding): string {
  const ds = analyze?.disagreements(f) ?? [];
  if (!ds.length) return '';
  const d = ds[0], vals = [...new Map(d.values.map(v => [v.value, v])).values()].slice(0, 3).map(v => `${shortName(byTag(v.ref) ?? { author: v.ref, title: '', year: '' })}: ${v.text}`);
  return `<p class="rsdiff">${I(WARN)}${esc(t('Numbers differ: {list}', { list: vals.join(' · ') }))}</p>`;
}
let analyze: typeof import('../research/analyze') | null = null;
void import('../research/analyze').then(m => { analyze = m; if (root?.isConnected) drawMain(); });

/** Compare: one row a source, one column a question you ask of every source (method, sample, result…), and the
 *  screening of a systematic review: keep or leave out, with the reason, and the counts as bars. */
function drawCompare() {
  const host = root!.querySelector<HTMLElement>('.rsmain')!;
  if (!analyze) { host.innerHTML = ''; return; }
  const ss = data.sources.filter(inTopic).sort((a, b) => (a.year || '9999').localeCompare(b.year || '9999') || a.title.localeCompare(b.title));
  const qs = analyze.questions(topic), sc = analyze.screening(ss), max = Math.max(1, sc.found);
  const bar = (label: string, n: number, cls = '') => `<div class="rsbarrow"><span>${esc(label)}</span><span class="rsbig ${cls}"><i style="width:${(n / max) * 100}%"></i></span><b>${n}</b></div>`;
  const REASONS = [t('Off topic'), t('Wrong kind of study'), t('Too old'), t('Not available'), t('Duplicate')];
  host.innerHTML = `<div class="rstop"><h2>${esc(t('Compare'))}${hintBtn(t('Ask every source the same questions, side by side. Keep or leave out each one; the counts below follow.'), t('Compare'))}</h2>${viewTabs()}</div>
    ${ss.length ? `<div class="rsprisma" aria-label="${esc(t('Screening'))}">${bar(t('Found'), sc.found)}${bar(t('Screened'), sc.screened)}${bar(t('Kept'), sc.kept, 'ok')}${bar(t('Left out'), sc.left, 'out')}${sc.reasons.length ? `<p class="hint">${sc.reasons.map(([r, n]) => `${esc(r || t('No reason given'))}: ${n}`).join(' · ')}</p>` : ''}</div>` : ''}
    <div class="rstablewrap"><table class="rstable"><thead><tr><th>${esc(t('Source'))}</th><th>${esc(t('Keep'))}</th>${qs.map((x, i) => `<th><button class="press rsq" data-askq="${i}">${esc(x)}</button></th>`).join('')}<th><button class="press rsq add" data-askq="">${I(PLUS)}${esc(t('Question'))}</button></th></tr></thead>
    <tbody>${ss.map(s => `<tr${s.screen === 'out' ? ' class="out"' : ''}><th scope="row"><button class="press rsrowsrc" data-src="${esc(s.tag)}"><b>${esc(shortName(s))}</b><small>${esc(s.title)}</small></button></th>
      <td class="rskeep"><button class="press${s.screen === 'in' ? ' on' : ''}" data-screen="${esc(s.tag)}" data-as="${s.screen === 'in' ? '' : 'in'}" aria-label="${esc(t('Keep'))}" aria-pressed="${s.screen === 'in'}">${I(OK)}</button><button class="press${s.screen === 'out' ? ' on' : ''}" data-screen="${esc(s.tag)}" data-as="${s.screen === 'out' ? '' : 'out'}" aria-label="${esc(t('Leave out'))}" aria-pressed="${s.screen === 'out'}">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button>${s.screen === 'out' ? `<select data-why="${esc(s.tag)}" aria-label="${esc(t('Why'))}"><option value="">${esc(t('Why?'))}</option>${REASONS.map(r => `<option${s.why === r ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select>` : ''}</td>
      ${qs.map(x => `<td><textarea data-answer="${esc(s.tag)}" data-qn="${esc(x)}" rows="2" placeholder="…" aria-label="${esc(`${shortName(s)}: ${x}`)}">${esc(s.answers?.[x] ?? '')}</textarea></td>`).join('')}<td></td></tr>`).join('')}</tbody></table></div>
    ${ss.length ? `<div class="rsact"><button class="secondary press" data-act="tosheet">${I(KIND_ICON.dataset)}${esc(t('Send to…'))}</button></div>` : `<p class="hint rsempty">${esc(t('No sources yet. Add PDFs, a .bib or .ris file, or paste DOIs.'))}</p>`}`;
}
async function screen(tag: string, as: 'in' | 'out' | '') {
  await answersKept();
  if (await changeIt(tag, x => { if (as) x.screen = as; else delete x.screen; if (as !== 'out') delete x.why; })) await load();
}
async function editQuestion(i: string) {
  const qs = analyze!.questions(topic), { askText } = await import('../app/form');
  /* (an answer typed just now is kept under the question as it is called now) */
  await answersKept();
  const v = (await askText(i === '' ? t('A question to ask every source') : t('Question'), i === '' ? '' : qs[Number(i)]))?.trim().slice(0, 120);
  if (v === undefined || (i === '' && !v)) return;
  if (i === '') analyze!.setQuestions(topic, [...qs, v]);
  else if (!v) analyze!.setQuestions(topic, qs.filter((_, k) => k !== Number(i)));
  else { const old = qs[Number(i)]; qs[Number(i)] = v; analyze!.setQuestions(topic, qs); if (v !== old) for (const s of await sources()) if (s.answers?.[old]) await changeIt(s.tag, x => { const a = { ...x.answers }; if (a[old]) { a[v] = a[old]; delete a[old]; x.answers = a; } }); await load(); return; }
  drawMain();
}
const answerTimers = new Map<string, { timer: number; keep: () => Promise<void> }>();
/** The answers typed a moment ago are kept now. */
const answersKept = async () => { for (const [k, a] of [...answerTimers]) { clearTimeout(a.timer); answerTimers.delete(k); await a.keep(); } };
function scheduleAnswer(el: HTMLTextAreaElement) {
  const tag = el.dataset.answer!, qn = el.dataset.qn!, key = `${tag}\u0000${qn}`;
  clearTimeout(answerTimers.get(key)?.timer);
  const keep = async () => { await changeIt(tag, x => { const a = { ...(x.answers ?? {}) }; if (el.value.trim()) a[qn] = el.value.slice(0, 2000); else delete a[qn]; if (Object.keys(a).length) x.answers = a; else delete x.answers; }); };
  answerTimers.set(key, { keep, timer: window.setTimeout(() => { answerTimers.delete(key); void keep(); }, 500) });
}
async function reviewToSheet(anchor: HTMLElement) {
  const ss = data.sources.filter(inTopic), qs = analyze!.questions(topic);
  const rows = [[t('Source'), t('Year'), t('Title'), t('Keep'), t('Why'), ...qs], ...ss.map(s => [shortName(s), s.year, s.title, s.screen === 'in' ? t('Kept') : s.screen === 'out' ? t('Left out') : '', s.why ?? '', ...qs.map(x => s.answers?.[x] ?? '')])];
  (await import('../app/sendto')).sendTo(anchor, { kind: 'table', rows, name: topic || t('Literature review') });
}

/** Map: findings on one side, sources on the other, a line for each piece of evidence (green backs, amber says
 *  otherwise). A source many findings rest on stands out; one nothing rests on is easy to see. */
function drawMap() {
  const host = root!.querySelector<HTMLElement>('.rsmain')!;
  const fs = data.findings.filter(inTopic).sort((a, b) => a.created - b.created);
  const used = [...new Set(fs.flatMap(f => f.ev.map(e => e.ref)))].map(byTag).filter((s): s is Source => !!s);
  const rest = data.sources.filter(inTopic).filter(s => !used.includes(s));
  const ss = [...used, ...rest];
  const row = 46, h = Math.max(fs.length, ss.length) * row + 24, W = 720, lx = 250, rx = W - 250;
  const fy = (i: number) => 24 + i * row + (Math.max(0, ss.length - fs.length) * row) / 2, sy = (i: number) => 24 + i * row + (Math.max(0, fs.length - ss.length) * row) / 2;
  const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  const lines = fs.flatMap((f, i) => f.ev.map(e => { const j = ss.findIndex(s => s.tag === e.ref); return j < 0 ? '' : `<path d="M${lx} ${fy(i)} C ${lx + 110} ${fy(i)}, ${rx - 110} ${sy(j)}, ${rx} ${sy(j)}" class="${e.against ? 'warn' : 'ok'}"/>`; })).join('');
  const counts = new Map<string, number>(); for (const f of fs) for (const e of f.ev) counts.set(e.ref, (counts.get(e.ref) ?? 0) + 1);
  host.innerHTML = `<div class="rstop"><h2>${esc(t('Map'))}${hintBtn(t('Which sources each finding rests on. A thick line of sources under one finding is strong; a source nothing rests on may not be needed.'), t('Map'))}</h2>${viewTabs()}</div>
    ${fs.length || ss.length ? `<div class="rsmapwrap"><svg class="rsmap" viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(t('Findings and the sources they rest on'))}">${lines}
      ${fs.map((f, i) => `<g class="fnode ${stateOf(f)}" data-mapfind="${f.id}"><rect x="8" y="${fy(i) - 17}" width="${lx - 8}" height="34" rx="8"/><text x="20" y="${fy(i) + 4}">${esc(cut(f.text, 34))}</text></g>`).join('')}
      ${ss.map((s, j) => `<g class="snode${counts.get(s.tag) ? '' : ' idle'}" data-src="${esc(s.tag)}"><rect x="${rx}" y="${sy(j) - 17}" width="${W - rx - 8}" height="34" rx="8"/><text x="${rx + 12}" y="${sy(j) + 4}">${esc(cut(shortName(s), 22))}</text>${counts.get(s.tag) ? `<text class="n" x="${W - 20}" y="${sy(j) + 4}" text-anchor="end">${counts.get(s.tag)}</text>` : ''}</g>`).join('')}
    </svg></div><p class="rslegend"><span><i class="ok"></i>${esc(t('Backs it'))}</span><span><i class="disagree"></i>${esc(t('Says otherwise'))}</span><span><i class="needs"></i>${esc(t('Not used yet'))}</span></p>` : `<p class="hint rsempty">${esc(t('No findings yet. Write what a source shows, then link the source and the page.'))}</p>`}`;
  host.querySelector('.rsmap')?.addEventListener('click', e => {
    const g = (e.target as Element).closest<SVGGElement>('[data-src],[data-mapfind]'); if (!g) return;
    if (g.dataset.src) sel = { tag: g.dataset.src }; else { const f = fs.find(x => x.id === g.dataset.mapfind); if (f?.ev[0]) sel = { tag: f.ev[0].ref, finding: f.id, ev: 0 }; }
    draw();
  });
}

/** Timeline: how many sources each year, as bars; a year picks its sources in the list. */
function drawTimeline() {
  const host = root!.querySelector<HTMLElement>('.rsmain')!;
  if (!analyze) { host.innerHTML = ''; return; }
  const { years, undated } = analyze.byYear(data.sources.filter(inTopic)), max = Math.max(1, ...years.map(y => y.tags.length));
  host.innerHTML = `<div class="rstop"><h2>${esc(t('Timeline'))}${hintBtn(t('Sources by the year they came out. Pick a year to see its sources.'), t('Timeline'))}</h2>${viewTabs()}</div>
    ${years.length ? `<div class="rstime" role="list">${years.map(y => `<button class="press rsyear${y.year === year ? ' on' : ''}" role="listitem" data-year="${y.year === year ? 0 : y.year}" ${y.tags.length ? '' : 'disabled'} aria-label="${esc(tn(y.tags.length, '{year}: {n} source', '{year}: {n} sources', { year: y.year }))}"><b class="yn">${y.tags.length || ''}</b><span class="yb"><i style="height:${(y.tags.length / max) * 100}%"></i></span><small>${y.year}</small></button>`).join('')}</div>` : `<p class="hint rsempty">${esc(t('No dated sources yet.'))}</p>`}
    ${undated ? `<p class="hint">${esc(tn(undated, '{n} source has no year', '{n} sources have no year'))}</p>` : ''}`;
}

/** Find papers: Crossref and OpenAlex, asked only when Search is pressed. Each result shows how often it has been
 *  cited (a bar, against the most cited here); ticked ones are added to the topic. */
async function findPapersDialog() {
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap rsfindwrap';
  wrap.innerHTML = `<div class="dialog rsfind" role="dialog" aria-modal="true" aria-label="${esc(t('Find papers'))}">
    <header><h2>${esc(t('Find papers'))}</h2><button class="iconbtn press" data-close aria-label="${esc(t('Close'))}">${I('<path d="M6 6l12 12M18 6 6 18"/>')}</button></header>
    <form class="rsfq"><input type="search" placeholder="${esc(t('Words, a title or a DOI'))}" aria-label="${esc(t('Words, a title or a DOI'))}" maxlength="300"><button class="primary press">${esc(t('Search'))}</button></form>
    <p class="hint rsfnote">${I('<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/>')}${esc(t('Sends only what you type to Crossref and OpenAlex, the open indexes of published research.'))}</p>
    <div class="rsfres" role="list"></div>
    <footer><span class="rsfcount"></span><button class="primary press" data-addsel disabled>${esc(t('Add'))}</button></footer></div>`;
  document.body.append(wrap);
  const input = wrap.querySelector('input')!, res = wrap.querySelector<HTMLElement>('.rsfres')!, addBtn = wrap.querySelector<HTMLButtonElement>('[data-addsel]')!;
  let found: import('../research/search').Found[] = [];
  const close = () => { wrap.remove(); document.removeEventListener('keydown', key, true); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', key, true);
  wrap.querySelector('[data-close]')!.addEventListener('click', close);
  wrap.addEventListener('pointerdown', e => { if (e.target === wrap) close(); });
  const have = new Set(data.sources.map(s => s.doi?.toLowerCase()).filter(Boolean));
  /* (one with no DOI: the same title and year) */
  const named = (x: { title?: string; year?: string | number }) => `${(x.title ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}|${x.year ?? ''}`, haveNamed = new Set(data.sources.map(named));
  const count = () => { const n = res.querySelectorAll('input:checked').length; addBtn.disabled = !n; addBtn.textContent = n ? tn(n, 'Add {n}', 'Add {n}') : t('Add'); };
  wrap.querySelector('form')!.addEventListener('submit', async e => {
    e.preventDefault(); const q = input.value.trim(); if (!q) return;
    res.innerHTML = `<p class="hint" role="status">${esc(t('Searching…'))}</p>`;
    const S = await import('../research/search');
    const r = await S.findPapers(q, data.sources.map(s => s.tag)).catch(() => ({ found: [], failed: ['Crossref', 'OpenAlex'] }));
    found = r.found;
    const most = Math.max(1, ...found.map(f => f.cited ?? 0));
    res.innerHTML = (r.failed.length === 2 ? `<p class="hint">${esc(t('Could not reach Crossref or OpenAlex. Check the connection and try again.'))}</p>` : '')
      + (found.length ? found.map((f, i) => { const known = f.ref.doi ? have.has(f.ref.doi.toLowerCase()) : haveNamed.has(named(f.ref)); return `<label class="rsfrow${known ? ' known' : ''}" role="listitem"><input type="checkbox" data-i="${i}"${known ? ' disabled' : ''}><span><b>${esc(f.ref.title)}</b><small>${esc([namesLine(f.ref.author), f.ref.year, f.ref.container].filter(Boolean).join(' · '))}</small></span>${f.cited !== undefined ? `<span class="rsfcite" title="${esc(tn(f.cited, 'Cited {n} time', 'Cited {n} times'))}"><span class="rsbar"><i style="width:${Math.max(4, (f.cited / most) * 100)}%"></i></span><small>${f.cited}</small></span>` : '<span></span>'}${known ? `<em>${esc(t('Already added'))}</em>` : ''}</label>`; }).join('')
      : r.failed.length < 2 ? `<p class="hint">${esc(t('Nothing found. Try other words.'))}</p>` : '');
    count();
  });
  res.addEventListener('change', count);
  addBtn.addEventListener('click', async () => {
    const picked = [...res.querySelectorAll<HTMLInputElement>('input:checked')].map(c => found[Number(c.dataset.i)]).filter(Boolean);
    const taken = new Set(data.sources.map(s => s.tag)), { refTag } = await import('../research/ref');
    let n = 0;
    for (const f of picked) { const tag = taken.has(f.ref.tag) ? refTag(f.ref, taken) : f.ref.tag; taken.add(tag); if (!await keepIt({ ...f.ref, tag, added: Date.now(), topics: topic ? [topic] : [], read: 'toread', ...(f.oa && !f.ref.url ? { url: f.oa } : {}) })) break; n++; }
    close(); if (n) toast(tn(n, '{n} source added.', '{n} sources added.'), 'ok'); await load();
  });
  input.focus();
}

/** A source's missing details (journal, volume, pages, the exact title and names) from its DOI, asked of Crossref. */
async function fillFromDoi() {
  const s = sel ? byTag(sel.tag) : undefined; if (!s?.doi) return;
  const S = await import('../research/search');
  let r: Awaited<ReturnType<typeof S.byDoi>> = null;
  try { r = await S.byDoi(s.doi, s.tag); } catch { toast(t('Could not reach Crossref. Check the connection and try again.'), 'bad'); return; }
  if (!r) { toast(t('Crossref does not know this DOI.'), 'bad'); return; }
  const { fillIn } = await import('../research/add'), got = r;
  if (!await changeIt(s.tag, x => takeDetails(x, fillIn(x, got)))) return;
  toast(t('Details filled in from the DOI.'), 'ok'); await load();
}
