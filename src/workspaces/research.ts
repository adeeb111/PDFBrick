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
import { sources, findings, saveSource, saveFinding, removeFinding, removeSource, fileOf, stateOf, shortName, namesLine, citeCounts, matchSources, findingId, type Source, type Finding, type Ev } from '../research/library';
import type { RefKind } from '../research/ref';

type Filter = 'all' | 'toread' | 'cited' | 'notes';
type Pane = 'sources' | 'findings' | 'evidence';
interface Clip { id: string; text: string; source: { name: string; page: number; fid?: string } }
interface Book { fid: string; pages: number; furthest: number }

let root: HTMLElement | null = null;
let topic = '', filter: Filter = 'all', q = '', pane: Pane = 'findings', reviewing = false;
let sel: { tag: string; finding?: string; ev?: number } | null = null;
let data: { sources: Source[]; findings: Finding[]; clips: Clip[]; books: Book[]; cited: Map<string, number> } = { sources: [], findings: [], clips: [], books: [], cited: new Map() };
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
const OK = '<path d="m5 12 5 5 9-10"/>', WARN = '<path d="M12 3 2 21h20z"/><path d="M12 10v4M12 17h.01"/>', PLUS = '<path d="M12 5v14M5 12h14"/>';
const kindName = (k?: RefKind) => ({ article: t('Paper'), conference: t('Conference paper'), book: t('Book'), chapter: t('Chapter'), report: t('Report'), standard: t('Standard'), thesis: t('Thesis'), web: t('Web page'), dataset: t('Data'), other: t('Document') })[k ?? 'other'];

/** Opens Research (from the start screen, a link, or a .bib file just added). */
export function openResearch(focus?: string) {
  if (focus) sel = { tag: focus };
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
  data = { sources: ss, findings: fs, clips, books, cited: citeCounts(htmls) };
  if (sel && !ss.some(s => s.tag === sel!.tag)) sel = null;
  draw();
}

const inTopic = <T extends { topics: string[] }>(x: T) => !topic || x.topics.includes(topic);
const topics = () => [...new Set([...data.sources, ...data.findings].flatMap(x => x.topics))].sort((a, b) => a.localeCompare(b));
const clipsOf = (s: Source) => data.clips.filter(c => (s.fid && c.source.fid === s.fid) || (!!s.file && c.source.name === s.file));
const progress = (s: Source) => { const b = s.fid ? data.books.find(x => x.fid === s.fid) : undefined; return b && b.pages ? Math.min(1, (b.furthest + 1) / b.pages) : s.read === 'read' ? 1 : 0; };
const byTag = (tag: string) => data.sources.find(s => s.tag === tag);

function draw() {
  if (!root?.isConnected) return;
  const r = root.querySelector<HTMLElement>('.rs')!;
  r.dataset.pane = pane;
  root.querySelectorAll<HTMLElement>('.rstabs [data-pane]').forEach(b => b.setAttribute('aria-current', String(b.dataset.pane === pane)));
  drawHead(); drawSources(); drawFindings(); drawEvidence();
}

function drawHead() {
  const ss = data.sources.filter(inTopic), fs = data.findings.filter(inTopic);
  const h = root!.querySelector<HTMLElement>('.rshead')!;
  h.innerHTML = `<label class="rstopic"><span class="sr-hide">${esc(t('Topic'))}</span><select data-topic aria-label="${esc(t('Topic'))}"><option value="">${esc(t('All research'))}</option>${topics().map(x => `<option${x === topic ? ' selected' : ''}>${esc(x)}</option>`).join('')}<option value="\u0000new">${esc(t('New topic…'))}</option></select></label>
    <span class="rscount">${esc(tn(ss.length, '{n} source', '{n} sources'))} · ${esc(tn(fs.length, '{n} finding', '{n} findings'))}</span>
    <span class="spacer"></span>
    <label class="rsstyle"><span class="sr-hide">${esc(t('Citation style'))}</span><select data-style aria-label="${esc(t('Citation style'))}">${STYLES.map(s => `<option value="${s.id}"${s.id === style() ? ' selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label>
    <button class="secondary press rsadd" data-act="add">${I(PLUS)}${esc(t('Add'))}</button>
    <button class="primary press" data-act="write">${I('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>')}${esc(t('Write with sources'))}</button>`;
}

function drawSources() {
  const host = root!.querySelector<HTMLElement>('.rssrc')!;
  let list = matchSources(data.sources.filter(inTopic), q);
  if (filter === 'toread') list = list.filter(s => progress(s) < 1 && s.read !== 'read');
  if (filter === 'cited') list = list.filter(s => (data.cited.get(s.tag) ?? 0) > 0 || data.findings.some(f => f.ev.some(e => e.ref === s.tag)));
  if (filter === 'notes') list = list.filter(s => clipsOf(s).length > 0);
  list.sort((a, b) => b.added - a.added);
  const chip = (id: Filter, label: string) => `<button class="press" data-filter="${id}" aria-pressed="${filter === id}">${esc(label)}</button>`;
  const keep = host.querySelector<HTMLInputElement>('[data-q]') === document.activeElement;
  host.innerHTML = `<h2>${esc(t('Sources'))}${hintBtn(t('Papers, books, standards and web pages this work rests on. Add PDFs, a .bib or .ris file, or paste DOIs.'), t('Sources'))}</h2>
    <label class="rssearch">${I('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>')}<input type="search" data-q value="${esc(q)}" placeholder="${esc(t('Find a source'))}" aria-label="${esc(t('Find a source'))}"></label>
    <div class="rschips" role="group" aria-label="${esc(t('Show'))}">${chip('all', t('All'))}${chip('toread', t('To read'))}${chip('cited', t('Used'))}${chip('notes', t('Passages'))}</div>
    <div class="rslist" role="list">${list.map(s => {
      const n = (data.cited.get(s.tag) ?? 0), p = progress(s), meta = [namesLine(s.author), s.year, kindName(s.kind), s.number].filter(Boolean).join(' · ');
      return `<button class="rssrow press${sel?.tag === s.tag && !sel.finding ? ' on' : ''}" role="listitem" data-src="${esc(s.tag)}">
        <span class="rsic">${I(KIND_ICON[s.kind ?? 'other'])}</span><b>${esc(s.title)}</b>${n ? `<span class="rsn" title="${esc(tn(n, 'Cited {n} time in open documents', 'Cited {n} times in open documents'))}">${n}×</span>` : '<span></span>'}
        <small>${esc(meta)}</small>${s.check?.length ? `<span class="rschk" title="${esc(t('Some details were read from the page: check them'))}">${I(WARN)}</span>` : ''}
        <span class="rsbar" role="img" aria-label="${esc(t('{n}% read', { n: Math.round(p * 100) }))}"><i style="width:${Math.round(p * 100)}%"></i></span></button>`;
    }).join('') || `<p class="hint rsempty">${esc(q || filter !== 'all' ? t('No source matches.') : t('No sources yet. Add PDFs, a .bib or .ris file, or paste DOIs.'))}</p>`}</div>`;
  if (keep) { const i = host.querySelector<HTMLInputElement>('[data-q]')!; i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}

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
  host.innerHTML = `<div class="rstop"><h2>${esc(reviewing ? t('Findings that disagree') : t('Findings'))}${hintBtn(t('One sentence each: what the sources show. Each one lists the sources that back it, and any that say otherwise.'), t('Findings'))}</h2>${reviewing ? `<button class="secondary press" data-act="allfind">${esc(t('All findings'))}</button>` : ''}</div>
    ${!reviewing && disagree.length ? `<div class="rsalert" role="status">${I(WARN)}<span>${esc(tn(disagree.length, '{n} finding has sources that disagree', '{n} findings have sources that disagree'))}</span><button class="press" data-act="review">${esc(t('Review'))}</button></div>` : ''}
    ${reviewing ? '' : `<form class="rsnew" data-newfind><input data-newtext placeholder="${esc(t('Write a finding, then press Enter'))}" aria-label="${esc(t('New finding'))}" maxlength="1000"><button class="secondary press" type="submit">${esc(t('Add'))}</button></form>`}
    <div class="rsfinds">${shown.map(f => {
      const st = stateOf(f);
      return `<article class="rscard ${st}" data-find="${f.id}">
        <p class="rsclaim">${esc(f.text)}</p>
        <div class="rsevs">${f.ev.map((e, i) => chip(f, e, i)).join('')}<button class="rspill ${f.ev.length ? 'more' : 'need'} press" data-addev="${f.id}">${I(PLUS)}${esc(f.ev.length ? t('Source') : t('Needs a source'))}</button></div>
        <div class="rsfoot">${st === 'disagree' ? `<button class="press" data-settle="${f.id}">${I(OK)}${esc(t('Settled'))}</button>` : ''}<span class="spacer"></span><button class="iconbtn press" data-editfind="${f.id}" aria-label="${esc(t('Edit'))}">${I('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>')}</button><button class="iconbtn press" data-delfind="${f.id}" aria-label="${esc(t('Delete'))}">${I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')}</button></div>
      </article>`;
    }).join('') || (reviewing ? '' : `<p class="hint rsempty">${esc(t('No findings yet. Write what a source shows, then link the source and the page.'))}</p>`)}</div>
    ${fs.length ? `<p class="rslegend"><span><i class="ok"></i>${esc(t('Backed by a source'))}</span><span><i class="disagree"></i>${esc(t('Sources disagree'))}</span><span><i class="needs"></i>${esc(t('Needs a source'))}</span></p>` : ''}`;
}

function drawEvidence() {
  const host = root!.querySelector<HTMLElement>('.rsev')!;
  const s = sel ? byTag(sel.tag) : undefined;
  if (!s) { host.innerHTML = `<h2>${esc(t('Evidence'))}${hintBtn(t('The exact passage a finding rests on, and the source it is from.'), t('Evidence'))}</h2><p class="hint rsempty">${esc(t('Choose a source or a source on a finding to see it here.'))}</p>`; return; }
  const f = sel?.finding ? data.findings.find(x => x.id === sel!.finding) : undefined, e = f && sel?.ev !== undefined ? f.ev[sel.ev] : undefined;
  const clips = clipsOf(s), focus = e?.clip ? clips.find(c => c.id === e.clip) : undefined;
  const quote = focus?.text ?? e?.quote;
  const ctx = styleCtx(style(), data.sources);
  const row = (k: string, label: string, v?: string) => (v ? `<dt>${esc(label)}</dt><dd>${esc(v)}${s.check?.includes(k) ? `<span class="rsguess">${esc(t('check'))}</span>` : ''}</dd>` : '');
  host.innerHTML = `<h2>${esc(t('Evidence'))}${hintBtn(t('The exact passage a finding rests on, and the source it is from.'), t('Evidence'))}</h2>
    ${quote ? `<figure class="rspage"><figcaption>${esc(focus ? t('p. {n}', { n: focus.source.page + 1 }) : e?.at ? t('p. {n}', { n: e.at }) : '')}</figcaption><blockquote><mark>${esc(quote)}</mark></blockquote></figure>` : ''}
    ${e ? `<label class="rsagainst"><input type="checkbox" data-against${e.against ? ' checked' : ''}> ${esc(t('This source says otherwise'))}</label>` : ''}
    <dl class="rsmeta">${row('title', t('Title'), s.title)}${row('author', t('Authors'), s.author)}${row('year', t('Year'), s.year)}${row('container', t('In'), [s.container, s.volume && `${s.volume}${s.issue ? `(${s.issue})` : ''}`, s.pages].filter(Boolean).join(', '))}${row('publisher', t('Publisher'), s.publisher)}${row('number', t('Number'), s.number)}${row('doi', 'DOI', s.doi)}${row('url', t('Link'), s.url)}
      <dt>${esc(t('Cite as'))}</dt><dd>${esc(cite(ctx, [{ tag: s.tag, ...(e?.at ? { at: e.at } : {}) }]))}</dd></dl>
    ${clips.length ? `<h3>${esc(tn(clips.length, '{n} passage', '{n} passages'))}</h3><ul class="rsclips">${clips.slice(0, 50).map(c => `<li><button class="press" data-clip="${esc(c.id)}"><small>${esc(t('p. {n}', { n: c.source.page + 1 }))}</small>${esc(c.text.length > 180 ? `${c.text.slice(0, 180)}…` : c.text)}</button></li>`).join('')}</ul>` : `<p class="hint">${esc(s.fid ? t('Passages you collect while reading this source show here.') : t('Add the PDF to collect passages from it.'))}</p>`}
    <div class="rsact">${s.fid ? `<button class="secondary press" data-act="openpdf">${I(KIND_ICON.book)}${esc(t('Open at page'))}</button>` : ''}<button class="secondary press" data-act="editsrc">${I('<path d="m4 20 4-1L19 8a2.1 2.1 0 0 0-3-3L5 16z"/>')}${esc(s.check?.length ? t('Check details') : t('Edit details'))}</button>${e ? `<button class="secondary press" data-act="dropev">${esc(t('Remove from finding'))}</button>` : `<button class="iconbtn press" data-act="delsrc" aria-label="${esc(t('Remove source'))}">${I('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')}</button>`}</div>`;
}

/* ---------------------------------------------------------------- actions */
function onInput(e: Event) {
  const el = e.target as HTMLElement;
  if (el.matches('[data-q]')) { q = (el as HTMLInputElement).value; drawSources(); }
}
async function onChange(e: Event) {
  const el = e.target as HTMLElement;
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
  if (d.src) { sel = { tag: d.src }; if (matchMedia('(max-width: 760px)').matches) pane = 'evidence'; draw(); return; }
  if (d.ev) { const [id, i] = d.ev.split(':'); const f = data.findings.find(x => x.id === id), ev = f?.ev[Number(i)]; if (ev) { sel = { tag: ev.ref, finding: id, ev: Number(i) }; if (matchMedia('(max-width: 760px)').matches) pane = 'evidence'; draw(); } return; }
  if (d.addev) { await addEvidence(d.addev); return; }
  if (d.settle) { const f = data.findings.find(x => x.id === d.settle); if (f) { await saveFinding({ ...f, settled: true }); await load(); } return; }
  if (d.editfind) { await editFinding(d.editfind); return; }
  if (d.delfind) { await deleteFinding(d.delfind); return; }
  if (d.clip) { await clipToFinding(d.clip); return; }
  switch (d.act) {
    case 'add': await addMenu(el); return;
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
async function addMenu(near: HTMLElement) {
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Add sources'), [
    { k: 'select', id: 'how', label: t('From'), value: 'pdf', options: [['pdf', t('PDF files')], ['refs', t('A reference file (.bib, .ris, Zotero or Mendeley .json)')], ['paste', t('Pasted text: a reference list or DOIs')]] },
    { k: 'area', id: 'text', label: t('Paste here (for pasted text)'), value: '', rows: 5, raw: true },
  ], t('Add'), topic ? t('They go into {topic}.', { topic }) : '');
  void near;
  if (!v) return;
  const A = await import('../research/add');
  if (v.how === 'paste') {
    const text = String(v.text ?? ''); if (!text.trim()) { toast(t('Paste a reference list or DOIs first.')); return; }
    const r = await A.addText(text, topic || undefined);
    toast(r.added.length ? tn(r.added.length, '{n} source added.', '{n} sources added.') + (r.same ? ` ${tn(r.same, '{n} was already here.', '{n} were already here.')}` : '') : r.same ? tn(r.same, '{n} was already here.', '{n} were already here.') : t('No references or DOIs found in that text.'), r.added.length ? 'ok' : undefined);
    if (r.added[0]) sel = { tag: r.added[0].tag };
    await load(); return;
  }
  const { pickWith } = await import('../app/dom');
  const files = await pickWith(v.how === 'pdf' ? 'application/pdf,.pdf' : '.bib,.ris,.json,.txt', true);
  await addFiles(files);
}
/** Files into Research: PDFs become sources with their details read, reference files add their references. */
export async function addFiles(files: { name: string; bytes: Uint8Array }[]) {
  if (!files.length) return;
  const A = await import('../research/add'), { decodeText } = await import('../formats/registry');
  let added = 0, same = 0, toCheck = 0, last = '';
  for (const f of files.slice(0, 200)) {
    if (/\.pdf$/i.test(f.name) || (f.bytes[0] === 0x25 && f.bytes[1] === 0x50)) {
      const r = await A.addPdf(f, topic || undefined).catch(() => null);
      if (!r) continue;
      if (r.known) same++; else { added++; last = r.source.tag; if (r.source.check?.length) toCheck++; }
    } else {
      const r = await A.addText(decodeText(f.bytes), topic || undefined);
      added += r.added.length; same += r.same; if (r.added[0]) last = r.added[0].tag;
    }
  }
  toast([added ? tn(added, '{n} source added.', '{n} sources added.') : t('Nothing new added.'), same ? tn(same, '{n} was already here.', '{n} were already here.') : '', toCheck ? tn(toCheck, 'Check the details of {n}: they were read from the page.', 'Check the details of {n}: they were read from the page.') : ''].filter(Boolean).join(' '), added ? 'ok' : undefined);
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
    { k: 'text', id: 'publisher', label: t('Publisher'), value: s.publisher ?? '', raw: true },
    { k: 'text', id: 'number', label: t('Number (report, standard, RFC)'), value: s.number ?? '', raw: true },
    { k: 'text', id: 'doi', label: 'DOI', value: s.doi ?? '', raw: true },
    { k: 'text', id: 'url', label: t('Link'), value: s.url ?? '', raw: true },
    { k: 'text', id: 'topics', label: t('Topics (comma between)'), value: s.topics.join(', '), raw: true },
  ], t('Save'));
  if (!v) return;
  const { cleanRef } = await import('../research/ref');
  const put = (k: string) => String(v[k] ?? '').trim();
  const next = cleanRef({ ...s, kind: v.kind, title: put('title'), author: put('author'), year: put('year'), container: put('container'), volume: put('volume'), issue: put('issue'), pages: put('pages'), publisher: put('publisher'), number: put('number'), doi: put('doi'), url: put('url') });
  if (!next) { toast(t('Give the source a title or an author.')); return; }
  const out: Source = { ...s, ...next, topics: put('topics').split(',').map(x => x.trim()).filter(Boolean).slice(0, 20) };
  for (const k of ['container', 'volume', 'issue', 'pages', 'publisher', 'number', 'doi', 'url'] as const) if (!put(k)) delete out[k];
  delete out.check;
  await saveSource(out); await load();
}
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
  else { toast(t('The PDF is not kept here. Add it again to open it.')); return; }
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
