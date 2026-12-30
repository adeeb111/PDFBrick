// Ask PDFBrick, the window: a thread of messages like a phone's, your messages on the right and PDFBrick's on the left.
// Answers carry the file and page they came from (press one to open it there); a request to do something comes back
// as a flow card with Run and Change it; what is not in your files is said plainly.
import { askOn, askMuted, agentOn, setAiSwitch } from '../ai/switch';
import { esc, toast, openPicker } from '../app/dom';
import { state, refresh, onRefresh } from '../app/state';
import { en, enN } from './en';
import type { Entry } from '../i18n/i18n';
import { hint, chosenModel } from './agent';
import { thread, keep, clearThread, filesCommand, type Msg, type Reply, type Cite, type Sources } from './chat';
import type { Kind } from '../bricks/types';
import type { Here } from './here';
import type { Action, Spot } from '../ai/assistant';
import { learningOn } from './memory';
import type { AskBook } from './book-ask';

/** Files attached to a message, kept while the window is open (the thread keeps only their names). */
const given = new Map<string, { name: string; bytes: Uint8Array }[]>();
/** Where each written reply came from in the document, for Replace and Insert below (kept while the app is open). */
const spots = new Map<string, Spot>();
/** The question typed and not sent yet, kept while the panel is closed. */
let draft = '';
/** Answers marked "Not right" whose correction box is open. */
const fixing = new Set<string>();
/** What each writing action's reply is called. */
const WROTE: Record<Action, string> = { improve: en('Improved'), grammar: en('Grammar fixed'), summarize: en('Summary'), translate: en('Translation'), continue: en('Continued'), facts: en('Claims reviewed'), write: en('Draft'), ask: en('Rewritten') };
type Write = { action?: Action; spot: Spot | null; after?: () => void };
/* the open panel's way to start a writing action (Edit's ribbon buttons), and to show a change of model */
let startWrite: ((w: Write) => void) | null = null, modelChanged: (() => void) | null = null;
/* the open panel's way to show the file and page now in view (it showed the first file and page 1 after a switch) */
let whereChanged: (() => void) | null = null;
onRefresh(parts => {
  if (parts.has('chrome') || parts.has('workspace')) modelChanged?.();
  if (parts.has('status') || parts.has('doc') || parts.has('workspace')) whereChanged?.();
});
/* the switch moved, here or in Settings: the line under the title says so at once */
addEventListener('pdfbrick:ai-switch', () => modelChanged?.());

import { indexDocs } from './ask-docs';
import { openTabDocs, tabOf, TAB } from './open-tabs';
import { asksWhich, blankFound, blankSaid, inOrder, namesAnother, namesOthers, notAsked, openCite, openFor, planBefore, whereNamed, type OpenFile } from './plan-files';
import { coverSecret } from './coverage';
import { may, refused, rightsOf } from '../core/rights';
import type { Book } from '../notes/askpanel';
/* (the folder index's progress, read when Ask answers: loaded with the panel, never in tests without it) */
let foldersNow: typeof import('../search/folders') | null = null;
if ('__TAURI_INTERNALS__' in window) void import('../search/folders').then(m => { foldersNow = m; });

const whereSay = async (c: Cite) => { const { whereLabel } = await import('../search/extract'); return c.where === 'File name' ? '' : whereLabel(c.where); };

async function chip(c: Cite): Promise<string> {
  const w = await whereSay(c);
  /* a pack: a tool opens its Learn card; the rest (guides, Linux commands) only say where the answer came from */
  if (c.path.startsWith('pack:')) {
    const tool = /^pack:tool:(.+)$/.exec(c.path)?.[1];
    const inner = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z"/></svg>${esc(c.name)}${w && w !== c.name.split(' · ').pop() ? ` · ${esc(w)}` : ''}`;
    return tool ? `<button class="chatcite press" data-learn="${esc(tool)}">${inner}</button>` : `<span class="chatcite">${inner}</span>`;
  }
  if (c.path.startsWith('pin:')) return `<span class="chatcite"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/></svg>${esc(en('Your pinned answer'))}</span>`;
  const warn = c.hidden ? `<span class="chatwarn">${esc(c.hidden === 'aimed' ? en('words for AI tools') : c.hidden === 'white' ? en('white text on page') : c.hidden === 'unseen' ? en('not visible on the page') : en('hidden text on page'))}</span>` : '';
  if (c.path.startsWith('open:')) return `<button class="chatcite press" data-gopage="${c.page ?? 1}" data-of="${esc(c.path.slice(5))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>${esc(c.path.slice(5) || en('This file'))} · ${esc(w)}${warn}</button>`;
  return `<button class="chatcite press" data-name="${esc(c.name)}" data-open="${esc(c.path)}" data-page="${c.page ?? ''}" data-quote="${esc(c.quote ?? '')}" data-ver="${c.ver ?? ''}" ${c.path ? '' : 'disabled'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>${esc(c.name)}${w ? ` · ${esc(w)}` : ''}${warn}</button>`;
}
/** The facts line in the chosen language: its first part is the kind of document. */
function factsSay(f: string): string {
  const [k, ...rest] = f.split(' · ');
  const kind: Record<string, string> = { Invoice: en('Invoice'), Receipt: en('Receipt'), Quote: en('Quote'), Contract: en('Contract'), CV: en('CV'), Statement: en('Statement'), Report: en('Report'), Form: en('Form'), Letter: en('Letter'), Slides: en('Slides'), Spreadsheet: en('Spreadsheet'), Document: en('Document') };
  return [kind[k] ?? k, ...rest].join(' · ');
}
const row = async (c: Cite, right = '') => `<div class="chatrow">${await chip(c)}${c.facts ? `<small>${esc(factsSay(c.facts))}</small>` : ''}${right ? `<b>${esc(right)}</b>` : ''}</div>`;

/** A reply in words, which can go into a notebook's page. */
const canKeep = (m: Msg) => m.who === 'pb' && (m.reply?.kind === 'answer' || (m.reply?.kind === 'say' && !!m.via));

/** Whether a reply says nothing was found (MindBot adds what to do about it after that sentence). */
export const notFound = (s: string) => s.startsWith('I couldn\'t find that in your files.');

/** What PDFBrick says, in the chosen language (the replies are made in English in chat.ts, which tests read). */
function say(s: string): string {
  switch (s) {
    case 'Hi. Ask me about your files, or tell me what to do with them.': return en('Hi. Ask me about your files, or tell me what to do with them.');
    case 'Ask about your files and I answer with the file and page. Ask about a workbook ("total amount by region") and I work it out with Sheets\' own formulas. I also know PDFBrick inside out (its features, how it works and its code), PDF and Office files, and Linux commands, and I do sums ("15% of 4,820"). Say what to do ("combine the March invoices into one sheet") and I make a flow to check and run. If I don\'t know, I say so.': return en('Ask about your files and I answer with the file and page. Ask about a workbook ("total amount by region") and I work it out with Sheets\' own formulas. I also know PDFBrick inside out (its features, how it works and its code), PDF and Office files, and Linux commands, and I do sums ("15% of 4,820"). Say what to do ("combine the March invoices into one sheet") and I make a flow to check and run. If I don\'t know, I say so.');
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

/** Said over words a reader cannot find on the page: they may have been hidden there on purpose. */
const UNSEEN = () => `<small class="chatmeta askwarn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 20h20zM12 10v4M12 17h.01"/></svg><span>${esc(en('These words are in the file, but not visible on the page. Do not rely on them.'))}</span></small>`;
/** The state of an answer, said in words with an icon (never by colour alone). */
const STATE: Record<string, [string, string]> = {
  verified: [en('Verified'), '<path d="M20 7 10 17l-5-5"/>'],
  /* (the files' own lines, quoted exactly: what is verified is the quote, not that it answers every part of the question) */
  quoted: [en('Quoted from your files'), '<path d="M20 7 10 17l-5-5"/>'],
  inferred: [en('Inferred'), '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'],
  closest: [en('Closest lines'), '<circle cx="12" cy="12" r="8"/><path d="M12 8v5M12 16h.01"/>'],
  contradictory: [en('Your files differ'), '<path d="M8 4v16M16 4v16M4 8h4M16 16h4"/>'],
  none: [en('Not in your files'), '<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>'],
};
const badge = (k: string) => { const [label, icon] = STATE[k]; return `<span class="evstate ev-${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg>${esc(label)}</span>`; };
const checks = (l: { label: string; ok: boolean }[]) => `<ul class="evchecks" aria-label="${esc(en('Verification'))}">${l.map(c => `<li class="${c.ok ? 'ok' : 'warn'}"><svg viewBox="0 0 24 24" aria-hidden="true">${c.ok ? '<path d="M20 7 10 17l-5-5"/>' : '<path d="M12 8v5M12 16.5v.5"/><circle cx="12" cy="12" r="9"/>'}</svg>${esc(en(c.label))}</li>`).join('')}</ul>`;
const money = (cur: string, v: number) => `${v < 0 ? '−' : ''}${cur}${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** The reply a button belongs to, with its question: a message's, or that of one part of it ("id#1"). */
function replyAt(msgs: Msg[], id: string): { reply: Reply; q: string } | null {
  const [of, part] = id.split('#'), k = msgs.findIndex(x => x.id === of), r = msgs[k]?.reply;
  if (!r) return null;
  if (part === undefined) return { reply: r, q: msgs[k - 1]?.text ?? '' };
  const x = r.kind === 'multi' ? r.parts[Number(part)] : undefined;
  return x ? { reply: x.reply, q: x.q } : null;
}

async function body(m: Msg): Promise<string> {
  const r0 = m.reply as Reply | undefined;
  /* a greeting back, or a kind word before an answer that sounded frustrated */
  if (r0?.lead) return `<p class="asklead">${esc(r0.lead)}</p>${r0.langDir ? `<div class="chatbtns"><button class="secondary press" data-openlang>${esc(en('Open folder'))}</button></div>` : ''}${await body({ ...m, reply: { ...r0, lead: undefined, langDir: undefined } as Reply })}`;
  if (r0?.kind === 'say' && r0.langDir) return `<p>${esc(r0.text)}</p><div class="chatbtns"><button class="secondary press" data-openlang>${esc(en('Open folder'))}</button></div>`;
  if (r0?.kind === 'learned') {
    /* counts, never conclusions: each name with how many files it is in, and the lines in nearly every file */
    const max = Math.max(1, ...r0.names.map(n => n.files.length));
    const rowN = async (n: { name: string; files: Cite[] }) => `<li><span>${esc(n.name)}</span><span class="membar" role="img" aria-label="${esc(enN(n.files.length, 'seen in {n} file', 'seen in {n} files'))}"><i style="width:${Math.round((n.files.length / max) * 100)}%"></i></span><small>${esc(enN(n.files.length, 'seen in {n} file', 'seen in {n} files'))}</small></li>`;
    return `<p>${esc(enN(r0.seen, 'From the {n} file indexed now:', 'From the {n} files indexed now:'))}</p>
      ${r0.names.length ? `<p class="asklbl">${esc(en('Names that come back'))}</p><ul class="asklearnt">${(await Promise.all(r0.names.map(rowN))).join('')}</ul>` : `<p class="chatmeta">${esc(en('Nothing yet. It fills in as your files are read.'))}</p>`}
      ${r0.repeated.length ? `<p class="asklbl">${esc(en('In nearly every file (listed last in answers)'))}</p><ul class="asklearnt">${r0.repeated.map(x => `<li><span>${esc(x.line.slice(0, 120))}</span><small>${esc(enN(x.files, '{n} file', '{n} files'))}</small></li>`).join('')}</ul>` : ''}
      <small class="chatmeta">${esc(en('Learns only while open · counts, never causes'))}</small>`;
  }
  if (r0?.kind === 'noticed') {
    /* something Ask noticed by itself, with the files it comes from; one tap says whether it was useful */
    const kind = (await import('./notice')).RULE_LABEL[r0.rule];
    return `<p class="asklbl">${esc(en('Noticed'))}</p><p>${esc(r0.text)}</p><div class="chatcites">${(await Promise.all(r0.cites.map(chip))).join('')}</div>
      ${r0.done ? `<div class="chatbtns"><small class="chatmeta">${esc(r0.done === 'muted' ? en('Muted: {kind}.', { kind: en(kind) }) : r0.done === 'useful' ? en('Got it. More like this.') : en('Got it. Fewer like this.'))}</small><button class="secondary press" data-undofb="${esc(m.id)}">${esc(en('Undo'))}</button></div>`
        : `<div class="chatbtns"><button class="secondary press" data-good="${esc(m.id)}">${esc(en('Useful'))}</button><button class="secondary press" data-dull="${esc(m.id)}">${esc(en('Not useful'))}</button><button class="secondary press" data-mute="${esc(m.id)}">${esc(en('Mute this kind'))}</button></div>`}`;
  }
  if (r0?.kind === 'steps') {
    /* an explanation one step at a time: the steps so far, how far along, and Next */
    const n = r0.steps.length, k = Math.min(r0.shown, n);
    return `<p class="asklbl">${esc(k < n ? en('Step {k} of {n}', { k: String(k), n: String(n) }) : en('{n} steps', { n: String(n) }))}</p>
      <ol class="asksteps">${r0.steps.slice(0, k).map(s => `<li>${esc(s)}</li>`).join('')}</ol>
      ${k < n ? `<div class="chatbtns"><button class="primary press" data-nextstep="${esc(m.id)}">${esc(en('Next'))}</button><button class="secondary press" data-allsteps="${esc(m.id)}">${esc(en('All steps'))}</button></div>` : ''}
      <small class="chatmeta">${esc(en('Each step is quoted word for word from the source below.'))}</small>
      <div class="chatcites">${(await Promise.all(r0.cites.map(chip))).join('')}</div>`;
  }
  if (r0?.kind === 'tips') {
    /* where to change what Ask does: one row each, with the button that goes there */
    const row = (icon: string, what: string, where: string, btn = '') => `<li><span class="asktipicon" aria-hidden="true">${icon}</span><span><b>${esc(en(what))}</b><br><small>${esc(en(where))}</small></span>${btn}</li>`;
    const go = (attr: string, label: string) => `<button class="secondary press" ${attr}>${esc(en(label))}</button>`;
    return `<p class="asklbl">${esc(en('Where to change things'))}</p><ul class="asktips">
      ${row('<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.6 3.7 5.6 3.7 9s-1.2 6.4-3.7 9c-2.5-2.6-3.7-5.6-3.7-9S9.5 5.6 12 3z"/></svg>', 'Ask\'s language', 'Type "speak English" or "speak Bangla". Translations live in Documents ▸ PDFBrick ▸ Ask languages.', go('data-openlang', 'Open folder'))}
      ${row('<svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/></svg>', 'Notes Ask noticed', 'Memory ▸ Noticed: remove a note, reset a kind you rated by mistake, turn a muted kind back on. Undo is on the note too.', go('data-memory', 'Open Memory'))}
      ${row('<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>', 'Folders Ask reads', 'Your files ▸ Folders. Type "check my files" to look now, or "forget my files" to stop.')}
      ${row('<svg viewBox="0 0 24 24"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM13 4h5.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H13z"/></svg>', 'What Ask learns', 'Memory: learning on or off, your words, pinned answers, answers you opened.', go('data-memory', 'Open Memory'))}
      ${row('<svg viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4"/></svg>', 'Answers and AI model', 'The settings button at the top of this panel.')}
    </ul>`;
  }
  if (m.who === 'me') return `${esc(m.text ?? '')}${(m.text?.length ?? 0) > 2000 ? `<small class="chatatt">${esc(en('Only the first 2,000 characters were read'))}</small>` : ''}${m.files?.length ? `<small class="chatatt">${esc(enN(m.files.length, '{n} file attached', '{n} files attached'))}</small>` : ''}`;
  if (r0?.kind === 'ranked') {
    /* the plan as it was carried out, then each row: its number with a small bar, and the files it comes from */
    const head: Record<string, string> = { rank: r0.least ? en('Smallest totals') : en('Largest totals'), count: en('How many'), avg: en('Average'), max: en('The largest'), min: en('The smallest'), unpaid: en('Still owed'), due: en('Due then') };
    const num = (x: { value: number; currency: string }) => x.currency === 'date' ? new Date(x.value).toLocaleDateString('en-CA', { day: 'numeric', month: 'short', year: 'numeric' }) : x.currency ? money(x.currency, x.value) : String(x.value);
    const max = Math.max(1, ...r0.rows.filter(x => x.currency !== 'date').map(x => x.value)), bars = r0.op === 'rank' || r0.op === 'unpaid';
    const rows = await Promise.all(r0.rows.map(async x => `<li><span>${esc(x.label)}</span>${bars ? `<span class="membar" role="img" aria-label="${esc(num(x))}"><i style="width:${Math.max(2, Math.round((x.value / max) * 100))}%"></i></span>` : ''}<b>${esc(num(x))}</b></li>${r0.op === 'count' || r0.op === 'avg' ? '' : `<li class="askrankfiles">${(await Promise.all(x.files.slice(0, 4).map(c => chip(c)))).join('')}${x.files.length > 4 ? `<small>${esc(enN(x.files.length - 4, 'and {n} more', 'and {n} more'))}</small>` : ''}</li>`}`));
    return `${badge('verified')}<p class="asklbl">${esc(head[r0.op] ?? '')}</p><ol class="asksteps">${r0.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol><ul class="asklearnt askrank">${rows.join('')}</ul>
      ${r0.unknown?.length ? `<small class="chatmeta askwarn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 20h20zM12 10v4M12 17h.01"/></svg><span>${esc(enN(r0.unknown.length, '{n} file does not say whether it was paid, so it is left out: {names}', '{n} files do not say whether they were paid, so they are left out: {names}', { names: r0.unknown.slice(0, 6).map(c => c.name).join(', ') }))}</span></small>` : ''}
      <small class="chatmeta">${esc(r0.basis === 'paid' ? en('What the files show as paid, worked out in code; each currency on its own') : en('What the files bill, worked out in code; each currency on its own'))}</small>`;
  }
  if (r0?.kind === 'shell') {
    /* a Terminal command run from Ask: the line, what it printed (errors after), and its result; the Terminal has it too */
    const ok = r0.code === 0, body = `${r0.out}${r0.err ? `${r0.out && !r0.out.endsWith('\n') ? '\n' : ''}${r0.err}` : ''}`.trimEnd();
    return `<div class="askterm"><div class="asktermhead"><code>$ ${esc(r0.line)}</code><span class="asktermcode ${ok ? '' : 'bad'}" aria-label="${esc(ok ? en('Done') : en('Exit code {n}', { n: r0.code }))}">${ok ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7 10 17l-5-5"/></svg>' : esc(String(r0.code))}</span></div>${body ? `<pre class="asktermout">${esc(body.slice(0, 8000))}${body.length > 8000 ? '\n…' : ''}</pre>` : ''}</div>
      <div class="chatbtns"><button class="secondary press" data-openterm>${esc(en('Open in Terminal'))}</button></div>`;
  }
  const r = m.reply as Exclude<Reply, { kind: 'learned' | 'ranked' | 'shell' }>;
  if (r.kind === 'say') return `${esc(say(r.text)).replace(/\n/g, '<br>')}${r.undo ? ` <button class="linkbtn press" data-unsay="${m.id}">${esc(en('Undo'))}</button>` : ''}`;
  if (r.kind === 'multi') return (await Promise.all(r.parts.map(async (x, k) => `<div class="chatpart"><b class="chattitle">${esc(x.q)}</b>${await body({ id: `${m.id}#${k}`, who: 'pb', at: m.at, reply: x.reply, via: m.via })}</div>`))).join('');
  if (r.kind === 'compare') {
    const { left: L, right: R, changes, currency } = r.cmp, max = Math.max(L.total, R.total) || 1, diff = Math.round((L.total - R.total) * 100) / 100;
    const bar = (x: typeof L) => `<div class="askcmp-row"><span class="askcmp-label">${esc(x.label)}</span><span class="askcmp-bar" role="img" aria-label="${esc(money(x.currency, x.total))}"><i style="width:${Math.max(2, Math.round((x.total / max) * 100))}%"></i></span><b>${esc(money(x.currency, x.total))}</b><small>${esc(enN(x.files.length, '{n} file', '{n} files'))}</small></div>`;
    const cmax = Math.max(1, ...changes.map(c => Math.abs(c.delta)));
    return `${badge('verified')}<div class="askcmp-head">${esc(diff === 0 ? en('No change') : diff > 0 ? en('Up {d}', { d: money(currency, diff) }) : en('Down {d}', { d: money(currency, -diff) }))}<small>${esc(en('{a} against {b}', { a: L.label, b: R.label }))}</small></div>
      <div class="askcmp">${bar(L)}${bar(R)}</div>
      ${changes.length ? `<small class="chatmeta">${esc(en('Most of the change'))}</small><ul class="askcmp-changes">${changes.map(c => `<li><span>${esc(c.name)}</span><span class="askcmp-delta" role="img" aria-label="${esc(money(currency, c.delta))}"><i class="${c.delta < 0 ? 'down' : ''}" style="width:${Math.max(4, Math.round((Math.abs(c.delta) / cmax) * 100))}%"></i></span><b>${esc(`${c.delta > 0 ? '+' : ''}${money(currency, c.delta)}`)}</b></li>`).join('')}</ul>` : ''}
      <details class="chatwhy"><summary>${esc(en('Evidence: {n} files', { n: L.files.length + R.files.length }))}</summary><div class="chatrows">${(await Promise.all([...L.files, ...R.files].slice(0, 30).map(f => row(f, f.amount)))).join('')}</div>${L.files.length + R.files.length > 30 ? `<details><summary>${esc(enN(L.files.length + R.files.length - 30, 'and {n} more', 'and {n} more'))}</summary><div class="chatrows">${(await Promise.all([...L.files, ...R.files].slice(30).map(f => row(f, f.amount)))).join('')}</div></details>` : ''}</details>
      ${checks([{ label: 'Totals added up by PDFBrick, not a model', ok: true }, { label: 'Every amount opens at its page', ok: true }, ...(L.without + R.without - (L.other ?? 0) - (R.other ?? 0) ? [{ label: `${L.without + R.without - (L.other ?? 0) - (R.other ?? 0)} file(s) without a readable total left out`, ok: false }] : []), ...((L.other ?? 0) + (R.other ?? 0) ? [{ label: `${(L.other ?? 0) + (R.other ?? 0)} file(s) in another currency left out`, ok: false }] : [])])}`;
  }
  /* your own words for "nothing is found", if you gave Ask some */
  const mine = r.kind === 'none' && r.text.startsWith('I couldn') ? (await import('./talk')).moment('empty.search') : null;
  /* "not found" says what it rests on: how many files were searched, and why the others were not */
  /* (PDFBrick's own "I couldn't find that in your files." and MindBot's "…it isn't in your files.") */
  const cover = r.kind === 'none' && /\b(?:in|from) your files\b/.test(r.text) && '__TAURI_INTERNALS__' in window ? await askCoverage() : '';
  if (r.kind === 'none') return `${r.text.startsWith('I couldn') && !r.text.includes('sum') ? badge('none') : ''}${esc(mine ?? say(r.text))}${cover ? `<p class="hint chatcover">${esc(cover)}</p>` : ''}${r.addFolders && '__TAURI_INTERNALS__' in window ? `<div class="chatbtns"><button class="secondary press" data-folders>${esc(en('Add folders…'))}</button></div>` : ''}${r.pickModel ? `<div class="chatbtns"><button class="secondary press" data-pickmodel>${esc(en('Choose a model'))}</button></div>` : ''}`;
  if (r.kind === 'written') {
    const live = spots.get(m.id)?.host.isConnected;
    const fixes = r.fixes?.length ? `<ul class="askfixes">${r.fixes.map(f => `<li dir="auto"><s>${esc(f.said)}</s>${f.fix !== undefined ? ` → <b>${esc(f.fix)}</b>` : ''} <small>${esc(f.why)}</small></li>`).join('')}</ul>` : '';
    return `<b class="chattitle">${esc(r.label)}</b>${fixes}${r.offline && !r.replace ? '' : `<div class="chattext askwritten" dir="auto">${esc(r.text).replace(/\n/g, '<br>')}</div>`}
      ${r.changed ? `<small class="chatmeta askwarn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 20h20zM12 10v4M12 17h.01"/></svg>${esc(en('Numbers changed: {what}. Check before you use it.', { what: r.changed }))}</small>` : ''}
      ${r.short ? `<small class="chatmeta">${esc(en('Cut off: the model reached its length limit. Select less text and try again.'))}</small>` : ''}
      ${r.offline && !r.fixes?.length ? '' /* (no mistakes: nothing to put in or copy) */ : `<div class="chatbtns">${live && r.replace && !r.short ? `<button class="primary press" data-putr="${m.id}">${esc(en('Replace'))}</button>` : ''}${live ? `<button class="${r.replace && !r.short ? 'secondary' : 'primary'} press" data-putb="${m.id}">${esc(en('Insert below'))}</button>` : ''}<button class="secondary press" data-copy="${m.id}">${esc(en('Copy'))}</button></div>`}`;
  }
  if (r.kind === 'book') {
    const c: Cite = { path: r.path ?? '', name: r.book, where: r.sheet ?? '', ver: r.ver };
    return `${r.from === 'model' ? badge('inferred') : ''}<div class="chattext askbook"><small>${esc(r.title)}</small>${r.value !== undefined ? `<b dir="auto">${esc(r.value)}</b>` : ''}</div>
      ${r.rows?.length ? `<table class="askbook-rows"><tbody>${r.rows.map(([a, b]) => `<tr><th scope="row" dir="auto">${esc(a)}</th><td dir="auto">${esc(b)}</td></tr>`).join('')}</tbody></table>` : ''}
      ${r.of ? `<small class="chatmeta">${esc(en('The first {n} of {all}.', { n: r.rows?.length ?? 0, all: r.of }))}</small>` : ''}
      ${r.notes.map(n => `<small class="chatmeta">${esc(n)}</small>`).join('')}
      ${r.formula ? `<div class="askbook-formula"><code dir="ltr">${esc(r.formula)}</code><button class="iconbtn press" data-copyformula="${m.id}" aria-label="${esc(en('Copy the formula'))}" title="${esc(en('Copy the formula'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg></button></div>` : ''}
      <div class="chatcites">${r.path ? await chip(c) : `<span class="chatcite"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4zM4 10h16M10 5v14"/></svg>${esc(r.book)}${r.sheet && r.sheet !== r.book ? ` · ${esc(r.sheet)}` : ''}</span>`}</div>
      <small class="chatmeta">${esc(r.from === 'model' ? en('Formula written by {name}, worked out by Sheets', { name: m.via?.name ?? en('the model') }) : en('Worked out by Sheets\' own formulas'))}</small>`;
  }
  if (r.kind === 'calc') return `<div class="chattext chatcalc"><span>${esc(r.formula.replace(/^=/, ''))}</span> = <b>${esc(r.result)}</b></div><small class="chatmeta">${esc(en('Worked out like a Sheets formula'))}</small>`;
  if (r.kind === 'files') return `${esc(enN(r.total ?? r.files.length, 'Found {n} file.', 'Found {n} files.'))}${(r.total ?? 0) > r.files.length ? ` ${esc(en('The first {n}:', { n: r.files.length }))}` : ''}${r.files.some(f => f.facts) ? `<div class="chatrows">${(await Promise.all(r.files.map(f => row(f)))).join('')}</div>` : `<div class="chatcites">${(await Promise.all(r.files.map(chip))).join('')}</div>`}`;
  if (r.kind === 'about') {
    const line = (icon: string, title: string, text: string) => `<li><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><div><b>${esc(title)}</b><span>${esc(text)}</span></div></li>`;
    return `<div class="chattext">${esc(r.leaves ? en('I run on this computer. With {name} chosen, your question and the lines that fit it go to it. {asks}', { name: r.name ?? '', asks: (await import('../ai/client')).askFirst() ? en('Lines from your files are shown to you first.') : en('You chose to send without asking.') }) : en('I run entirely on this computer. Nothing you ask or open is sent anywhere.'))}</div><ul class="chatabout">
      ${line('<path d="M4 6h16M4 12h10M4 18h7"/>', en('Reading what you ask'), en('Rules and a spelling check work out what you want: a question, files to find, or something to do. Your own words ("PO means purchase order") are added from Memory.'))}
      ${line('<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>', en('Finding the answer'), en('I search your indexed folders, the open file and my built-in guides (PDFBrick\'s features, how it works and its code, how PDF and Office files work, Linux commands). A small table of word meanings shipped with PDFBrick (Model2Vec) finds lines that say the same thing in other words.'))}
      ${line('<path d="M4 5h16v14H4zM8 9h8M8 13h5"/>', en('Answering'), en('Without a model I do not write freely: I show the best lines from the files, each with its file and page, and say plainly when nothing fits.'))}
      ${line('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M8 15h2M12 15h2"/>', en('Sums and tasks'), en('Sums and questions about workbooks become formulas, worked out by the Sheets formula engine, never guessed. Tasks become brick flows you check before anything runs.'))}
      ${line('<path d="M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M6 18l2-2M16 8l2-2"/><circle cx="12" cy="12" r="3"/>', en('A model (optional)'), en('Choose one at the top. It answers your questions and helps you write. A model on this PC keeps the text here; Claude, GPT and Gemini get your question and the lines that fit it. Ask settings has a switch to see lines from your files first.'))}
    </ul><div class="chatstate"><span class="${r.model ? 'on' : ''}">${esc(r.model && r.name ? en('Model: {name}', { name: r.name }) : en('Model: none'))}</span><span class="${r.meaning ? 'on' : ''}">${esc(r.meaning ? en('Meaning search: on') : en('Meaning search: words only'))}</span></div>`;
  }
  if (r.kind === 'hits') return `${esc(enN(r.total, 'Found “{q}” once in this file.', 'Found “{q}” {n} times in this file.', { q: r.query }))}<ul class="chathits">${r.hits.map(h => `<li><button class="chathit press" data-hit="${h.k}"><span class="chatpage">${esc(en('p. {n}', { n: h.page + 1 }))}</span><span>${esc(h.before)}<mark>${esc(h.match)}</mark>${esc(h.after)}</span></button></li>`).join('')}</ul>${r.total > r.hits.length ? `<small class="chatmeta">${esc(en('The rest are in the reading bar\'s Find.'))}</small>` : ''}`;
  if (r.kind === 'tools') return `${esc(en('These tools fit:'))}<div class="chatrows">${r.tools.map(x => `<button class="sugg-item press" data-tool="${esc(x.id)}"><b>${esc(x.label)}</b><br><small>${esc(x.about)}</small></button>`).join('')}</div>`;
  if (r.kind === 'went') return `${esc(en('Opened {part}, page {page}.', { part: r.title, page: r.page }))}`;
  if (r.kind === 'summary') return `<b class="chattitle">${esc(r.title)}</b>${r.lines.some(l => l.unseen) ? UNSEEN() : ''}<ul class="chatsum">${r.lines.map((l, i) => `<li><span>${esc(l.text)}${l.unseen ? ` <span class="chatwarn">${esc(en('not visible on the page'))}</span>` : ''}</span>${r.path ? `<button class="chatpage press" data-name="${esc(r.file)}" data-open="${esc(r.path)}" data-page="${l.page}" data-quote="${esc(l.text)}" data-ver="">${esc(r.at?.[i] ?? '')}</button></li>` : `<button class="chatpage press" data-gopage="${l.page}" aria-label="${esc(en('Go to page {n}', { n: l.page }))}">${esc(en('p. {n}', { n: l.page }))}</button></li>`}`).join('')}</ul><small class="chatmeta">${esc(r.from === 'model' ? en('Written by {name}, checked against the file', { name: m.via?.name ?? en('the model') }) : en('The file\'s own sentences'))}</small>`;
  if (r.kind === 'taught') return esc(r.ok ? en('Got it: {term} means {means}.', { term: r.term, means: r.means }) : en('The glossary is full. Remove a word in Memory first.'));
  if (r.kind === 'sum') {
    /* one total per currency, side by side: CA$ and US$ are never added together */
    return `<div class="chattext"><b>${esc(r.totals.map(([c, v]) => `${c}${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`).join(' · '))}</b> ${esc(enN(r.rows.length, 'from {n} file', 'from {n} files'))}${r.totals.length > 1 ? `<small class="chatmeta">${esc(en('Different currencies are not added together.'))}</small>` : ''}</div>
      <div class="chatrows">${(await Promise.all(r.rows.map(x => row(x, x.amount)))).join('')}</div>
      ${r.without.length ? `<small class="chatmeta">${esc(en('No total found in: {files}', { files: r.without.map(w => w.name).join(', ') }))}</small>` : ''}
      ${r.twice?.length ? `<small class="chatmeta">${esc(en('Counted once (the same invoice again): {files}', { files: r.twice.map(w => w.name).join(', ') }))}</small>` : ''}
      <small class="chatmeta">${esc(r.owed ? en('Added up by PDFBrick from each file\'s balance due: what is still owed (a paid invoice counts as 0)') : en('Added up by PDFBrick from each file\'s total: what the files bill, not what was paid'))}</small>
      ${r.mismatch?.length ? `<small class="chatmeta askwarn"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 20h20zM12 10v4M12 17h.01"/></svg><span>${esc(en('Lines that don\'t add up:'))} ${r.mismatch.map(m => esc(`${m.name}: ${m.why}`)).join('; ')}</span></small>` : ''}
      ${r.noBalance?.length ? `<small class="chatmeta">${esc(enN(r.noBalance.length, '{n} file has no balance line, so its total is counted: {names}', '{n} files have no balance line, so their totals are counted: {names}', { names: r.noBalance.map(c => c.name).join(', ') }))}</small>` : ''}`;
  }
  if (r.kind === 'answer') {
    const unseen = r.cites.some(c => c.hidden === 'unseen');
    return `${r.state && !unseen ? badge(r.state === 'verified' && r.from === 'files' ? 'quoted' : r.state) : ''}${unseen ? UNSEEN() : ''}<div class="chattext">${esc(r.text).replace(/\n/g, '<br>')}</div>
      <div class="chatcites">${(await Promise.all(r.cites.map(chip))).join('')}</div>
      ${r.fixed.length ? `<small class="chatmeta">${esc(en('Read as: {words}', { words: r.fixed.map(f => `${f[0]} → ${f[1]}`).join(', ') }))}</small>` : ''}
      ${r.note ? `<small class="chatmeta">${esc(say(r.note))}</small>` : ''}
      ${r.checks ? checks(r.checks) : ''}
      <div class="chatfoot"><small class="chatmeta">${esc(r.from === 'model' ? en(r.cites.every(c => c.path.startsWith('pack:')) ? 'Written by {name}, checked against PDFBrick\'s own documents' : 'Written by {name}, checked against your files', { name: m.via?.name ?? en('the model') }) : r.cites.every(c => c.path.startsWith('pin:')) ? en('Your pinned answer') : r.cites.every(c => c.path.startsWith('pack:')) ? en('From PDFBrick\'s built-in knowledge') : en('Lines from your files'))}</small><button class="iconbtn press chatpin" data-wrong="${m.id}" aria-label="${esc(en('Not right'))}" title="${esc(en('Not right'))}" ${fixing.has(m.id) ? 'aria-pressed="true"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 14V4M7 14l4 6c1.5 0 2.5-1 2.2-2.5L12.6 14H18a2 2 0 0 0 2-2.3l-1-6A2 2 0 0 0 17 4H7"/></svg></button><button class="iconbtn press chatpin" data-pin="${m.id}" aria-label="${esc(en('Pin this answer'))}" title="${esc(en('Pin this answer'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/></svg></button></div>
      ${fixing.has(m.id) ? `<form class="askfix" data-fix="${m.id}"><small>${esc(`${learningOn() && r.cites.some(misses) ? en('Got it: that source won\'t answer this again.') : en('Thanks.')} ${en('What is the right answer? (optional)')}`)}</small><div><input data-right autocomplete="off" aria-label="${esc(en('The right answer'))}" placeholder="${esc(en('The right answer'))}"><button class="secondary press">${esc(en('Save'))}</button></div></form>` : ''}`;
  }
  if (r.kind === 'noticed' || r.kind === 'tips' || r.kind === 'steps') return ''; /* (drawn above) */
  /* a flow card */
  const U = await import('../workflow/bricks-ui');
  const names = r.attached ? given.get(m.id) ?? [] : r.files, n = names.length, lost = r.attached && !given.has(m.id);
  return `${r.steps.length ? esc(r.blocked ? en('Without the words I did not understand, it would be:') : n ? enN(n, 'Here\'s the plan for {n} file:', 'Here\'s the plan for {n} files:') : en('Here\'s the plan:')) : esc(en('I didn\'t understand what to do. Try a few words like "combine into one PDF".'))}
    ${r.steps.length ? `<div class="chatcard"><ol>${r.steps.map(s => `<li>${esc(U.stepLabel(s))} <small>${esc(U.stepSummary(s))}</small></li>`).join('')}</ol>
      ${r.before?.length ? `<small class="chatmeta askwarn"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg><span>${esc(en('Kept from an earlier request: {steps}', { steps: r.before.join(', ') }))}</span></small>` : ''}
      ${names.length ? `<small class="chatfiles">${esc(names.slice(0, 3).map(f => f.name).join(', '))}${names.length > 3 ? ` ${esc(enN(names.length - 3, 'and {n} more', 'and {n} more'))}` : ''}</small>` : ''}
      ${lost ? `<small class="chatmeta">${esc(en('Attach the files again to run this.'))}</small>` : ''}
      ${m.off ? `<small class="chatmeta">${esc(en('Called off by what you said next.'))}</small></div>` : `<div class="chatbtns">${r.blocked ? '' : `<button class="primary press" data-run="${m.id}" ${n && !lost ? '' : 'disabled'}>${esc(en('Run'))}</button>`}<button class="secondary press" data-change="${m.id}">${esc(en('Change it'))}</button></div></div>`}` : ''}
    ${r.fixed.length ? `<small class="chatmeta">${esc(en('Read as: {words}', { words: r.fixed.map(f => `${f[0]} → ${f[1]}`).join(', ') }))}</small>` : ''}
    ${r.questions.map(q => `<p class="chatq">${esc(say(q))}</p>`).join('')}`;
}

/** Opens the file at the page, with the cited line marked (found with Find in this file). */
async function openAt(path: string, page?: number, quote?: string, ver?: number) {
  if (inBook(path)) { await (await import('../notes/notebook')).openCited(path, page); return; }
  /* a file in another tab: that tab is brought to the front at the page (it may have been closed since) */
  const tab = tabOf(path);
  if (tab) {
    const App = await import('../app/state'), { controller } = App;
    if (!controller.list().some(d => d.id === tab)) { toast(en('That file is not open any more.')); return; }
    (await import('../app/actions')).switchDoc(tab);
    if (page) {
      App.state.currentPage = Math.min(page - 1, controller.current(tab).pageCount - 1); App.state.workspace = 'home';
      App.refresh('chrome', 'workspace', 'doc', 'status');
      setTimeout(() => void import('../workspaces/home').then(m => m.scrollToPage(App.state.currentPage)), 200);
    }
    return;
  }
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

/** A cited source that can be left out for a question like this one (the built-in guides and the open file cannot). */
const misses = (c: Cite) => !!c.path && !inBook(c.path) && !c.path.startsWith('pack:') && !c.path.startsWith('open:') && !c.path.startsWith(TAB);
/** "Not right" is held against the answer's top source only: the others it quoted may have been right (H1-10). */
export const missedCite = (cites: Cite[]): Cite | undefined => cites.find(misses);
/** A source's bytes, to look for text a reader cannot see: an indexed file, the one open now, or one in another tab. */
async function readFor(path: string): Promise<Uint8Array> {
  if (inBook(path)) return (await import('../notes/notebook')).readCited(path);
  const tab = tabOf(path);
  if (!tab && !path.startsWith('open:')) return (await import('../search/folders')).readIndexed(path);
  const { controller } = await import('../app/state'), id = tab ?? state.activeDoc;
  const d = id && controller.list().some(x => x.id === id) ? controller.current(id) : undefined;
  if (!d) throw new Error('closed');
  if (!may(id!, 'ai')) throw new Error(refused('ai', rightsOf(id!)));
  return d.bytes;
}
/** The files a question may be about besides the one open now: those in the app's other tabs, then the indexed ones
 *  (a question about a file open in a tab behind is answered from it, without adding its folder). */
/** What Ask's search over Your files covered, in one line ('' when it cannot be told). */
async function askCoverage(): Promise<string> {
  try {
    const [{ coverageNow, coverageLine }, { askSettings }] = await Promise.all([import('../search/coverage'), import('./ask-settings')]);
    return coverageLine(await coverageNow(new Set(askSettings().skip)));
  } catch { return ''; }
}
const askDocs = async () => [...await openTabDocs().catch(() => []), ...await indexDocs()];
/** The pages of an attached PDF as text. */
const pdfText = async (bytes: Uint8Array): Promise<string[]> => {
  const no = await (await import('../core/pdf-rights')).refusedOf(bytes, 'ai'); if (no) throw new Error(no);
  const { pdfUnits } = await import('../search/folders'), out: string[] = [];
  for (const u of await pdfUnits(`ask:${crypto.randomUUID()}`, bytes)) out[(u.page ?? 1) - 1] = u.text;
  return Array.from(out, x => x ?? '');
};

/** The file open now, by its name, size and what it holds: what an answer kept for a question was about. '' with none open. */
async function openMark(): Promise<string> {
  const book = await sheetNow().catch(() => null);
  const holds = async (b: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b as Uint8Array<ArrayBuffer>))].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
  if (book) return `book:${book.name}#${await holds(new TextEncoder().encode(JSON.stringify(book.sheets.map(s => [s.name, [...s.cells]]))))}`;
  const { controller, state } = await import('../app/state'), id = state.atStart ? null : state.activeDoc, d = id ? controller.list().find(x => x.id === id) : undefined;
  if (!d) return '';
  const { bytes } = controller.current(d.id);
  return `${d.name}:${bytes.length}#${await holds(bytes)}`;
}
/** The answer pinned for this question about this file, unless a file it came from changed, was replaced or is gone since. */
async function keptAnswer(q: string, mark: () => Promise<string>, own: import('./find').Doc[] = []) {
  const { pinnedAny, pinnedFor } = await import('./memory');
  if (!pinnedAny(q)) return null;
  const p = pinnedFor(q, await mark());
  if (!p?.cites.length) return p;
  const G = await import('./graph'); await G.loadGraph();
  return G.staleWhy(p, [...own, ...await indexDocs().catch(() => [])]) ? null : p;
}
/** The headings of the sheet in view, a few, to ask with. */
async function headingsOf(book: { name: string; sheets: import('../office/sheet-io').Sheet[]; at: number }): Promise<string> {
  const [{ gridOf }, { bookCalc }] = await Promise.all([import('./book-ask'), import('../office/book-calc')]);
  try { return (gridOf(book.sheets[book.at], bookCalc(() => book.sheets))?.cols ?? []).slice(0, 6).map(c => c.head).filter(Boolean).join(', '); } catch { return ''; }
}
/** The files open in tabs, and the one in front. */
async function openNow(): Promise<{ open: OpenFile[]; front: string | null }> {
  const { controller, state } = await import('../app/state');
  return { open: controller.list().map(d => ({ id: d.id, name: d.name })), front: state.atStart ? null : state.activeDoc };
}
/** The engine calls the open file "open:name", and "this file" would soon be another one: each source is tied to the
 *  tab it was read from. */
export function tieToTabs(r: Reply, now: { open: OpenFile[]; front: string | null; /** where the one in front is, when it is no tab (a notebook's page) */ path?: string }): void {
  const tie = <T extends { path: string; name: string }>(c: T) => {
    if (!c.path.startsWith('open:')) return;
    const front = now.open.find(f => f.id === now.front), f = front && (front.name === c.name || !now.open.some(x => x.name === c.name)) ? front : now.open.find(x => x.name === c.name);
    if (f) c.path = now.path ?? TAB + f.id;
  };
  if (r.kind === 'multi') { r.parts.forEach(x => tieToTabs(x.reply, now)); return; }
  if ('cites' in r) r.cites.forEach(tie);
  if (r.kind === 'files') r.files.forEach(tie);
  if (r.kind === 'sum') [...r.rows, ...r.without, ...(r.twice ?? []), ...(r.noBalance ?? [])].forEach(tie);
  if (r.kind === 'ranked') { r.rows.forEach(x => x.files.forEach(tie)); r.unknown?.forEach(tie); }
  if (r.kind === 'compare') [...r.cmp.left.files, ...r.cmp.right.files].forEach(tie);
  if (r.kind === 'hits' && now.front) r.tab = now.front;
  if (r.kind === 'summary' && !r.path && now.front) { r.path = now.path ?? TAB + now.front; r.at = r.lines.map(l => en('p. {n}', { n: l.page })); }
}
/* tabs are numbered anew each time PDFBrick starts, and the chat is kept: an older reply's tab is found by its name */
const STARTED = Date.now();
/** The open tab a source or a plan's file is now, or null when that file is not open any more. `at`: when it was said. */
export const tabNow = (id: string, name: string, at: number, open: OpenFile[]): string | null =>
  ((at >= STARTED ? open.find(f => f.id === id) : undefined) ?? open.find(f => f.name === name))?.id ?? null;
/** A plan made ready to show: the files it is for (the open ones count), and which steps came from before. */
export async function readyPlan(plan: Extract<Reply, { kind: 'plan' }>, text: string, o: { open: OpenFile[]; front: string | null; last: ReturnType<typeof planBefore>; attached: boolean; /** the files given with the message, by name */ mine?: string[]; /** a correction of the plan before (corrections.ts): what of it was not read */ fix?: { rest: string } }): Promise<{ from?: string; on?: boolean; /** which of the files given it is for, in order */ take?: number[] }> {
  if (!plan.steps.length) return {};
  const [{ understand, labelOf }, { unreadIn, notRead }] = await Promise.all([import('./understand'), import('./coverage')]);
  const own = await understand(text), next = o.last && !o.fix ? await understand(text, { last: o.last.plan.steps }) : null, on = !!o.fix || !!next?.followUp;
  const extra = o.fix ? [] : notAsked(plan.steps, own.steps);
  if (extra.length) plan.before = [...new Set(extra.map(s => (s.step === 'pages' ? `${labelOf(s.step)} ${String(s.params?.which ?? '')}`.trim() : labelOf(s.step))))];
  /* what is left of the request once the steps and the files took their words; a word that limits it and was not read
     means this plan is a guess, which is shown and cannot be run */
  let rest = o.fix ? o.fix.rest : (next?.followUp ? next : own).rest;
  const took = (t: string) => { if (t.length === rest.length) rest = [...t].length === t.length && [...rest].length === rest.length ? rest.split('').map((c, i) => (t[i] === '|' ? '|' : c)).join('') : rest; };
  const joins = plan.steps.some(s => s.step === 'combine');
  const settle = () => {
    const u = unreadIn(rest, text);
    if ((own.somePages && !o.fix) || u.guess || plan.questions.some(q => q.includes('starting on a later page'))) plan.blocked = true;
    if (u.words.length) plan.questions = [notRead(u), ...plan.questions];
  };
  /* the files of a merge stay as they were named: "beta and alpha" is beta first */
  const keepOrder = (said: ReturnType<typeof whereNamed>) => {
    if (!joins || said.filter(s => !s.not).length < 2) return;
    took(inOrder(text, said).rest);
    for (const s of plan.steps) if (s.step === 'combine' && s.params.order !== 'kind') s.params.order = 'as-is';
  };
  if (o.attached) {
    const mine = (o.mine ?? []).map((name, i) => ({ id: String(i), name })), said = whereNamed(text, mine);
    took(blankSaid(text, said)); keepOrder(said); settle();
    return said.length ? { take: openFor(text, mine, null, joins).map(f => Number(f.id)) } : {};
  }
  /* files put together by name are shown in the order they come out in */
  const { byName } = await import('../bricks/kinds'), sorted = () => { if (plan.steps.some(s => s.step === 'combine' && s.params.order === 'name')) plan.files = [...plan.files].sort(byName); };
  const said = whereNamed(text, o.open), found = plan.files.filter(f => !tabOf(f.path)), foundSaid = whereNamed(text, found.map(f => ({ id: f.path, name: f.name })));
  /* "all invoices except beta.pdf": never the one left out */
  const files = found.filter(f => !foundSaid.some(s => s.not && s.file.id === f.path));
  took(blankSaid(text, said)); keepOrder(said);
  if (plan.files.length && !said.length) { took(blankFound(text, plan.files.map(f => f.name))); if (foundSaid.length) { took(blankSaid(text, foundSaid)); keepOrder(foundSaid); } }
  settle();
  /* "also add page numbers": the files of the plan before */
  if (on && o.last && !said.length && !namesOthers(text)) {
    const was = o.last.plan;
    if (was.attached || was.files.length) { plan.attached = was.attached; plan.files = was.files; plan.questions = plan.questions.filter(q => !asksWhich(q)); return was.attached ? { from: o.last.id, on } : { on }; }
  }
  const chosen = openFor(text, o.open, o.front, joins), here = !namesOthers(text) && /\b(this|these|it|them|both)\b/i.test(text), but = said.some(s => s.not);
  if (chosen.length || but) { plan.files = [...chosen.map(openCite), ...(here || but || said.length ? [] : files.filter(f => !chosen.some(c => c.name === f.name)))]; plan.questions = plan.questions.filter(q => !asksWhich(q)); }
  else plan.files = joins && foundSaid.filter(s => !s.not).length > 1 ? inOrder(text, foundSaid.filter(s => !s.not)).files.map(x => files.find(f => f.path === x.id)!) : [...plan.files.filter(f => tabOf(f.path)), ...files];
  sorted();
  return { on };
}

/** The workbook in front in Sheets, as it is now. */
const sheetNow = async () => (document.querySelector('body > .sheetapp:not([hidden])') ? (await import('../office/sheet')).sheetInFront() : null);
/* the last workbook read for a question, so the next question about it is quick */
let lastBook: AskBook | null = null;
const wordsOf = (r?: Reply): string => !r ? '' : r.kind === 'answer' || r.kind === 'say' || r.kind === 'none' || r.kind === 'steps' ? r.text : r.kind === 'multi' ? r.parts.map(p => wordsOf(p.reply)).join(' ') : r.kind === 'summary' ? r.lines.map(l => l.text).join(' ') : r.kind;
/** The chat so far, short, for a model to follow it: the last six messages before the question being asked (which is
 *  sent as the question, not twice), each line cut to 300 characters, and none with words aimed at AI tools. */
export function historyOf(msgs: Msg[], aimed: (s: string) => boolean): string {
  return (msgs.at(-1)?.who === 'me' ? msgs.slice(0, -1) : msgs).slice(-6).map(m => m.who === 'me' ? `Person: ${m.text ?? ''}` : `PDFBrick: ${wordsOf(m.reply)}`).map(x => x.slice(0, 300)).filter(x => !aimed(x)).join('\n');
}
/* read by a screen reader, not shown (no class for it in the styles) */
const HIDDEN = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap';
/** The workbooks a question may be about: the one open in Sheets, else those in the indexed folders whose name it says. */
async function booksFor(text: string): Promise<AskBook[]> {
  const open = await sheetNow();
  const [{ isBook, readBook, booksInOrder }, { terms }] = await Promise.all([import('./book-ask'), import('./find')]);
  const said = new Set(terms(text.replace(/[_-]+/g, ' '))), low = text.toLowerCase(), words = (n: string) => terms(n.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' '));
  const named = (await indexDocs()).filter(d => isBook(d.name)).map(d => ({ d, w: words(d.name), whole: low.includes(d.name.toLowerCase()) })).filter(x => x.whole || (x.w.length > 0 && x.w.every(w => said.has(w)))).sort((a, b) => Number(b.whole) - Number(a.whole) || b.w.length - a.w.length || (b.d.modified ?? 0) - (a.d.modified ?? 0)).slice(0, 3);
  const out: { book: AskBook; whole: boolean; words: string[] }[] = [];
  for (const { d, w, whole } of named) {
    if (lastBook?.path !== d.path || lastBook.modified !== d.modified) try { lastBook = { name: d.name, path: d.path, modified: d.modified, sheets: readBook(d.name, await readFor(d.path)) }; } catch { continue; }
    out.push({ book: lastBook, whole, words: w });
  }
  /* a file named comes before the one open, unless its name is only a heading of the open one */
  return booksInOrder(open, out);
}

/** Why a question about the file on screen is not answered: its author does not let an AI read it. '' when it is. */
export async function shutHere(text: string): Promise<string> {
  const id = state.atStart ? null : state.activeDoc; if (!id || may(id, 'ai')) return '';
  const [{ aboutFront }, { docAsk }] = await Promise.all([import('../mindbot/remote'), import('./here')]);
  return aboutFront(text) || docAsk(text) ? refused('ai', rightsOf(id)) : '';
}

const pageCache: { key: string; texts: Map<number, string> } = { key: '', texts: new Map() };
/** The file open now, for "go to chapter 2" and "summarize this chapter": a PDF (or a book) in the reader. */
export async function hereNow(): Promise<(Here & { current: number }) | undefined> {
  const [{ state, controller, renderer, refresh, shownName }] = await Promise.all([import('../app/state')]);
  const id = state.activeDoc;
  /* (a file no AI may read is not Ask's to read) */
  if (!id || state.atStart || !may(id, 'ai')) return undefined;
  const doc = controller.list().find(d => d.id === id), rev = controller.current(id);
  if (!doc || !rev) return undefined;
  /* page text is read once for each version of the file */
  const key = `${id}:${rev.id}`;
  if (pageCache.key !== key) { pageCache.key = key; pageCache.texts = new Map(); }
  const texts = pageCache.texts;
  const { pageTextRead } = await import('../text/page-text');
  return {
    /* (the name the tab shows: a Word or PowerPoint file is letter.docx, not the PDF it is shown as) */
    name: shownName(doc), rev: key, pages: rev.pageCount, current: state.currentPage,
    outline: async () => (await import('../tools/_bookmarks')).readMarks(renderer, rev.bytes),
    /* (loaded first: a Word or PowerPoint file open in Edit has not been drawn by the PDF engine yet, and a changed file
       may be there as it was before the change) */
    text: async p => { let x = texts.get(p); if (x === undefined) { await renderer.sync(id, rev.id, rev.bytes); x = await pageTextRead(id, p); texts.set(p, x); } return x; },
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
type Starter = { say?: string; label: string; run?: (a: HTMLElement) => unknown; write?: Action; fill?: string; icon?: string };
const LANG_FILES = import.meta.glob<{ default: Record<string, Entry> }>('../i18n/*.json');
/** A label the app wrote in its own language, in English again: Ask speaks English, and its suggestions come from the
 *  app's own list. A label with values in it (3 tests fail) is matched by the wording round them. */
export function inEnglish(label: string, words: Record<string, Entry>): string {
  const forms = (e: Entry) => (typeof e === 'string' ? [e] : Object.values(e)), said = label.replace(/[\u2066-\u2069]/g, '');
  /* (of two English wordings with one translation, a suggestion is the fuller one: Mark it, not Mark; then the shorter word) */
  const same = Object.entries(words).filter(([k, e]) => !k.includes('|') && forms(e).includes(said)).map(([k]) => k), count = (k: string) => k.split(' ').length;
  if (same.length) return same.sort((a, b) => count(b) - count(a) || a.length - b.length)[0];
  let best = '', most = 0;
  for (const [k, e] of Object.entries(words)) for (const f of forms(e)) {
    const text = f.replace(/\{\w+\}/g, '').length; if (text <= most) continue;
    const names = [...f.matchAll(/\{(\w+)\}/g)].map(m => m[1]);
    const m = new RegExp(`^${f.split(/\{\w+\}/).map(x => x.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')).join('(.+?)')}$`, 's').exec(said); if (!m) continue;
    const v = Object.fromEntries(names.map((n, i) => [n, m[i + 1]])), [one, other = one] = k.split('|'), needs = /\{n\}/.test(one) && !names.includes('n');
    /* (a wording such as "one test fails" leaves the number out: it is 1, or 2 in Arabic) */
    if (needs) v.n = f === (e as Record<string, string>).two ? '2' : '1';
    best = en(v.n === '1' ? one : other, v); most = text;
  }
  return best || label;
}
async function startersNow(here?: Here & { current: number }): Promise<Starter[]> {
  const out: Starter[] = [];
  const { state } = await import('../app/state');
  /* in Sheets: what can be asked of this workbook, with its own headings */
  const book = await sheetNow();
  if (book) {
    const [{ gridOf }, { bookCalc }] = await Promise.all([import('./book-ask'), import('../office/book-calc')]);
    const g = gridOf(book.sheets[book.at], bookCalc(() => book.sheets)), n = g?.cols.find(c => c.kind === 'number' && !c.id), by = g?.cols.find(c => c.kind === 'text');
    const qs = [...(n ? [`total ${n.head}`, ...(by ? [`average ${n.head} by ${by.head}`, `which ${by.head} has the highest ${n.head}?`] : [])] : []), 'what is in this workbook?', 'are there any errors in this workbook?'];
    return qs.map(q => ({ say: q, label: q.charAt(0).toUpperCase() + q.slice(1) }));
  }
  /* in Edit: what can be done to the text where the cursor is */
  if (state.workspace === 'edit') {
    const { ICONS } = await import('../ai/assistant');
    const W: [Action, string, string?][] = [['improve', en('Improve writing')], ['grammar', en('Check grammar')], ['summarize', en('Summarize')], ['translate', en('Translate…'), 'translate into '], ['continue', en('Continue writing')], ['facts', en('Review claims')], ['write', en('Write a document…'), 'write ']];
    return W.map(([a, label, fill]) => ({ label, write: fill ? undefined : a, fill, icon: ICONS[a] }));
  }
  if (here) {
    const { chapters } = await import('./here');
    const list = await chapters(here).catch(() => []);
    out.push({ say: 'summarize this file', label: en('Summarize this file') });
    if (list.length >= 2) { out.push({ say: 'summarize this chapter', label: en('Summarize this chapter') }); out.push({ say: 'go to the next chapter', label: en('Go to the next chapter') }); }
    else out.push({ say: 'summarize this page', label: en('Summarize this page') });
  }
  try {
    const [{ collect }, { currentLang }] = await Promise.all([import('../onboard/suggest'), import('../i18n/i18n')]);
    const words = (await LANG_FILES[`../i18n/${currentLang()}.json`]?.())?.default ?? {};
    for (const sg of (await collect()).slice(0, here ? 3 : 5)) out.push({ label: inEnglish(sg.label, words), run: sg.run });
  } catch { /* no suggestions here */ }
  if (!here) out.push({ say: 'what can you do', label: en('What can you do?') });
  return out;
}

/** The replies that state facts end with a caveat: how they were made, and that they can be wrong. */
const CAVEAT = new Set(['answer', 'summary', 'sum', 'files', 'hits', 'compare', 'multi', 'book']);
function caveat(m: Msg): string {
  const k = m.reply?.kind ?? '', v = m.via;
  const line = k === 'written' && m.reply?.kind === 'written' && m.reply.offline ? en('Checked on this PC by rules, with no model. It can miss mistakes.')
    : k === 'written' ? en('Written by {name}. Read it before you use it.', { name: v?.name ?? en('the model') })
    : k === 'say' && v ? en('Written by {name}, not from your files.', { name: v.name })
    : !CAVEAT.has(k) ? '' : v?.leaves ? en('Sent to {name} after you pressed Send. Can be inaccurate: check the source.', { name: v.name })
    : en('Fully offline, so answers can be inaccurate. Check the source.');
  return line ? `<small class="chatcaveat">${esc(line)}</small>` : '';
}
/** How the reply was worked out: folded, opened with a click (never on hover). */
function why(m: Msg): string {
  if (!m.why?.length) return '';
  /* (a reply by MindBot says so where its working is: the pilot is never mistaken for Ask) */
  const who = m.by === 'mindbot' ? `${esc(en('MindBot'))} · ` : '';
  return `<details class="chatwhy"><summary>${who}${esc(en('Worked out in {ms}', { ms: (m.ms ?? 0) < 1000 ? `${Math.max(1, m.ms ?? 0)} ms` : `${((m.ms ?? 0) / 1000).toFixed(1)} s` }))}</summary><ol>${m.why.map(x => `<li>${esc(x)}</li>`).join('')}</ol></details>`;
}

let panel: HTMLElement | null = null;
/** Closes Ask's panel (the AI switch turned off). `book`: only when it is open for a notebook (Notes closes). */
export function closeChat(o: { book?: boolean } = {}) { if (o.book && !bookNow) return; if (panel?.isConnected && panel.classList.contains('open')) panel.querySelector<HTMLButtonElement>('[data-close]')?.click(); }
/** When the AI switch is Off, Ask does not open: a short line says where to turn it on. */
function switchedOff(): boolean {
  if (askOn()) return false;
  /* Ask is muted for now: nothing to turn on, so no line */
  if (askMuted()) return true;
  void Promise.all([import('../app/dom'), import('../i18n/i18n')]).then(([m, { t }]) => m.toast(t('AI is off. Turn it on in Settings, Intelligence.')));
  return true;
}
/** Notes hands Ask its notebook (notes/askpanel.ts): Ask then reads that notebook's pages and sources, and an answer can
 *  go into the page. */
let bookNow: Book | null = null;
let sayIt: ((q: string) => void) | null = null;
/** A source in a notebook: a page of it, or a file attached to it. */
const inBook = (path: string) => path.startsWith('note:') || path.startsWith('src:');
/** The Ask button and Ctrl+.: open the panel, or close it when it is open. */
export function toggleChat(o: { keyboard?: boolean } = {}) {
  if (switchedOff()) return;
  if (panel?.isConnected && panel.classList.contains('open')) {
    /* under a full-window view it is open and not seen: it comes to the front, as the press asked (last in the page shows
       over such a view) */
    if (getComputedStyle(panel).visibility === 'hidden') { document.body.append(panel); panel.querySelector<HTMLInputElement>('[data-say]')?.focus(); return; }
    panel.querySelector<HTMLButtonElement>('[data-close]')?.click(); return;
  }
  openChat(o);
}
/** Ask PDFBrick, a panel at the side of every screen: what you are reading stays in view. From the keyboard (Ctrl+.)
 *  it opens at once; from a click it slides in. */
export function openChat(o: { keyboard?: boolean; write?: Write; /** the text in Edit to work on, taken before the panel took the focus */ spot?: Spot | null; /** opened in Notes, for the notebook shown */ book?: Book; /** asked at once */ say?: string } = {}) {
  if (switchedOff()) return;
  /* (open for something else, under Notes: it opens anew for the notebook) */
  if (o.book && o.book !== bookNow) closeChat();
  if (panel?.isConnected && panel.classList.contains('open')) {
    if (o.write || o.spot) startWrite?.({ ...o.write, spot: o.write?.spot ?? o.spot ?? null });
    if (o.say) { sayIt?.(o.say); return; }
    if (!o.write?.action) panel.querySelector<HTMLInputElement>('[data-say]')?.focus();
    return;
  }
  /* (one still sliding away goes: its buttons would answer twice) */
  panel?.remove();
  const el = document.createElement('aside');
  panel = el; bookNow = o.book ?? null;
  const bk = bookNow;
  el.className = 'askpanel';
  el.setAttribute('aria-label', en('Ask PDFBrick'));
  el.innerHTML = `<header><div class="asktitle"><h2>${esc(en('Ask PDFBrick'))} <span class="askpilot" title="${esc(en('Ask is a pilot in this release: it will get better in the next ones.'))}">${esc(en('Pilot'))}</span></h2><button class="askmodel press" data-model aria-haspopup="menu" aria-expanded="false"><i></i><span data-sub>${esc(en('Fully offline chatbot'))}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg></button></div><span class="askwhere" data-where></span>
      <button class="iconbtn press" data-howwork aria-label="${esc(en('How Ask PDFBrick works'))}" title="${esc(en('How Ask PDFBrick works'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5v.7M12 17h.01"/></svg></button>
      <button class="iconbtn press" data-tips aria-label="${esc(en('Tips: where to change things'))}" title="${esc(en('Tips: where to change things'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/></svg></button>
      <button class="iconbtn press" data-settings aria-expanded="false" aria-label="${esc(en('Ask settings'))}" title="${esc(en('Ask settings'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg></button>
      <button class="iconbtn press" data-clear aria-label="${esc(en('Clear the chat'))}" title="${esc(en('Clear the chat'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg></button>
      <button class="iconbtn press" data-close aria-label="${esc(en('Close'))}" title="${esc(en('Close'))} (Esc)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>
    <div class="asktabs" role="tablist" aria-label="${esc(en('Ask'))}"><button role="tab" class="press" data-tab="chat" aria-selected="true">${esc(en('Chat'))}</button><button role="tab" class="press" data-tab="memory" aria-selected="false">${esc(en('Memory'))}</button><button role="tab" class="press" data-tab="academy" aria-selected="false">${esc(en('Academy'))}</button></div>
    <section class="askbookbar" data-bookbar aria-label="${esc(en('What Ask reads here'))}" hidden></section>
    <div class="askmenu" role="menu" data-menu hidden></div>
    <section class="askpane" data-pane="memory" role="tabpanel" hidden></section>
    <section class="askpane" data-pane="academy" role="tabpanel" hidden></section>
    <section class="asksheet" data-sheet aria-label="${esc(en('Ask settings'))}" hidden></section>
    <section class="asksetup" data-setupcard aria-label="${esc(en('Set up'))}" hidden></section>
    <div class="chatlog"></div>
    <div data-said role="status" aria-live="polite" style="${HIDDEN}"></div>
    <form class="chatbar"><button type="button" class="iconbtn press" data-attach aria-label="${esc(en('Attach files'))}" title="${esc(en('Attach files'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
      <div class="askbox"><div class="ghost" aria-hidden="true"><span class="typed"></span><span class="rest"></span></div>
      <input data-say autocomplete="off" spellcheck="false" placeholder="${esc(en('Ask, search or say what to do…'))}" aria-label="${esc(en('Message'))}"></div>
      <button class="iconbtn primary press" data-send aria-label="${esc(en('Send'))}" title="${esc(en('Send'))} (Enter)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button></form>
    <small class="chatwhat" data-what></small>
    <p class="askfoot"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/></svg>${esc(en('Ask can be wrong. Check what matters.'))}</p>`;
  document.body.append(el);
  /* a click slides it in; a key press shows it at once (a keyboard action is never slowed by motion) */
  el.classList.toggle('instant', !!o.keyboard);
  requestAnimationFrame(() => el.classList.add('open'));
  document.body.classList.add('asking');
  /* (MindBot chosen: its worker starts now and loads what answering needs, while the person types) */
  void import('../mindbot/client').then(c => c.warm()).catch(() => { /* it starts with the first question instead (no worker here) */ });
  document.querySelectorAll('[data-act="suggest"], [data-r="ask"], .nb-askbtn').forEach(b => b.setAttribute('aria-pressed', 'true'));
  if (bk) { const bar = el.querySelector<HTMLElement>('[data-bookbar]')!; bar.hidden = false; void bk.strip(bar); }
  /* Chat, Memory and Academy (MindBot's three, trial): Memory and Academy are MindBot's own (src/mindbot/mind-ui.ts), and
     Ask's own Memory window stays one button away */
  const tab = async (to: string) => {
    for (const b of el.querySelectorAll<HTMLElement>('[data-tab]')) b.setAttribute('aria-selected', String(b.dataset.tab === to));
    for (const x of el.querySelectorAll<HTMLElement>('.chatlog, .chatbar, [data-what], .askfoot, .asksetup, .askbookbar')) x.style.display = to === 'chat' ? '' : 'none';
    for (const p of el.querySelectorAll<HTMLElement>('[data-pane]')) p.hidden = p.dataset.pane !== to;
    if (to === 'chat') { el.querySelector<HTMLInputElement>('[data-say]')?.focus(); return; }
    const pane = el.querySelector<HTMLElement>(`[data-pane="${to}"]`)!;
    pane.innerHTML = `<div data-mbbox><p class="hint">${esc(en('Reading what MindBot keeps…'))}</p></div>`;
    await (await import('../mindbot/mind-ui')).fillMind(pane.querySelector<HTMLElement>('[data-mbbox]')!, to === 'academy' ? 'academy' : 'memory', { start: true });
  };
  el.querySelector('.asktabs')!.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]'); if (b) void tab(b.dataset.tab!); });
  const log = el.querySelector<HTMLElement>('.chatlog')!, input = el.querySelector<HTMLInputElement>('[data-say]')!;
  const typed = el.querySelector<HTMLElement>('.typed')!, rest = el.querySelector<HTMLElement>('.rest')!, what = el.querySelector<HTMLElement>('[data-what]')!;
  let msgs = thread(), files: { name: string; bytes: Uint8Array }[] = [], kinds: Partial<Record<Kind, number>> = {};
  /* a note Ask noticed while the panel is open shows at once (the listener goes when the panel does) */
  const fresh = () => { if (!el.isConnected) { removeEventListener('pdfbrick:ask-thread', fresh); return; } msgs = thread(); void draw(); };
  addEventListener('pdfbrick:ask-thread', fresh);
  let starters: Starter[] = [];
  /* the text in Edit that writing works on: the selection or paragraph last used there (the input takes the focus) */
  let spot: Spot | null = o.write?.spot ?? o.spot ?? null, after = o.write?.after;
  let chosen: Awaited<ReturnType<typeof chosenModel>> = null;
  const switcher = el.querySelector<HTMLButtonElement>('[data-model]')!, menu = el.querySelector<HTMLElement>('[data-menu]')!;
  /* what the choice needs and where to type, until it is set up and closed (ask-setup.ts) */
  const drawSetup = async () => {
    const S = await import('./ask-setup'), s = await S.setupNow().catch(() => null), box = el.querySelector<HTMLElement>('[data-setupcard]')!;
    box.hidden = !S.setupShown(s);
    if (s && !box.hidden) box.innerHTML = S.setupHtml(s);
  };
  const desktopNow = () => '__TAURI_INTERNALS__' in window;
  /* the line under the title: who answers, MindBot on this PC or the model chosen */
  const showModel = async () => {
    chosen = await chosenModel().catch(() => null);
    el.querySelector<HTMLElement>('[data-sub]')!.textContent = agentOn() ? en('Your agent · Ask answers offline') : !chosen ? (state.prefs.aiMode !== 'offline' && desktopNow() ? en('Not set up · answers offline') : en('Fully offline chatbot')) : en('{name} connected', { name: chosen.name });
    switcher.classList.toggle('on', !!chosen || agentOn()); switcher.classList.toggle('leaves', !!chosen?.leaves);
    await drawSetup();
  };
  modelChanged = () => { void showModel(); usesLine(); };
  void showModel();
  const modelOptions = async (settingsRow = true) => {
    const C = await import('../ai/client');
    const p = state.prefs, desk = C.desktopApp();
    await C.loadAskFirst();
    const ready = (mode: typeof p.aiMode) => desk && !C.notReady({ ...p, aiMode: mode });
    const L = C.target({ ...p, aiMode: 'local' })!, K = C.target({ ...p, aiMode: 'connected' })!, key = K.provider === 'custom' || await C.hasKey(K.provider);
    const opt = (mode: typeof p.aiMode | 'agent', icon: string, title: string, line: string) => `<button role="menuitemradio" class="askopt press" data-mode="${mode}" aria-checked="${(agentOn() ? 'agent' : p.aiMode) === mode}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><span><b>${esc(title)}</b><small>${esc(line)}</small></span><svg class="askcheck" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7 10 17l-5-5"/></svg></button>`;
    const later = (mode: typeof p.aiMode, line: string) => (!desk ? en('In the desktop app') : ready(mode) && (mode !== 'connected' || key) ? line : en('Not set up yet'));
    return opt('offline', '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', en('Offline'), en('Nothing leaves this PC'))
      + opt('local', '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', en('Local AI'), later('local', `${L.model} · ${L.leaves ? en('on your network') : en('stays on this PC')}`))
      + opt('connected', '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>', K.name, later('connected', `${K.model} · ${C.askFirst() ? en('asks first for text from your files') : en('sends without asking')}`))
      + opt('agent', '<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 8V4M9 13h.01M15 13h.01M2 13v2M22 13v2"/>', en('Your agent'), desk ? en('Claude or another AI app uses PDFBrick\'s tools. You type in that app.') : en('In the desktop app'))
      + (settingsRow ? `<button role="menuitem" class="askopt askset press" data-aisettings><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg><span><b>${esc(en('Settings ▸ Intelligence'))}</b></span></button>` : '');
  };
  const drawMenu = async () => { menu.innerHTML = await modelOptions(); };
  const toggleMenu = async (show = menu.hidden) => {
    if (show) await drawMenu();
    menu.hidden = !show; switcher.setAttribute('aria-expanded', String(show));
    if (show) menu.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  };
  /* a menu is moved through with the arrow keys, Home and End; Tab leaves it */
  menu.addEventListener('keydown', e => {
    const items = [...menu.querySelectorAll<HTMLElement>('[role^="menuitem"]')], at = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Tab') { void toggleMenu(false); return; }
    const to = e.key === 'ArrowDown' ? (at + 1) % items.length : e.key === 'ArrowUp' ? (at - 1 + items.length) % items.length : e.key === 'Home' ? 0 : e.key === 'End' ? items.length - 1 : -1;
    if (to < 0 || !items.length) return;
    e.preventDefault(); items[to].focus();
  });
  /* Ask settings: the model for writing, how much of the files an answer looks at, what Ask may read, send and do, and what it has learned */
  const sheet = el.querySelector<HTMLElement>('[data-sheet]')!, gear = el.querySelector<HTMLElement>('[data-settings]')!;
  const drawSheet = async () => {
    const [S, F, C] = await Promise.all([import('./ask-settings'), import('../search/folders'), import('../ai/client')]);
    await C.loadAskFirst();
    const a = S.askSettings(), desk = '__TAURI_INTERNALS__' in window;
    await showModel();
    const seg = (key: string, list: [string | number, string][], now: string | number) => `<div class="seg asksegs" role="group">${list.map(([v, l]) => `<button class="press" data-askset="${key}" data-v="${v}" aria-pressed="${v === now}">${esc(l)}</button>`).join('')}</div>`;
    const rowOf = (label: string, ctl: string) => `<div class="askrow"><span>${esc(label)}</span>${ctl}</div>`;
    const folders = desk ? [...new Set((await F.indexed().catch(() => [])).map(e => e.folder))].sort() : [];
    const tick = (on: boolean) => `<svg viewBox="0 0 24 24" aria-hidden="true">${on ? '<path d="M20 7 10 17l-5-5"/>' : '<path d="M6 6l12 12M18 6 6 18"/>'}</svg>`;
    const sends = agentOn() ? en('PDFBrick sends nothing. Your agent can read the files you allow it, and its app may send that text to its own provider.') : !chosen ? en('Nothing. Everything stays on this PC.') : chosen.leaves ? en('Your question with the lines that fit it, or the text you write with, to {name}.', { name: chosen.name }) : en('Nothing leaves this PC: the model runs on it.');
    sheet.innerHTML = `<div class="askshead"><h3>${esc(en('Ask settings'))}</h3><button class="iconbtn press" data-sheetx aria-label="${esc(en('Close'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>
      <section><h4>${esc(en('Model'))}</h4><div class="askopts" role="radiogroup">${await modelOptions(false)}</div>
        ${rowOf(en('Passages per answer'), seg('passages', [[3, '3'], [6, '6'], [10, '10']], a.passages))}
        <small class="chatmeta">${esc(en('A model chosen here answers your questions and writes. Finding files, sums and flows are done on this PC.'))}</small></section>
      <section><h4>${esc(en('Files'))}</h4>
        <p class="asklbl">${esc(en('Reads'))}</p>
        <ul class="askfolders">${folders.map(f => `<li><label><input type="checkbox" role="switch" data-folder="${esc(f)}" ${a.skip.includes(f) ? '' : 'checked'}><span dir="ltr">${esc(f)}</span></label></li>`).join('') || `<li class="chatmeta">${esc(desk ? en('No folders indexed yet.') : en('Folders are read in the desktop app.'))}</li>`}
          <li class="askfixed">${tick(true)}${esc(en('The file open now'))}</li><li class="askfixed">${tick(true)}${esc(en('Files you attach with +'))}</li></ul>
        ${desk ? `<button class="secondary press" data-folders>${esc(en('Add folders…'))}</button>` : ''}
        <p class="asklbl">${esc(en('Sends'))}</p><p class="askline">${esc(sends)}</p>
        ${chosen?.leaves ? `<ul class="askfolders"><li><label><input type="checkbox" role="switch" data-askfirst ${C.askFirst() ? 'checked' : ''}><span>${esc(en('Ask before sending text from my files'))}</span></label></li></ul>` : ''}
        <p class="asklbl">${esc(en('Acts'))}</p><p class="askline">${esc(en('Flows run only when you press Run. Your text changes only when you press Replace or Insert below, and Undo takes it back.'))}</p>
        <p class="asklbl">${esc(en('Your agent (MCP)'))}</p><p class="askline">${esc(agentOn() ? en('On. Talk to it in its own app: it can use PDFBrick\'s tools once PDFBrick is in its settings.') : en('Off. Choose Your agent above to let an AI app on this PC use PDFBrick\'s tools.'))}</p><button class="secondary press" data-aisettings>${esc(en('Set up'))}</button></section>
      <section><h4>${esc(en('Answers'))}</h4>
        <p class="askline">${esc(en('MindBot answers, on this PC. What it keeps and learns is in its Memory and Academy tabs.'))}</p></section>`;
  };
  const toggleSheet = async (show = sheet.hidden) => {
    if (show) { void toggleMenu(false); sheet.style.top = `${el.querySelector('header')!.offsetHeight}px`; await drawSheet(); }
    sheet.hidden = !show; gear.setAttribute('aria-expanded', String(show));
    if (show) sheet.querySelector<HTMLElement>('[data-sheetx]')?.focus(); else gear.focus();
  };
  sheet.addEventListener('change', async e => {
    const t = e.target as HTMLInputElement, S = await import('./ask-settings');
    if (t.dataset.askfirst !== undefined) {
      try { t.checked = await (await import('../ai/client')).setAskFirst(t.checked); } catch (err) { t.checked = !t.checked; toast(String(err), 'bad'); }
      shown(); await drawSheet();
      sheet.querySelector<HTMLElement>('[data-askfirst]')?.focus();
      return;
    }
    if (t.dataset.folder !== undefined) { const skip = new Set(S.askSettings().skip); if (t.checked) skip.delete(t.dataset.folder); else skip.add(t.dataset.folder); S.setAskSettings({ skip: [...skip] }); }
  });
  const toSettings = () => { void toggleMenu(false); state.workspace = 'settings'; refresh('chrome', 'workspace'); setTimeout(() => document.getElementById('set-intelligence')?.scrollIntoView({ block: 'start' }), 300); };
  /* what writing will work on, said under the box (only in Edit) */
  const usesLine = () => {
    if (files.length) return;
    const n = !bk && state.workspace === 'edit' && spot?.host.isConnected ? (spot.text.match(/\S+/g) ?? []).length : 0;
    what.textContent = n ? enN(n, 'Works on {n} word where the cursor is', 'Works on {n} words where the cursor is') : '';
  };
  const onSel = () => { if (!writing) return; const s = writing.capture(); if (s) { spot = s; usesLine(); } };
  let writing: typeof import('../ai/assistant') | null = null;
  void import('../ai/assistant').then(m => { writing = m; usesLine(); });
  document.addEventListener('selectionchange', onSel);
  usesLine();

  const bubble = async (m: Msg) => `<div class="msg ${m.who === 'me' ? 'mine' : 'them'}" data-id="${m.id}">${m.who === 'pb' ? why(m) : ''}${await body(m)}${bk && canKeep(m) ? `<div class="chatbtns"><button class="secondary press" data-topage="${m.id}">${esc(en('Save to page'))}</button></div>` : ''}${m.learned && !m.learned.declined ? `<small class="chatmeta asklearned"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a4 4 0 0 0-4 4v1a4 4 0 0 0-2 7.4V17a4 4 0 0 0 6 3.5A4 4 0 0 0 18 17v-1.6A4 4 0 0 0 16 8V7a4 4 0 0 0-4-4z"/></svg>${m.learned.kept ? esc(en('Learned: “{term}” can mean “{means}”. Remove it in Memory if not.', { term: m.learned.term, means: m.learned.means })) : `${esc(en('Learn that “{term}” can mean “{means}”?', { term: m.learned.term, means: m.learned.means }))} <button class="linkbtn press" data-learnyes="${m.id}">${esc(en('Yes'))}</button> <button class="linkbtn press" data-learnno="${m.id}">${esc(en('No'))}</button>`}</small>` : ''}${m.hint ? `<small class="chatmeta">${esc(m.hint)}</small>` : ''}${m.who === 'pb' ? caveat(m) : ''}</div>`;
  /* the log is drawn anew each time, so it is not a live region: the newest reply alone is read out, once */
  const readOut = (m?: Msg) => {
    const box = el.querySelector<HTMLElement>('[data-said]'), at = m?.who === 'pb' ? log.querySelector<HTMLElement>(`[data-id="${m.id}"]`) : null;
    if (box && at) box.textContent = (at.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 600);
  };
  const draw = async () => {
    /* the day's first words (a date you gave, your birthday, the time of day), once a day and the same all day */
    const T = await import('./talk'), V = await import('./voice');
    const first = V.talkOn() ? T.opener() : null;
    const hello = msgs.length ? (first && msgs[msgs.length - 1].at < new Date().setHours(0, 0, 0, 0) ? `<div class="msg them">${esc(first)}</div>` : '') : `<div class="msg them">${first ? `${esc(first)} ` : ''}${esc(bk ? en('Hi. Ask me about this notebook and its sources, or tell me what to do.') : say('Hi. Ask me about your files, or tell me what to do with them.'))}</div>`;
    const writing = starters.some(x => x.icon);
    const sug = starters.length ? `<div class="msg them sugg"><small class="chatmeta">${esc(writing ? en('For the text where the cursor is') : en('For what you are doing'))}</small><div class="sugglist${writing ? ' suggwrite' : ''}">${starters.map((x, i) => `<button class="sugg-item press" data-sugg="${i}">${x.icon ? `<svg viewBox="0 0 24 24" aria-hidden="true">${x.icon}</svg>` : ''}${esc(x.label)}</button>`).join('')}</div></div>` : '';
    log.innerHTML = (msgs.length ? (await Promise.all(msgs.map(bubble))).join('') : '') + hello + sug;
    log.scrollTop = log.scrollHeight;
  };
  /* the label, and (for another file) the suggestions under the chat: a page turned changes only the label */
  const where = async (all = true) => {
    const book = bk ? null : await sheetNow().catch(() => null), h = book || bk ? undefined : await hereNow().catch(() => undefined);
    const box = el.querySelector<HTMLElement>('[data-where]');
    if (box) box.textContent = book ? [...new Set([book.name, book.sheets[book.at]?.name])].filter(Boolean).join(' · ') : h ? en('{file} · page {n}', { file: h.name, n: h.current + 1 }) : '';
    if (!all) return;
    starters = bk ? [] : await startersNow(h).catch(() => []);
    void draw();
  };
  let shownDoc = state.activeDoc, whereTimer = 0;
  whereChanged = () => {
    clearTimeout(whereTimer);
    whereTimer = window.setTimeout(() => { const other = state.activeDoc !== shownDoc; shownDoc = state.activeDoc; void where(other); }, 250);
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
  if (draft && !input.value) { input.value = draft; ghost(); }
  input.focus();

  const close = () => {
    draft = input.value;
    el.classList.remove('open'); document.body.classList.remove('asking');
    document.querySelectorAll('[data-act="suggest"], [data-r="ask"], .nb-askbtn').forEach(b => b.setAttribute('aria-pressed', 'false'));
    bookNow = null; sayIt = null;
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('selectionchange', onSel);
    startWrite = null; modelChanged = null; whereChanged = null;
    /* what was attached and the workbook last read are let go with the panel */
    given.clear(); spots.clear(); lastBook = null;
    /* a Send window still open for a question here is closed: nothing is sent; a request already sent is stopped */
    if (waiting) void import('../ai/client').then(m => m.dontSend());
    live.forEach(c => c.abort()); live.clear();
    const gone = () => { if (!el.classList.contains('open')) el.remove(); };
    if (el.classList.contains('instant') || matchMedia('(prefers-reduced-motion: reduce)').matches) gone(); else setTimeout(gone, 220);
    ([...document.querySelectorAll<HTMLElement>('body > .sheetapp:not([hidden]) [data-c="ask"], body > .noteapp .nb-askbtn')].at(-1) ?? document.querySelector<HTMLElement>('[data-r="ask"]:not([hidden]), [data-act="suggest"]:not([hidden])'))?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !el.contains(document.activeElement) || document.querySelector('.dialog-wrap, .studio:not([hidden])')) return;
    e.preventDefault(); e.stopPropagation();
    if (!menu.hidden) { void toggleMenu(false); switcher.focus(); } else if (!sheet.hidden) void toggleSheet(false); else close();
  };
  let waiting = false;
  /* Clear pressed: an answer to a question from before it is not shown */
  let cleared = 0;
  /* the requests to a model still running for this panel: closing it stops them (H1-11b) */
  const live = new Set<AbortController>();
  const held = (outer?: AbortSignal) => {
    const c = new AbortController(); live.add(c);
    if (outer?.aborted) c.abort(); else outer?.addEventListener('abort', () => c.abort(), { once: true });
    return c;
  };
  document.addEventListener('keydown', onKey, true);

  /* the chat so far, short, for a model to follow the conversation */
  /* (an earlier answer quoted from a file can carry words aimed at AI tools: such a line is left out, as in passages) */
  const before = async () => historyOf(msgs, (await import('./hidden')).aimedAtAI);
  /** A writing action on the text where the cursor is (Edit), answered as a message with Replace and Insert below. */
  const writeIt = async (action: Action, opts: { lang?: string; ask?: string }, said: string) => {
    if (el.querySelector<HTMLButtonElement>('[data-send]')!.disabled) return;
    const since = cleared;
    const A = writing ?? await import('../ai/assistant');
    const at = A.capture() ?? spot; if (at) spot = at;
    msgs.push({ id: crypto.randomUUID(), who: 'me', at: Date.now(), text: said }); keep(msgs); starters = []; input.value = ''; ghost(); await draw();
    log.insertAdjacentHTML('beforeend', `<div class="msg them typing" role="status"><span></span><span></span><span></span><b style="${HIDDEN}">${esc(en('PDFBrick is writing'))}</b></div>`);
    log.scrollTop = log.scrollHeight;
    const go = el.querySelector<HTMLButtonElement>('[data-send]')!; go.disabled = true;
    await showModel();
    const pb: Msg = { id: crypto.randomUUID(), who: 'pb', at: Date.now() };
    waiting = true;
    const c = held();
    try {
      /* Check grammar needs no model: with none chosen, MindBot checks the text on this PC by rules (MindBot 87adc12) */
      const offline = action === 'grammar' && at && !(await import('../ai/client')).target() ? await (await import('../mindbot/client')).grammar(at.text).catch(() => null) : null;
      const r = offline ? null : await A.write(action, at, opts, c.signal);
      if (offline && at) {
        pb.reply = { kind: 'written', action, label: offline.issues.length ? en('Grammar checked on this PC') : en('No mistakes found'), text: offline.fixed, short: false,
          replace: offline.fixed !== at.text, offline: true, fixes: offline.issues.slice(0, 20).map(x => ({ said: x.said, fix: x.fix, why: x.why })) };
        spots.set(pb.id, at);
      } else if (r === null) pb.reply = { kind: 'say', text: en('Not sent.') };
      else if ('problem' in r) pb.reply = { kind: 'none', text: en(r.problem), pickModel: r.problem.startsWith('Writing needs a model') };
      else {
        /* a rewrite keeps every number of the text it came from: one that changed is said, and it is not put in its place */
        const kept = at && (action === 'improve' || action === 'grammar' || action === 'translate' || action === 'ask') ? (await import('./facts')).numbersChanged(at.text, r.text, action === 'translate') : null;
        const changed = kept && (kept.gone.length || kept.added.length) ? [kept.gone.length ? en('missing {list}', { list: kept.gone.slice(0, 4).join(', ') }) : '', kept.added.length ? en('new {list}', { list: kept.added.slice(0, 4).join(', ') }) : ''].filter(Boolean).join('; ') : undefined;
        pb.reply = { kind: 'written', action, label: action === 'translate' && opts.lang ? en('Translation into {lang}', { lang: opts.lang }) : WROTE[action], text: r.text, short: r.short, replace: A.replaces(action) && !!at && !changed, changed };
        if (chosen) pb.via = { name: chosen.name, leaves: chosen.leaves };
        if (at) spots.set(pb.id, at);
      }
    } catch (err) { pb.reply = { kind: 'none', text: (err as Error).message ?? String(err) }; }
    finally { waiting = false; live.delete(c); }
    go.disabled = false;
    if (since === cleared) { msgs.push(pb); keep(msgs); await draw(); readOut(pb); }
    input.focus();
  };
  startWrite = w => { if (w.spot) spot = w.spot; if (w.after) after = w.after; if (w.action) begin(w.action); else usesLine(); };
  /* a ribbon button or a chip: started at once, or (translate, write) the words to finish typed for you */
  const begin = (a: Action) => {
    if (a === 'translate' || a === 'write') { input.value = a === 'translate' ? 'translate into ' : 'write '; ghost(); input.focus(); usesLine(); return; }
    void writeIt(a, {}, starters.find(x => x.write === a)?.label ?? ({ improve: en('Improve writing'), grammar: en('Check grammar'), summarize: en('Summarize'), continue: en('Continue writing'), facts: en('Review claims'), ask: en('Rewrite') } as Record<string, string>)[a] ?? a);
  };

  const send = async (text: string, preset?: () => Promise<Reply>) => {
    /* (the chat is kept: a password typed in a request is covered before anything else has it) */
    text = coverSecret(text);
    if (el.querySelector<HTMLButtonElement>('[data-send]')!.disabled) return;
    const since = cleared;
    /* "next", "go on": the next step of the explanation on screen, when one is still to come */
    if (!preset && (await import('./steps')).asksNext(text)) {
      const at = msgs.map(m => m.reply?.kind).lastIndexOf('steps'), r = msgs[at]?.reply;
      if (r?.kind === 'steps' && r.shown < r.steps.length && at === msgs.length - 1) { input.value = ''; ghost(); msgs[at] = { ...msgs[at], reply: { ...r, shown: r.shown + 1 } }; keep(msgs); await draw(); return; }
    }
    /* in Edit, "improve this", "translate into French" or "write a cover letter…" is writing */
    const w = !preset && !files.length && !bk && state.workspace === 'edit' ? (writing ?? await import('../ai/assistant')).writingOf(text) : null;
    if (w) { await writeIt(w.action, { lang: w.lang, ask: w.ask }, text); return; }
    /* "make a deck about…", with a model chosen: a new file, in its own window */
    if (!preset && !files.length && chosen) { const U = await import('../office/make-ui'), mk = U.makingOf(text); if (mk) { input.value = ''; ghost(); void U.openMake(mk.kind, mk.ask); return; } }
    const me: Msg = { id: crypto.randomUUID(), who: 'me', at: Date.now(), text, files: files.map(f => f.name) };
    const mine = files, myKinds = kinds;
    files = []; kinds = {}; what.textContent = ''; input.value = ''; ghost(); starters = [];
    msgs.push(me); keep(msgs); await draw();
    log.insertAdjacentHTML('beforeend', `<div class="msg them typing" role="status"><span></span><span></span><span></span><b style="${HIDDEN}">${esc(en('PDFBrick is writing'))}</b></div>`);
    log.scrollTop = log.scrollHeight;
    const go = el.querySelector<HTMLButtonElement>('[data-send]')!; go.disabled = true;
    try {
      await showModel();
      const A = (await import('./ask-settings')).askSettings();
      const model = !!chosen, via = chosen ? { name: chosen.name, leaves: chosen.leaves } : undefined;
      const { complete } = await import('../ai/client');
      const { meaning } = await import('./meaning');
      const now = bk ? { open: [], front: null } : await openNow(), planned = planBefore(msgs, { now: Date.now(), newFiles: mine.length > 0, open: now.open, front: now.front }), prior = planned && namesAnother(text, planned.plan, now.open) ? null : planned, last = prior?.plan;
      /* the question just before, if it was asked in the last 10 minutes: "and the deposit?" builds on it */
      const earlier = msgs.slice(0, -1).reverse().find(m => m.who === 'me'), prev = earlier && Date.now() - earlier.at < 600_000 ? earlier.text : undefined;
      const lastPb = msgs.slice(0, -1).reverse().find(m => m.who === 'pb'), lastKind = lastPb && Date.now() - lastPb.at < 600_000 ? lastPb.reply?.kind : undefined;
      const steps: string[] = [], t0 = performance.now();
      /* (passages went to the model when it answered at all, also when its answer did not check out) */
      let asked = false;
      const sources: Sources = { why: steps, docs: askDocs, attached: mine, kinds: mine.length ? myKinds : undefined, model, via, ask: async (s, u, schema, stop, plain) => { waiting = true; const c = held(stop); try { const r = await complete(s, u, undefined, undefined, schema, { stop: c.signal, chat: plain }); if (r !== null) asked = true; return r; } finally { waiting = false; live.delete(c); } }, before: A.history ? await before() : undefined, beforePlain: msgs.slice(0, -1).slice(-6).every(m => m.who === 'me' || m.plain || m.reply?.kind === 'none'), shell: async l => (await import('../terminal/terminal')).runLine(l), check: () => void import('./learner').then(m => m.checkFiles(true)), forgetFiles: async () => (await import('./learner')).forgetFiles(), languages: async template => (await import('@tauri-apps/api/core')).invoke('ask_languages', { template }), preparing: () => foldersNow?.indexProgress() ?? null, passages: A.passages, length: A.length, prev, lastKind, wait: chosen?.leaves ? 600_000 : undefined, last: last?.steps, meaning: await meaning(), packs: async () => (await import('./packs')).packDocs(), app: async () => (await import('./app-knows')).appKnows(), books: booksFor, read: readFor, pdfText, here: await hereNow().catch(() => undefined), findHere, tools: toolsFor };
      /* in Notes: this notebook's pages and sources, and the page shown is the open file */
      const got0 = bk ? await bk.docs() : null, page0 = bk?.here();
      if (bk && got0) { const all = bk.allFiles(); Object.assign(sources, { docs: async () => [...got0.docs, ...(all ? await askDocs() : [])], here: page0, findHere: undefined, ...(all ? {} : { books: undefined, preparing: () => null }) }); }
      /* MindBot answers (in its worker, reading only what Ask may read); when it cannot, the reply says so */
      let reply: Reply, by: 'mindbot' | undefined, kept0: string | undefined, plain = false;
      const done = preset ? null : await filesCommand(text, sources);
      const shut = preset || done || mine.length || bk ? '' : await shutHere(text);
      const kept = shut || preset || done || mine.length ? null : await keptAnswer(text, bk ? async () => bk.mark() : openMark, got0?.docs);
      const differs = bk && !preset && !done && !kept && !mine.length ? await bk.changed(text, got0!.docs) : null;
      /* "no, without the page numbers", "the lease instead": the plan just shown is changed, or called off */
      const fix = !preset && !done && !mine.length && planned ? await (await import('./corrections')).correct(text, planned.plan.steps, now.open) : null;
      if (fix) {
        steps.push('Read as a correction of the plan before.');
        reply = 'say' in fix ? { kind: 'say', text: fix.say } : { kind: 'plan', name: planned!.plan.name, asked: '', steps: fix.steps, labels: fix.steps.map(s => s.step), files: [], attached: false, questions: fix.questions, notes: [], fixed: fix.fixed };
      } else if (preset) reply = await preset();
      else if (kept) { reply = { kind: 'answer', text: kept.text, cites: [{ path: `pin:${kept.at}`, name: en('Your pinned answer'), where: 'File name' }, ...kept.cites.filter(c => !c.path.startsWith('pin:'))], from: 'files', fixed: [] }; steps.push('You kept this answer for this question.'); }
      else if (done) reply = done;
      else if (shut) reply = { kind: 'say', text: shut };
      else if (differs) { reply = differs; steps.push('Compared the versions in this notebook.'); }
      else {
        const T = await import('./talk');
        /* (a greeting to the model chosen goes straight to it: it does not wait for the files) */
        const got = chosen && !mine.length && T.greets(text) ? { reply: { kind: 'say', text: en('Hi. What can I find for you?') } as Reply, why: [], ms: 0, heapMB: 0, hello: true } : await (await import('../mindbot/client')).answerWith(text, sources).catch(e => ({ error: String((e as Error)?.message ?? e) }));
        if ('reply' in got) { reply = got.reply; by = 'mindbot'; steps.push(...got.why, `Answered by MindBot in ${got.ms} ms${got.heapMB ? `, its worker using ${got.heapMB} MB` : ''}.`); }
        else { reply = { kind: 'say', text: en('MindBot could not answer this time. Ask again in a moment.') }; steps.push(`MindBot did not answer: ${got.error}.`); }
        /* a model is chosen: a question answered in words is its to answer (model-answer.ts); MindBot's reply stands when
           nothing was sent, or it failed */
        if (chosen && since === cleared && ((await import('./model-answer')).takesOver(reply) || !('reply' in got) || 'hello' in got)) {
          if (mine.length) kept0 = en('Answered on this PC: attached files are not sent to {name}.', { name: chosen.name });
          else try {
            const own = await (await import('./model-answer')).modelAnswer(text, sources, reply.kind === 'summary');
            if (own) { reply = own.reply; plain = own.plain; by = undefined; } else kept0 = en('Not sent to {name}: answered on this PC.', { name: chosen.name });
          } catch (e) { kept0 = en('{name} did not answer: {why} This is from this PC.', { name: chosen.name, why: String((e as Error)?.message ?? e).replace(/([^.!?])$/, '$1.') }); }
        }
      }
      if (since !== cleared) return;
      tieToTabs(reply, bk && page0 ? { open: [{ id: 'page', name: page0.name }], front: 'page', path: page0.path } : now);
      if (got0?.skipped.length) kept0 ??= enN(got0.skipped.length, '{n} source could not be read: {names}', '{n} sources could not be read: {names}', { names: got0.skipped.slice(0, 3).join(', ') });
      const plans: { k: number; from?: string; on?: boolean; take?: number[] }[] = [];
      for (const [k, x] of (reply.kind === 'multi' ? reply.parts : [{ q: text, reply }]).entries()) if (x.reply.kind === 'plan') plans.push({ k, ...await readyPlan(x.reply, x.q, { ...now, last: fix ? planned : prior, attached: mine.length > 0, mine: mine.map(f => f.name), ...(fix && 'steps' in fix ? { fix } : {}) }) });
      /* a plan turned down or changed by this message has no Run any more */
      const shown = msgs.slice(0, -1).at(-1);
      if (!preset && shown?.who === 'pb' && !shown.ran && [shown.reply, ...(shown.reply?.kind === 'multi' ? shown.reply.parts.map(x => x.reply) : [])].some(x => x?.kind === 'plan') && (fix || plans.some(p => p.on) || (await import('./corrections')).turnsDown(text))) shown.off = true;
      if (!preset && by) {
        const seen = await import('./seen'), late = new Promise<number>(r => setTimeout(() => r(-1), 6000));
        const looking = seen.markUnseen(reply, async (path, name, page) => seen.lookAt(path ? await readFor(path) : mine.find(f => f.name === name)!.bytes, page)).catch(() => 0), n = await Promise.race([late, looking]);
        /* (a slow page: the answer is shown, and marked as soon as the page was looked at) */
        if (n < 0) void looking.then(async k => { if (k > 0 && since === cleared) { keep(msgs); await draw(); } });
        if (n > 0) steps.push(`${n} quoted ${n === 1 ? 'line is' : 'lines are'} not to be seen on the page: the page was drawn, and nothing shows there.`);
      }
      const missed0 = reply.kind === 'none' || (reply.kind === 'say' && /^(?:I don't know|I can't do that|Sorry, I didn't catch)/.test(reply.text));
      const doing = missed0 && (await import('./find')).DOING_VERBS.test(text.trim().toLowerCase().replace(/^(?:please|can you|could you)\s+/, '').split(/\s+/)[0]);
      const book = missed0 && !doing && by && !mine.length && !bk ? await sheetNow().catch(() => null) : null;
      if (book) { const heads = await headingsOf(book); if (heads) reply = { kind: 'none', text: en('I could not work that out from {book}. Ask with its own headings and values: {heads}.', { book: book.name, heads }) }; }
      const hint = kept0 ?? (missed0 && by && (await import('./lang')).notEnglish(text) ? en('Ask understands English best. Try the question in English.') : undefined);
      /* (the person's time in the Send window is not the reply's) */
      const pb: Msg = { id: crypto.randomUUID(), who: 'pb', at: Date.now(), reply, ...(by ? { by } : {}), ...(plain ? { plain } : {}), ...(hint ? { hint } : {}), why: steps.length ? steps : undefined, ms: Math.round(performance.now() - t0), via: model && (asked || (reply.kind === 'multi' ? reply.parts.map(x => x.reply) : [reply]).some(x => 'from' in x && x.from === 'model')) ? via : undefined };
      const taken = (k: number) => { const t = plans.find(p => p.k === k)?.take; return t ? t.map(i => mine[i]) : mine; };
      if (mine.length) { if (reply.kind === 'plan') given.set(pb.id, taken(0)); if (reply.kind === 'multi') reply.parts.forEach((x, k) => { if (x.reply.kind === 'plan') given.set(`${pb.id}#${k}`, taken(k)); }); }
      for (const p of plans) if (p.from && given.has(p.from)) given.set(reply.kind === 'multi' ? `${pb.id}#${p.k}` : pb.id, given.get(p.from)!);
      /* asked again in other words after "I couldn't find that", and found: the changed word is learned */
      const [was, missed] = msgs.slice(-3, -1);
      if (reply.kind === 'answer' && was?.who === 'me' && missed?.reply?.kind === 'none' && notFound(missed.reply.text)) {
        const g = (await import('./memory')).suggestRephrase(was.text ?? '', text);
        if (g) { pb.learned = g; steps.push(`You asked again with "${g.means}" for "${g.term}": offered as a word to learn, kept only if you say yes.`); }
      }
      msgs.push(pb); keep(msgs);
    } catch (err) { toast((err as Error).message, 'bad'); }
    finally { go.disabled = false; await draw(); readOut(msgs.at(-1)); void where(); input.focus(); usesLine(); }
  };
  /* (Settings open behind Ask shows the same choice: it is drawn again too) */
  const shown = () => { if (state.workspace === 'settings') refresh('chrome', 'workspace'); else refresh('chrome'); };
  const saveMode = async () => { const S = await import('../ui/settings'); S.savePrefs(state.prefs); S.applyPrefs(state.prefs); shown(); await showModel(); };
  if (o.write?.action) startWrite(o.write);
  sayIt = q => void send(q);
  if (o.say) sayIt(o.say);
  el.addEventListener('submit', async e => {
    const f = (e.target as HTMLElement).closest<HTMLFormElement>('.askfix'); if (!f) return;
    e.preventDefault();
    const id = f.dataset.fix!, was = replyAt(msgs, id), text = f.querySelector<HTMLInputElement>('[data-right]')!.value.trim();
    fixing.delete(id);
    if (text && was?.q) { const { pin, answersAgain } = await import('./memory'); const on = bk ? bk.mark() : await openMark(); toast(pin({ q: was.q, text, cites: [], at: Date.now(), on }) ? (answersAgain(was.q) ? (on ? en('Saved. Ask the same about this file and you get this answer.') : en('Saved. Ask the same again and you get this answer.')) : en('Saved in Memory.')) : en('Pinned answers are full. Unpin one in Memory first.')); }
    await draw();
  });
  el.querySelector('.chatbar')!.addEventListener('submit', e => { e.preventDefault(); const text = input.value.trim(); if (text) void send(text); });

  el.addEventListener('click', async e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    const ds = b.dataset;
    if (ds.close !== undefined) { close(); return; }
    if (bk && b.closest('[data-bookbar]')) { await bk.press(b); return; }
    if (bk && ds.topage) { const was = replyAt(msgs, ds.topage), r = was?.reply; if (r && 'text' in r) await bk.save(was!.q, r.text, 'cites' in r ? r.cites : []); return; }
    /* (what opens in the main window: Notes, over it, closes first) */
    if (bk && (ds.aisettings !== undefined || ds.setup === 'settings' || ds.tool || ds.openterm !== undefined || (ds.open && !inBook(ds.open)))) (await import('../notes/notebook')).closeNotes();
    if (ds.model !== undefined || ds.pickmodel !== undefined) { await toggleMenu(ds.pickmodel !== undefined ? true : undefined); return; }
    if (ds.aisettings !== undefined) { toSettings(); return; }
    if (ds.settings !== undefined || ds.sheetx !== undefined) { await toggleSheet(ds.sheetx !== undefined ? false : undefined); return; }
    if (ds.askset) {
      const S = await import('./ask-settings'), v = ds.v!;
      S.setAskSettings({ [ds.askset]: ds.askset === 'length' ? v : Number(v) } as Partial<import('./ask-settings').AskSettings>);
      b.parentElement!.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      return;
    }
    if (ds.wrong) {
      const was = replyAt(msgs, ds.wrong), r = was?.reply, q = was?.q ?? '';
      if (r?.kind !== 'answer') return;
      if (!fixing.has(ds.wrong)) {
        const { recordMiss } = await import('./memory');
        const c = missedCite(r.cites);
        if (c) { recordMiss(q, c.path, c.name, c.page, c.quote, c.ver); void import('./ranker').then(R => R.learnFrom(q, c.path, false)); }
        fixing.add(ds.wrong); await draw(); el.querySelector<HTMLInputElement>(`[data-fix="${ds.wrong}"] [data-right]`)?.focus();
      }
      return;
    }
    if (ds.setupok !== undefined) { const S = await import('./ask-setup'); S.closeSetup(S.choiceNow()); await showModel(); input.focus(); return; }
    if (ds.setup === 'settings') { toSettings(); return; }
    if (ds.setup === 'copy') {
      try { await navigator.clipboard.writeText(await (await import('./ask-setup')).agentSettings()); toast(en('Copied. Paste it into your AI app\'s MCP settings.')); }
      catch { toast(en('The clipboard is not available here.'), 'bad'); }
      return;
    }
    if (ds.mode) {
      (await import('./ask-setup')).closeSetup(null);
      const C = await import('../ai/client');
      /* your agent: Ask stays open and answers offline; any other choice ends the agent's use of PDFBrick at once */
      if (ds.mode === 'agent') {
        if (!C.desktopApp()) return;
        if (!agentOn()) await setAiSwitch('mcp'); else await showModel();
        shown(); await toggleMenu(false);
        if (!sheet.hidden) await drawSheet(); else switcher.focus();
        return;
      }
      if (agentOn() && !await setAiSwitch('ask')) return;
      const mode = ds.mode as typeof state.prefs.aiMode;
      if (mode !== 'offline' && (!C.desktopApp() || C.notReady({ ...state.prefs, aiMode: mode }))) { if (C.desktopApp()) { state.prefs.aiMode = mode; await saveMode(); await toggleMenu(false); if (!sheet.hidden) await drawSheet(); } return; }
      state.prefs.aiMode = mode; await saveMode(); await toggleMenu(false);
      if (!sheet.hidden) await drawSheet(); else switcher.focus();
      return;
    }
    if (!menu.hidden) void toggleMenu(false);
    if (ds.sugg !== undefined) { const x = starters[Number(ds.sugg)]; if (x?.write || x?.fill) begin(x.write ?? (x.fill === 'write ' ? 'write' : 'translate')); else if (x?.say) void send(x.say); else if (x?.run) { await x.run(b); void where(); } return; }
    if (ds.putr || ds.putb) {
      const id = (ds.putr ?? ds.putb)!, r = msgs.find(x => x.id === id)?.reply;
      if (r?.kind !== 'written') return;
      const A = writing ?? await import('../ai/assistant');
      if (await A.put(r.text, ds.putr ? 'replace' : 'below', spots.get(id) ?? null, after)) { spots.delete(id); spot = A.capture() ?? spot; await draw(); }
      return;
    }
    if (ds.copyformula) { const r = replyAt(msgs, ds.copyformula)?.reply; if (r?.kind === 'book' && r.formula) void navigator.clipboard.writeText(r.formula).then(() => toast(en('Copied.'))); return; }
    if (ds.nextstep || ds.allsteps) {
      const at = msgs.findIndex(x => x.id === (ds.nextstep ?? ds.allsteps)), r = msgs[at]?.reply;
      if (r?.kind !== 'steps') return;
      msgs[at] = { ...msgs[at], reply: { ...r, shown: ds.allsteps ? r.steps.length : r.shown + 1 } }; keep(msgs); await draw(); return;
    }
    if (ds.good || ds.dull || ds.mute || ds.undofb) {
      const at = msgs.findIndex(x => x.id === (ds.good ?? ds.dull ?? ds.mute ?? ds.undofb)), r = msgs[at]?.reply;
      if (r?.kind !== 'noticed') return;
      const N = await import('./notice');
      let done: 'useful' | 'dull' | 'muted' | undefined;
      if (ds.undofb) { if (r.done === 'muted') N.mute(r.rule, false); else if (r.done) N.rate(r.id, r.rule, r.done, true); }
      else if (ds.good) { N.rate(r.id, r.rule, 'useful'); done = 'useful'; }
      else if (ds.dull) { N.rate(r.id, r.rule, 'dull'); done = 'dull'; }
      else { N.mute(r.rule); done = 'muted'; }
      msgs[at] = { ...msgs[at], reply: { ...r, done } }; keep(msgs); await draw(); return;
    }
    if (ds.tips !== undefined) { void send(en('Tips'), async () => ({ kind: 'tips' })); return; }
    if (ds.openlang !== undefined) { void import('@tauri-apps/api/core').then(c => c.invoke('ask_languages_open')).catch(() => undefined); return; }
    if (ds.openterm !== undefined) { (await import('../terminal/terminal')).toggleTerminal(true); return; }
    if (ds.unsay) {
      /* takes back what you told Ask: the card as it was before, or none */
      const m = msgs.find(x => x.id === ds.unsay), r = m?.reply;
      if (r?.kind !== 'say' || !r.undo) return;
      const V = await import('./voice');
      V.lifeSet(r.undo.q, r.undo.prev?.a ?? null, r.undo.prev?.year ? { year: r.undo.prev.year } : {});
      m!.reply = { kind: 'say', text: en('Undone.') };
      keep(msgs); await draw(); return;
    }
    if (ds.learnyes || ds.learnno) {
      const m = msgs.find(x => x.id === (ds.learnyes ?? ds.learnno));
      if (!m?.learned) return;
      if (ds.learnyes) { const { teach } = await import('./memory'); m.learned.kept = teach(m.learned.term, m.learned.means); if (!m.learned.kept) toast(en('Your words are full. Remove some in Memory first.')); }
      else m.learned.declined = true;
      keep(msgs); await draw(); return;
    }
    if (ds.copy) { const r = msgs.find(x => x.id === ds.copy)?.reply; if (r?.kind === 'written') void navigator.clipboard.writeText(r.text).then(() => toast(en('Copied.'))); return; }
    /* asked in the chosen language, answered without reading the words (the question is known) */
    if (ds.howwork !== undefined) { void send(en('How do you work?'), async () => { await showModel(); return { kind: 'about', model: !!chosen, name: chosen?.name, leaves: chosen?.leaves, meaning: !!(await (await import('./meaning')).meaning()) }; }); return; }
    if (ds.hit) {
      /* (Find may have looked for something else since, or in another file) */
      const m = msgs.find(x => x.id === b.closest<HTMLElement>('.msg')?.dataset.id), r = m?.reply, hit = r?.kind === 'hits' ? r.hits.find(x => String(x.k) === ds.hit) : undefined;
      const tab = r?.kind === 'hits' && r.tab ? tabNow(r.tab, r.file, m!.at, (await openNow()).open) : undefined;
      if (tab === null) { toast(en('That file is not open any more.')); return; }
      if (r?.kind === 'hits' && tab && hit && (state.search.query !== r.query || state.activeDoc !== tab)) { await openAt(TAB + tab, hit.page + 1); return; }
      (await import('../search/search')).gotoHit(Number(ds.hit)); return;
    }
    if (ds.tool) { await (await import('../app/actions')).runTool(ds.tool); return; }
    if (ds.gopage) {
      /* (an answer from an earlier version of the app names the file only) */
      const h = await hereNow(), of = ds.of, tab = of && h?.name !== of ? (await openNow()).open.find(f => f.name === of) : undefined;
      if (tab) await openAt(TAB + tab.id, Number(ds.gopage)); else if (h && (!of || h.name === of)) h.go(Number(ds.gopage) - 1); else toast(en('That file is not open any more.'));
      return;
    }
    if (ds.clear !== undefined) { cleared++; live.forEach(c => c.abort()); msgs = []; clearThread(); given.clear(); void where(); return; }
    if (ds.attach !== undefined) {
      const { readFiles } = await import('../app/dom');
      const picked = await new Promise<{ name: string; bytes: Uint8Array }[]>(res => {
        const i = document.createElement('input'); i.type = 'file'; i.multiple = true;
        i.onchange = async () => res(await readFiles([...(i.files ?? [])])); i.oncancel = () => res([]);
        openPicker(i);
      });
      if (!picked.length) return;
      files = picked;
      const { kindOf } = await import('../bricks/kinds');
      kinds = {};
      for (const f of files) { const k = kindOf(f.name, f.bytes.subarray(0, 8)); kinds[k] = (kinds[k] ?? 0) + 1; }
      what.textContent = enN(files.length, '{n} file attached', '{n} files attached');
      void import('./talk').then(T => { const w = T.moment('drop.received', enN(files.length, '{n} file', '{n} files')); if (w) toast(w); });
      input.focus(); return;
    }
    /* opening the source of an answer teaches which file answers this kind of question */
    const question = () => { const id = b.closest<HTMLElement>('.msg')?.dataset.id; const k = msgs.findIndex(x => x.id === id); return k > 0 ? msgs[k - 1].text ?? '' : ''; };
    /* (opening a source teaches the ranker it was the right one) */
    /* (not a file in a tab: it is not one of the folders' files, and its tab is gone when the app closes) */
    if (ds.open && !tabOf(ds.open) && !inBook(ds.open) && b.closest('.chatcites, .chatrows')) void import('./ranker').then(R => R.learnFrom(question(), ds.open!, true));
    if ((ds.open || ds.learn) && !tabOf(ds.open ?? '') && !inBook(ds.open ?? '') && b.closest('.chatcites, .chatrows')) void import('./memory').then(m => m.recordUse(question(), ds.open ?? `pack:tool:${ds.learn}`, b.textContent?.split(' · ')[0]?.trim() ?? '', ds.page ? Number(ds.page) : undefined));
    const wasTab = tabOf(ds.open ?? '');
    if (wasTab) {
      const at = msgs.find(x => x.id === b.closest<HTMLElement>('.msg')?.dataset.id)?.at ?? Date.now(), id = tabNow(wasTab, ds.name ?? '', at, (await openNow()).open);
      if (id) await openAt(TAB + id, ds.page ? Number(ds.page) : undefined); else toast(en('That file is not open any more.'));
      return;
    }
    if (ds.open !== undefined && ds.open) { await openAt(ds.open, ds.page ? Number(ds.page) : undefined, ds.quote, ds.ver ? Number(ds.ver) : undefined); return; }
    if (ds.memory !== undefined) { (await import('./memory-ui')).openMemory(() => { msgs = thread(); void draw(); }); return; }
    if (ds.pin) {
      const was = replyAt(msgs, ds.pin), r = was?.reply, q = was?.q ?? '';
      if (r?.kind !== 'answer') return;
      const { pin } = await import('./memory');
      toast(pin({ q, text: r.text, cites: r.cites.map(c => ({ path: c.path, name: c.name, where: c.where, page: c.page })), at: Date.now(), on: bk ? bk.mark() : await openMark() }) ? en('Pinned. Ask the same again and you get this answer.') : en('Pinned answers are full. Unpin one in Memory first.'));
      return;
    }
    if (ds.learn) { const { showLearn } = await import('../onboard/learn-tool'); await showLearn(ds.learn); return; }
    /* the person chose to add folders: which of theirs Ask may read (none ticked), else any folder in Search folders */
    if (ds.folders !== undefined) {
      if ((await (await import('./learner')).chooseFolders()) !== 'none') return;
      const { openFolderSearch } = await import('../search/folders'); await openFolderSearch(); return;
    }
    const id = ds.run ?? ds.change;
    if (id) {
      const r = replyAt(msgs, id)?.reply;
      if (r?.kind !== 'plan') return;
      let inputs = given.get(id) ?? [];
      if (!r.attached && r.files.length) {
        b.setAttribute('disabled', '');
        try {
          const { readIndexed } = await import('../search/folders');
          /* (a file open in a tab is taken as it is now, unsaved changes too) */
          const said = msgs.find(x => x.id === id.split('#')[0])?.at ?? 0, open = (await openNow()).open;
          inputs = await Promise.all(r.files.map(async f => { const was = tabOf(f.path), tab = was && tabNow(was, f.name, said, open); if (was && !tab) throw new Error('closed'); return inBook(f.path) ? { name: f.name, bytes: await readFor(f.path) } : tab ? { name: f.name, bytes: await readFor(TAB + tab), doc: tab } : { name: f.name, bytes: await readIndexed(f.path, { asked: true }) }; }));
        } catch (err) { const m = (err as Error).message; toast(m === 'closed' ? en('That file is not open any more.') : m, 'bad'); return; }
        finally { b.removeAttribute('disabled'); }
      }
      const { openStudioWith } = await import('../workflow/studio');
      /* (from here the plan is the Studio's: what is asked next starts anew. A plan with steps from before is not kept
         as what these words mean) */
      const of = msgs.find(x => x.id === id.split('#')[0]); if (of?.off) return; if (of) { of.ran = true; keep(msgs); }
      openStudioWith({ name: r.name, steps: structuredClone(r.steps), asked: r.before?.length || r.blocked ? '' : r.asked, files: inputs, run: ds.run !== undefined && inputs.length > 0 });
    }
  });
}
