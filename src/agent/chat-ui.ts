// Ask PDFBrick, the window: a thread of messages like a phone's, your messages on the right and PDFBrick's on the left.
// Answers carry the file and page they came from (press one to open it there); a request to do something comes back
// as a flow card with Run and Change it; what is not in your files is said plainly.
import { esc, toast } from '../app/dom';
import { en, enN } from './en';
import { hint, localModel } from './agent';
import { respond, thread, keep, clearThread, type Msg, type Reply, type Cite } from './chat';
import type { Doc } from './find';
import type { Kind } from '../bricks/types';
import type { Here } from './here';

/** Files attached to a message, kept while the window is open (the thread keeps only their names). */
const given = new Map<string, { name: string; bytes: Uint8Array }[]>();

async function indexDocs(): Promise<Doc[]> {
  if (!('__TAURI_INTERNALS__' in window)) return [];
  const { indexed } = await import('../search/folders');
  return (await indexed()).map(e => ({ path: e.path, name: e.name, modified: e.modified, units: e.units }));
}

const whereSay = async (c: Cite) => { const { whereLabel } = await import('../search/extract'); return c.where === 'File name' ? '' : whereLabel(c.where); };

async function chip(c: Cite): Promise<string> {
  const w = await whereSay(c);
  /* a pack: a tool opens its Learn card; the rest (guides, Linux commands) only say where the answer came from */
  if (c.path.startsWith('pack:')) {
    const tool = /^pack:tool:(.+)$/.exec(c.path)?.[1];
    const inner = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z"/></svg>${esc(c.name)}${w && w !== c.name.split(' · ').pop() ? ` · ${esc(w)}` : ''}`;
    return tool ? `<button class="chatcite press" data-learn="${esc(tool)}">${inner}</button>` : `<span class="chatcite">${inner}</span>`;
  }
  if (c.path.startsWith('open:')) return `<button class="chatcite press" data-gopage="${c.page ?? 1}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>${esc(en('This file'))} · ${esc(w)}</button>`;
  const warn = c.hidden ? `<span class="chatwarn">${esc(c.hidden === 'aimed' ? en('words for AI tools') : c.hidden === 'white' ? en('white text on page') : en('hidden text on page'))}</span>` : '';
  return `<button class="chatcite press" data-open="${esc(c.path)}" data-page="${c.page ?? ''}" data-quote="${esc(c.quote ?? '')}" data-ver="${c.ver ?? ''}" ${c.path ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>${esc(c.name)}${w ? ` · ${esc(w)}` : ''}${warn}</button>`;
}
/** The facts line in the chosen language: its first part is the kind of document. */
function factsSay(f: string): string {
  const [k, ...rest] = f.split(' · ');
  const kind: Record<string, string> = { Invoice: en('Invoice'), Receipt: en('Receipt'), Quote: en('Quote'), Contract: en('Contract'), CV: en('CV'), Statement: en('Statement'), Report: en('Report'), Form: en('Form'), Letter: en('Letter'), Slides: en('Slides'), Spreadsheet: en('Spreadsheet'), Document: en('Document') };
  return [kind[k] ?? k, ...rest].join(' · ');
}
const row = async (c: Cite, right = '') => `<div class="chatrow">${await chip(c)}${c.facts ? `<small>${esc(factsSay(c.facts))}</small>` : ''}${right ? `<b>${esc(right)}</b>` : ''}</div>`;

/** What PDFBrick says, in the chosen language (the replies are made in English in chat.ts, which tests read). */
function say(s: string): string {
  switch (s) {
    case 'Hi. Ask me about your files, or tell me what to do with them.': return en('Hi. Ask me about your files, or tell me what to do with them.');
    case 'Ask about your files and I answer with the file and page. I also know PDFBrick\'s tools, PDF and Office files, and Linux commands, and I do sums ("15% of 4,820"). Say what to do ("combine the March invoices into one sheet") and I make a flow to check and run. If I don\'t know, I say so.': return en('Ask about your files and I answer with the file and page. I also know PDFBrick\'s tools, PDF and Office files, and Linux commands, and I do sums ("15% of 4,820"). Say what to do ("combine the March invoices into one sheet") and I make a flow to check and run. If I don\'t know, I say so.');
    case 'No folders are indexed yet. Add the folders with your files, then ask again.': return en('No folders are indexed yet. Add the folders with your files, then ask again.');
    case 'I couldn\'t find that in your files.': return en('I couldn\'t find that in your files.');
    case 'No file in your indexed folders fits that.': return en('No file in your indexed folders fits that.');
    case 'No file in your indexed folders fits that. Attach the files with +.': return en('No file in your indexed folders fits that. Attach the files with +.');
    case 'Which files? Attach them with +, or name them (for example "the March invoices").': return en('Which files? Attach them with +, or name them (for example "the March invoices").');
    case 'The model found no answer; these are the closest lines in your files.': return en('The model found no answer; these are the closest lines in your files.');
    case 'The model\'s answer did not match your files, so the lines from the files are shown instead.': return en('The model\'s answer did not match your files, so the lines from the files are shown instead.');
    case 'I couldn\'t find that part of this file.': return en('I couldn\'t find that part of this file.');
    case 'There is no text to sum up there. If the pages are scans, make them searchable (OCR) first.': return en('There is no text to sum up there. If the pages are scans, make them searchable (OCR) first.');
    case 'Some of the matching text is hidden on its page or written for AI tools, so it was kept from the model.': return en('Some of the matching text is hidden on its page or written for AI tools, so it was kept from the model.');
    default: return s;
  }
}

/** The state of an answer, said in words with an icon (never by colour alone). */
const STATE: Record<string, [string, string]> = {
  verified: [en('Verified'), '<path d="M20 7 10 17l-5-5"/>'],
  inferred: [en('Inferred'), '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'],
  contradictory: [en('Your files disagree'), '<path d="M8 4v16M16 4v16M4 8h4M16 16h4"/>'],
  none: [en('Not in your files'), '<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>'],
};
const badge = (k: string) => { const [label, icon] = STATE[k]; return `<span class="evstate ev-${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${esc(label)}</span>`; };
const checks = (l: { label: string; ok: boolean }[]) => `<ul class="evchecks" aria-label="${esc(en('Verification'))}">${l.map(c => `<li class="${c.ok ? 'ok' : 'warn'}"><svg viewBox="0 0 24 24" aria-hidden="true">${c.ok ? '<path d="M20 7 10 17l-5-5"/>' : '<path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/>'}</svg>${esc(en(c.label))}</li>`).join('')}</ul>`;
const money = (cur: string, v: number) => `${v < 0 ? '−' : ''}${cur}${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

async function body(m: Msg): Promise<string> {
  if (m.who === 'me') return `${esc(m.text ?? '')}${m.files?.length ? `<small class="chatatt">${esc(enN(m.files.length, '{n} file attached', '{n} files attached'))}</small>` : ''}`;
  const r = m.reply as Reply;
  if (r.kind === 'say') return esc(say(r.text));
  if (r.kind === 'multi') return (await Promise.all(r.parts.map(async x => `<div class="chatpart"><b class="chattitle">${esc(x.q)}</b>${await body({ id: m.id, who: 'pb', at: m.at, reply: x.reply })}</div>`))).join('');
  if (r.kind === 'compare') {
    const { left: L, right: R, changes, currency } = r.cmp, max = Math.max(L.total, R.total) || 1, diff = Math.round((L.total - R.total) * 100) / 100;
    const bar = (x: typeof L) => `<div class="askcmp-row"><span class="askcmp-label">${esc(x.label)}</span><span class="askcmp-bar" role="img" aria-label="${esc(money(x.currency, x.total))}"><i style="width:${Math.max(2, Math.round((x.total / max) * 100))}%"></i></span><b>${esc(money(x.currency, x.total))}</b><small>${esc(enN(x.files.length, '{n} file', '{n} files'))}</small></div>`;
    const cmax = Math.max(1, ...changes.map(c => Math.abs(c.delta)));
    return `${badge('verified')}<div class="askcmp-head">${esc(diff === 0 ? en('No change') : diff > 0 ? en('Up {d}', { d: money(currency, diff) }) : en('Down {d}', { d: money(currency, -diff) }))}<small>${esc(en('{a} against {b}', { a: L.label, b: R.label }))}</small></div>
      <div class="askcmp">${bar(L)}${bar(R)}</div>
      ${changes.length ? `<small class="chatmeta">${esc(en('Most of the change'))}</small><ul class="askcmp-changes">${changes.map(c => `<li><span>${esc(c.name)}</span><span class="askcmp-delta" role="img" aria-label="${esc(money(currency, c.delta))}"><i class="${c.delta < 0 ? 'down' : ''}" style="width:${Math.max(4, Math.round((Math.abs(c.delta) / cmax) * 100))}%"></i></span><b>${esc(`${c.delta > 0 ? '+' : ''}${money(currency, c.delta)}`)}</b></li>`).join('')}</ul>` : ''}
      <details class="chatwhy"><summary>${esc(en('Evidence: {n} files', { n: L.files.length + R.files.length }))}</summary><div class="chatrows">${(await Promise.all([...L.files, ...R.files].slice(0, 30).map(f => row(f, f.amount)))).join('')}</div></details>
      ${checks([{ label: 'Totals added up by PDFBrick, not a model', ok: true }, { label: 'Every amount opens at its page', ok: true }, ...(L.without + R.without ? [{ label: `${L.without + R.without} file(s) without a readable total left out`, ok: false }] : [])])}`;
  }
  if (r.kind === 'none') return `${r.text.startsWith('I couldn') && !r.text.includes('sum') ? badge('none') : ''}${esc(say(r.text))}${r.addFolders && '__TAURI_INTERNALS__' in window ? `<div class="chatbtns"><button class="secondary press" data-folders>${esc(en('Add folders…'))}</button></div>` : ''}`;
  if (r.kind === 'calc') return `<div class="chattext chatcalc"><span>${esc(r.formula.replace(/^=/, ''))}</span> = <b>${esc(r.result)}</b></div><small class="chatmeta">${esc(en('Worked out like a Sheets formula'))}</small>`;
  if (r.kind === 'files') return `${esc(enN(r.files.length, 'Found {n} file.', 'Found {n} files.'))}${r.files.some(f => f.facts) ? `<div class="chatrows">${(await Promise.all(r.files.map(f => row(f)))).join('')}</div>` : `<div class="chatcites">${(await Promise.all(r.files.map(chip))).join('')}</div>`}`;
  if (r.kind === 'about') {
    const line = (icon: string, title: string, text: string) => `<li><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><div><b>${esc(title)}</b><span>${esc(text)}</span></div></li>`;
    return `<div class="chattext">${esc(en('I run entirely on this computer. Nothing you ask or open is sent anywhere.'))}</div><ul class="chatabout">
      ${line('<path d="M4 6h16M4 12h10M4 18h7"/>', en('Reading what you ask'), en('Rules and a spelling check work out what you want: a question, files to find, or something to do. Your own words ("PO means purchase order") are added from Memory.'))}
      ${line('<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>', en('Finding the answer'), en('I search your indexed folders, the open file and my built-in guides (PDFBrick\'s tools, how PDF and Office files work, Linux commands). A small table of word meanings shipped with PDFBrick (Model2Vec) finds lines that say the same thing in other words.'))}
      ${line('<path d="M4 5h16v14H4zM8 9h8M8 13h5"/>', en('Answering'), en('Without a model I do not write freely: I show the best lines from the files, each with its file and page, and say plainly when nothing fits.'))}
      ${line('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M8 15h2M12 15h2"/>', en('Sums and tasks'), en('Sums are worked out by the Sheets formula engine, never guessed. Tasks become brick flows you check before anything runs.'))}
      ${line('<path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2"/><circle cx="12" cy="12" r="3"/>', en('A model on this PC (optional)'), en('If you set one up in Settings ▸ Intelligence, it writes answers in its own words. Every number and quote it writes is checked against your files; an answer that fails the check is not shown.'))}
    </ul><div class="chatstate"><span class="${r.model ? 'on' : ''}">${esc(r.model ? en('Model on this PC: on') : en('Model on this PC: off'))}</span><span class="${r.meaning ? 'on' : ''}">${esc(r.meaning ? en('Meaning search: on') : en('Meaning search: words only'))}</span></div>`;
  }
  if (r.kind === 'hits') return `${esc(enN(r.total, 'Found “{q}” once in this file.', 'Found “{q}” {n} times in this file.', { q: r.query }))}<ul class="chathits">${r.hits.map(h => `<li><button class="chathit press" data-hit="${h.k}"><span class="chatpage">${esc(en('p. {n}', { n: h.page + 1 }))}</span><span>${esc(h.before)}<mark>${esc(h.match)}</mark>${esc(h.after)}</span></button></li>`).join('')}</ul>${r.total > r.hits.length ? `<small class="chatmeta">${esc(en('The rest are in the reading bar\'s Find.'))}</small>` : ''}`;
  if (r.kind === 'tools') return `${esc(en('These tools fit:'))}<div class="chatrows">${r.tools.map(x => `<button class="sugg-item press" data-tool="${esc(x.id)}"><b>${esc(x.label)}</b><br><small>${esc(x.about)}</small></button>`).join('')}</div>`;
  if (r.kind === 'went') return `${esc(en('Opened {part}, page {page}.', { part: r.title, page: r.page }))}`;
  if (r.kind === 'summary') return `<b class="chattitle">${esc(r.title)}</b><ul class="chatsum">${r.lines.map(l => `<li><span>${esc(l.text)}</span><button class="chatpage press" data-gopage="${l.page}" aria-label="${esc(en('Go to page {n}', { n: l.page }))}">${esc(en('p. {n}', { n: l.page }))}</button></li>`).join('')}</ul><small class="chatmeta">${esc(r.from === 'model' ? en('Written by the model on this PC, checked against the file') : en('The file\'s own sentences'))}</small>`;
  if (r.kind === 'taught') return esc(r.ok ? en('Got it: {term} means {means}.', { term: r.term, means: r.means }) : en('The glossary is full. Remove a word in Memory first.'));
  if (r.kind === 'sum') {
    return `<div class="chattext"><b>${esc(r.totals.map(([c, v]) => `${c}${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`).join(' + '))}</b> ${esc(enN(r.rows.length, 'from {n} file', 'from {n} files'))}</div>
      <div class="chatrows">${(await Promise.all(r.rows.map(x => row(x, x.amount)))).join('')}</div>
      ${r.without.length ? `<small class="chatmeta">${esc(en('No total found in: {files}', { files: r.without.map(w => w.name).join(', ') }))}</small>` : ''}
      <small class="chatmeta">${esc(en('Added up by PDFBrick from each file\'s total'))}</small>`;
  }
  if (r.kind === 'answer') {
    return `${r.state ? badge(r.state) : ''}<div class="chattext">${esc(r.text).replace(/\n/g, '<br>')}</div>
      <div class="chatcites">${(await Promise.all(r.cites.map(chip))).join('')}</div>
      ${r.fixed.length ? `<small class="chatmeta">${esc(en('Read as: {words}', { words: r.fixed.map(f => `${f[0]} → ${f[1]}`).join(', ') }))}</small>` : ''}
      ${r.note ? `<small class="chatmeta">${esc(say(r.note))}</small>` : ''}
      ${r.checks ? checks(r.checks) : ''}
      <div class="chatfoot"><small class="chatmeta">${esc(r.from === 'model' ? en('Written by the model on this PC, checked against your files') : en('Lines from your files'))}</small><button class="iconbtn press chatpin" data-pin="${m.id}" aria-label="${esc(en('Pin this answer'))}" title="${esc(en('Pin this answer'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/></svg></button></div>`;
  }
  /* a flow card */
  const U = await import('../workflow/bricks-ui');
  const n = r.attached ? (given.get(m.id)?.length ?? 0) : r.files.length, lost = r.attached && !given.has(m.id);
  return `${r.steps.length ? esc(n ? enN(n, 'Here\'s the plan for {n} file:', 'Here\'s the plan for {n} files:') : en('Here\'s the plan:')) : esc(en('I didn\'t understand what to do. Try a few words like "combine into one PDF".'))}
    ${r.steps.length ? `<div class="chatcard"><ol>${r.steps.map(s => `<li>${esc(U.stepLabel(s))} <small>${esc(U.stepSummary(s))}</small></li>`).join('')}</ol>
      ${!r.attached && r.files.length ? `<small class="chatfiles">${esc(r.files.slice(0, 3).map(f => f.name).join(', '))}${r.files.length > 3 ? ` ${esc(enN(r.files.length - 3, 'and {n} more', 'and {n} more'))}` : ''}</small>` : ''}
      ${lost ? `<small class="chatmeta">${esc(en('Attach the files again to run this.'))}</small>` : ''}
      <div class="chatbtns"><button class="primary press" data-run="${m.id}" ${n && !lost ? '' : 'disabled'}>${esc(en('Run'))}</button><button class="secondary press" data-change="${m.id}">${esc(en('Change it'))}</button></div></div>` : ''}
    ${r.fixed.length ? `<small class="chatmeta">${esc(en('Read as: {words}', { words: r.fixed.map(f => `${f[0]} → ${f[1]}`).join(', ') }))}</small>` : ''}
    ${r.questions.map(q => `<p class="chatq">${esc(say(q))}</p>`).join('')}`;
}

/** Opens the file at the page, with the cited line marked (found with Find in this file). */
async function openAt(path: string, page?: number, quote?: string, ver?: number) {
  const { openIndexed, indexed } = await import('../search/folders');
  /* the file changed since the answer: the page or line may have moved */
  if (ver) { const now = (await indexed()).find(e => e.path === path)?.modified; if (now && now !== ver) toast(en('This file has changed since this answer. The cited line may have moved: ask again to be sure.')); }
  await openIndexed(path, page);
  if (!quote || !/\.pdf$/i.test(path)) return;
  const [{ state, refresh }, S] = await Promise.all([import('../app/state'), import('../search/search')]);
  if (!state.activeDoc) return;
  /* the first words of the line are enough to find it, and short enough not to break across lines */
  const words = quote.replace(/\s+/g, ' ').trim().split(' ').slice(0, 7).join(' ');
  Object.assign(state.search, { query: words, matchCase: false, wholeWord: false, regex: false, scope: state.activeDoc });
  refresh('search');
  await S.runSearch();
  const k = state.search.hits.findIndex(h => h.docId === state.activeDoc && (page === undefined || h.page === page - 1));
  S.gotoHit(k >= 0 ? k : 0);
}

const pageCache: { key: string; texts: Map<number, string> } = { key: '', texts: new Map() };
/** The file open now, for "go to chapter 2" and "summarize this chapter": a PDF (or a book) in the reader. */
async function hereNow(): Promise<(Here & { current: number }) | undefined> {
  const [{ state, controller, renderer, refresh }] = await Promise.all([import('../app/state')]);
  const id = state.activeDoc;
  if (!id || state.atStart) return undefined;
  const doc = controller.list().find(d => d.id === id), rev = controller.current(id);
  if (!doc || !rev) return undefined;
  /* page text is read once for each version of the file */
  const key = `${id}:${rev.id}`;
  if (pageCache.key !== key) { pageCache.key = key; pageCache.texts = new Map(); }
  const texts = pageCache.texts;
  const { pageTextRead } = await import('../text/page-text');
  return {
    name: doc.name, pages: rev.pageCount, current: state.currentPage,
    outline: async () => (await import('../tools/_bookmarks')).readMarks(renderer, rev.bytes),
    text: async p => { let x = texts.get(p); if (x === undefined) { x = await pageTextRead(id, p); texts.set(p, x); } return x; },
    go: p => {
      state.currentPage = Math.min(p, rev.pageCount - 1); state.workspace = 'home';
      refresh('chrome', 'workspace', 'doc', 'status');
      setTimeout(() => void import('../workspaces/home').then(m => m.scrollToPage(state.currentPage)), 200);
    },
  };
}

/** Find in the open file, as the reading bar's Find does: the hits are marked on the pages. */
async function findHere(q: string) {
  const [{ state, refresh }, S] = await Promise.all([import('../app/state'), import('../search/search')]);
  if (!state.activeDoc) return [];
  Object.assign(state.search, { query: q, matchCase: false, wholeWord: false, regex: false, scope: state.activeDoc });
  refresh('search');
  await S.runSearch();
  return state.search.hits.map((h, k) => ({ k, page: h.page, before: h.before.slice(-50), match: h.match, after: h.after.slice(0, 70) }));
}
/** Tools whose names fit, as the search box finds them. */
function toolsFor(q: string) {
  if (!toolList) return [];
  return toolList.findTools(q).map(x => ({ id: x.id, label: x.label, about: ((toolAbout as Record<string, string>)[x.id] ?? '').slice(0, 140) }));
}
let toolList: typeof import('../tools/registry'), toolAbout: Record<string, string>;
void Promise.all([import('../tools/registry'), import('../tools/about')]).then(([r, a]) => { toolList = r; toolAbout = a.ABOUT; }).catch(() => {});

/** What makes sense to ask now: about the open file (sum it up, its chapters), then the app's own suggestions for
 *  what you are doing (OCR for a scan, a test that fails). Worked out each time the panel opens. */
async function startersNow(here?: Here & { current: number }): Promise<{ say?: string; label: string; run?: (a: HTMLElement) => unknown }[]> {
  const out: { say?: string; label: string; run?: (a: HTMLElement) => unknown }[] = [];
  if (here) {
    const { chapters } = await import('./here');
    const list = await chapters(here).catch(() => []);
    out.push({ say: 'summarize this file', label: en('Summarize this file') });
    if (list.length >= 2) { out.push({ say: 'summarize this chapter', label: en('Summarize this chapter') }); out.push({ say: 'go to the next chapter', label: en('Go to the next chapter') }); }
    else out.push({ say: 'summarize this page', label: en('Summarize this page') });
  }
  try {
    const { collect } = await import('../onboard/suggest');
    for (const sg of (await collect()).slice(0, here ? 3 : 5)) out.push({ label: sg.label, run: sg.run });
  } catch { /* no suggestions here */ }
  if (!here) out.push({ say: 'what can you do', label: en('What can you do?') });
  return out;
}

/** The replies that state facts end with the offline caveat. */
const CAVEAT = new Set(['answer', 'summary', 'sum', 'files', 'hits', 'compare', 'multi']);
/** How the reply was worked out: folded, opened with a click (never on hover). */
function why(m: Msg): string {
  if (!m.why?.length) return '';
  return `<details class="chatwhy"><summary>${esc(en('Worked out in {ms}', { ms: (m.ms ?? 0) < 1000 ? `${Math.max(1, m.ms ?? 0)} ms` : `${((m.ms ?? 0) / 1000).toFixed(1)} s` }))}</summary><ol>${m.why.map(x => `<li>${esc(x)}</li>`).join('')}</ol></details>`;
}

let panel: HTMLElement | null = null;
/** The Ask button and Ctrl+.: open the panel, or close it when it is open. */
export function toggleChat(o: { keyboard?: boolean } = {}) {
  if (panel?.isConnected && panel.classList.contains('open')) { panel.querySelector<HTMLButtonElement>('[data-close]')?.click(); return; }
  openChat(o);
}
/** Ask PDFBrick, a panel at the side of every screen: what you are reading stays in view. From the keyboard (Ctrl+.)
 *  it opens at once; from a click it slides in. */
export function openChat(o: { keyboard?: boolean } = {}) {
  if (panel?.isConnected) { if (panel.classList.contains('open')) { panel.querySelector<HTMLInputElement>('[data-say]')?.focus(); return; } }
  const el = panel?.isConnected ? panel : document.createElement('aside');
  panel = el;
  el.className = 'askpanel';
  el.setAttribute('aria-label', en('Ask PDFBrick'));
  el.innerHTML = `<header><div class="asktitle"><h2>${esc(en('Ask PDFBrick'))}</h2><small>${esc(en('Fully offline chatbot'))}</small></div><span class="askwhere" data-where></span>
      <button class="iconbtn press" data-howwork aria-label="${esc(en('How Ask PDFBrick works'))}" title="${esc(en('How Ask PDFBrick works'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01"/></svg></button>
      <button class="iconbtn press" data-memory aria-label="${esc(en('Memory'))}" title="${esc(en('Memory'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a4 4 0 0 0-4 4v1a4 4 0 0 0-2 7.4V17a4 4 0 0 0 6 3.5A4 4 0 0 0 18 17v-1.6A4 4 0 0 0 16 8V7a4 4 0 0 0-4-4z"/><path d="M12 3v17.5"/></svg></button>
      <button class="iconbtn press" data-clear aria-label="${esc(en('Clear the chat'))}" title="${esc(en('Clear the chat'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
      <button class="iconbtn press" data-close aria-label="${esc(en('Close'))}" title="${esc(en('Close'))} (Esc)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>
    <div class="chatlog" aria-live="polite"></div>
    <form class="chatbar"><button type="button" class="iconbtn press" data-attach aria-label="${esc(en('Attach files'))}" title="${esc(en('Attach files'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
      <div class="askbox"><div class="ghost" aria-hidden="true"><span class="typed"></span><span class="rest"></span></div>
      <input data-say autocomplete="off" spellcheck="false" placeholder="${esc(en('Ask, search or say what to do…'))}" aria-label="${esc(en('Message'))}"></div>
      <button class="iconbtn primary press" data-send aria-label="${esc(en('Send'))}" title="${esc(en('Send'))} (Enter)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button></form>
    <small class="chatwhat" data-what></small>`;
  if (!el.isConnected) document.body.append(el);
  /* a click slides it in; a key press shows it at once (a keyboard action is never slowed by motion) */
  el.classList.toggle('instant', !!o.keyboard);
  requestAnimationFrame(() => el.classList.add('open'));
  document.body.classList.add('asking');
  document.querySelectorAll('[data-act="suggest"], [data-r="ask"]').forEach(b => b.setAttribute('aria-pressed', 'true'));
  const log = el.querySelector<HTMLElement>('.chatlog')!, input = el.querySelector<HTMLInputElement>('[data-say]')!;
  const typed = el.querySelector<HTMLElement>('.typed')!, rest = el.querySelector<HTMLElement>('.rest')!, what = el.querySelector<HTMLElement>('[data-what]')!;
  let msgs = thread(), files: { name: string; bytes: Uint8Array }[] = [], kinds: Partial<Record<Kind, number>> = {};
  let starters: { say?: string; label: string; run?: (a: HTMLElement) => unknown }[] = [];

  const bubble = async (m: Msg) => `<div class="msg ${m.who === 'me' ? 'mine' : 'them'}" data-id="${m.id}">${m.who === 'pb' ? why(m) : ''}${await body(m)}${m.who === 'pb' && CAVEAT.has(m.reply?.kind ?? '') ? `<small class="chatcaveat">${esc(en('Fully offline, so answers can be inaccurate. Check the source.'))}</small>` : ''}</div>`;
  const draw = async () => {
    const hello = msgs.length ? '' : `<div class="msg them">${esc(say('Hi. Ask me about your files, or tell me what to do with them.'))}</div>`;
    const sug = starters.length ? `<div class="msg them sugg"><small class="chatmeta">${esc(en('For what you are doing'))}</small><div class="sugglist">${starters.map((x, i) => `<button class="sugg-item press" data-sugg="${i}">${esc(x.label)}</button>`).join('')}</div></div>` : '';
    log.innerHTML = (msgs.length ? (await Promise.all(msgs.map(bubble))).join('') : '') + hello + sug;
    log.scrollTop = log.scrollHeight;
  };
  const where = async () => {
    const h = await hereNow().catch(() => undefined);
    el.querySelector<HTMLElement>('[data-where]')!.textContent = h ? en('{file} · page {n}', { file: h.name, n: h.current + 1 }) : '';
    starters = await startersNow(h).catch(() => []);
    void draw();
  };
  void draw(); void where();
  /* the packs (thousands of entries) are read while the panel sits open, so the first question is quick */
  const idle = (f: () => void) => ('requestIdleCallback' in window ? (window as unknown as { requestIdleCallback(f: () => void): void }).requestIdleCallback(f) : setTimeout(f, 300));
  idle(() => void Promise.all([import('./packs'), import('./find'), import('./meaning')]).then(async ([P, F, M]) => {
    const packs = await P.packDocs(); F.retrieve(packs, 'warm');
    const m = await M.meaning(); if (m) await F.warmMeaning([...await indexDocs(), ...packs], m);
  }));

  const ghost = () => { const h = hint(input.value); typed.textContent = input.value; rest.textContent = h; el.classList.toggle('hinted', !!h); };
  input.addEventListener('input', ghost);
  input.addEventListener('keydown', e => {
    const h = rest.textContent ?? '';
    if (h && input.selectionStart === input.value.length && (e.key === 'Tab' || e.key === 'ArrowRight')) { e.preventDefault(); input.value += h; ghost(); }
  });
  input.addEventListener('scroll', () => { (el.querySelector('.ghost') as HTMLElement).scrollLeft = input.scrollLeft; });
  input.focus();

  const close = () => {
    el.classList.remove('open'); document.body.classList.remove('asking');
    document.querySelectorAll('[data-act="suggest"], [data-r="ask"]').forEach(b => b.setAttribute('aria-pressed', 'false'));
    document.removeEventListener('keydown', onKey, true);
    const gone = () => { if (!el.classList.contains('open')) el.remove(); };
    if (el.classList.contains('instant') || matchMedia('(prefers-reduced-motion: reduce)').matches) gone(); else setTimeout(gone, 220);
    (document.querySelector('[data-r="ask"]:not([hidden]), [data-act="suggest"]:not([hidden])') as HTMLElement | null)?.focus();
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && el.contains(document.activeElement) && !document.querySelector('.dialog-wrap, .studio')) { e.preventDefault(); e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);

  const send = async (text: string, preset?: () => Promise<Reply>) => {
    const me: Msg = { id: crypto.randomUUID(), who: 'me', at: Date.now(), text, files: files.map(f => f.name) };
    const mine = files, myKinds = kinds;
    files = []; kinds = {}; what.textContent = ''; input.value = ''; ghost(); starters = [];
    msgs.push(me); keep(msgs); await draw();
    log.insertAdjacentHTML('beforeend', `<div class="msg them typing" aria-label="${esc(en('PDFBrick is writing'))}"><span></span><span></span><span></span></div>`);
    log.scrollTop = log.scrollHeight;
    const go = el.querySelector<HTMLButtonElement>('[data-send]')!; go.disabled = true;
    try {
      const model = await localModel().catch(() => false);
      const { complete } = await import('../ai/client');
      const { meaning } = await import('./meaning');
      const last = [...msgs].reverse().find(m => m.reply?.kind === 'plan')?.reply as Extract<Reply, { kind: 'plan' }> | undefined;
      const steps: string[] = [], t0 = performance.now();
      const reply = preset ? await preset() : await respond(text, { why: steps, docs: indexDocs, attached: mine, kinds: mine.length ? myKinds : undefined, model, ask: (s, u, schema) => complete(s, u, undefined, undefined, schema), last: last?.steps, meaning: await meaning(), packs: async () => (await import('./packs')).packDocs(), read: async p => (await import('../search/folders')).readIndexed(p), here: await hereNow().catch(() => undefined), findHere, tools: toolsFor });
      const pb: Msg = { id: crypto.randomUUID(), who: 'pb', at: Date.now(), reply, why: steps.length ? steps : undefined, ms: Math.round(performance.now() - t0) };
      if (reply.kind === 'plan' && mine.length) given.set(pb.id, mine);
      msgs.push(pb); keep(msgs);
    } catch (err) { toast((err as Error).message, 'bad'); }
    finally { go.disabled = false; await draw(); void where(); input.focus(); }
  };
  el.querySelector('form')!.addEventListener('submit', e => { e.preventDefault(); const text = input.value.trim(); if (text) void send(text); });

  el.addEventListener('click', async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    const ds = b.dataset;
    if (ds.close !== undefined) { close(); return; }
    if (ds.sugg !== undefined) { const x = starters[Number(ds.sugg)]; if (x?.say) void send(x.say); else if (x?.run) { await x.run(b); void where(); } return; }
    /* asked in the chosen language, answered without reading the words (the question is known) */
    if (ds.howwork !== undefined) { void send(en('How do you work?'), async () => ({ kind: 'about', model: await localModel().catch(() => false), meaning: !!(await (await import('./meaning')).meaning()) })); return; }
    if (ds.hit) { (await import('../search/search')).gotoHit(Number(ds.hit)); return; }
    if (ds.tool) { await (await import('../app/actions')).runTool(ds.tool); return; }
    if (ds.gopage) { const h = await hereNow(); h?.go(Number(ds.gopage) - 1); return; }
    if (ds.clear !== undefined) { msgs = []; clearThread(); given.clear(); void where(); return; }
    if (ds.attach !== undefined) {
      const { readFiles } = await import('../app/dom');
      const picked = await new Promise<{ name: string; bytes: Uint8Array }[]>(res => {
        const i = document.createElement('input'); i.type = 'file'; i.multiple = true;
        i.onchange = async () => res(await readFiles([...(i.files ?? [])])); i.oncancel = () => res([]);
        i.click();
      });
      if (!picked.length) return;
      files = picked;
      const { kindOf } = await import('../bricks/kinds');
      kinds = {};
      for (const f of files) { const k = kindOf(f.name, f.bytes.subarray(0, 8)); kinds[k] = (kinds[k] ?? 0) + 1; }
      what.textContent = enN(files.length, '{n} file attached', '{n} files attached');
      input.focus(); return;
    }
    /* opening the source of an answer teaches which file answers this kind of question */
    const question = () => { const id = b.closest<HTMLElement>('.msg')?.dataset.id; const k = msgs.findIndex(x => x.id === id); return k > 0 ? msgs[k - 1].text ?? '' : ''; };
    if ((ds.open || ds.learn) && b.closest('.chatcites, .chatrows')) void import('./memory').then(m => m.recordUse(question(), ds.open ?? `pack:tool:${ds.learn}`, b.textContent?.split(' · ')[0]?.trim() ?? '', ds.page ? Number(ds.page) : undefined));
    if (ds.open !== undefined && ds.open) { await openAt(ds.open, ds.page ? Number(ds.page) : undefined, ds.quote, ds.ver ? Number(ds.ver) : undefined); return; }
    if (ds.memory !== undefined) { (await import('./memory-ui')).openMemory(() => { msgs = thread(); void draw(); }); return; }
    if (ds.pin) {
      const m = msgs.find(x => x.id === ds.pin), r = m?.reply, q = msgs[msgs.indexOf(m!) - 1]?.text ?? '';
      if (r?.kind !== 'answer') return;
      const { pin } = await import('./memory');
      toast(pin({ q, text: r.text, cites: r.cites.map(c => ({ path: c.path, name: c.name, where: c.where, page: c.page })), at: Date.now() }) ? en('Pinned. See it in Memory.') : en('Pinned answers are full. Unpin one in Memory first.'));
      return;
    }
    if (ds.learn) { const { showLearn } = await import('../onboard/learn-tool'); await showLearn(ds.learn); return; }
    if (ds.folders !== undefined) { const { openFolderSearch } = await import('../search/folders'); await openFolderSearch(); return; }
    const id = ds.run ?? ds.change;
    if (id) {
      const m = msgs.find(x => x.id === id), r = m?.reply;
      if (!m || r?.kind !== 'plan') return;
      let inputs = given.get(id) ?? [];
      if (!r.attached && r.files.length) {
        b.setAttribute('disabled', '');
        try { const { readIndexed } = await import('../search/folders'); inputs = await Promise.all(r.files.map(async f => ({ name: f.name, bytes: await readIndexed(f.path) }))); }
        catch (err) { toast((err as Error).message, 'bad'); return; }
        finally { b.removeAttribute('disabled'); }
      }
      const { openStudioWith } = await import('../workflow/studio');
      openStudioWith({ name: r.name, steps: structuredClone(r.steps), asked: r.asked, files: inputs, run: ds.run !== undefined && inputs.length > 0 });
    }
  });
}
