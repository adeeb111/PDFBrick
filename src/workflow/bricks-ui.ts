// Workflow Studio as a stack of bricks: what each brick shows, its "works on" settings, the dry run and the run view.
// Any brick can sit on any brick; each does its part on the files it understands and passes the rest through.
import { moment } from '../agent/talk';
import { esc } from '../core/esc';
import type { Field } from '../app/form';
import { t, tn } from '../i18n/i18n';
import { STEPS, type Params, type Workflow, type WorkStep } from './steps';
import { brick, bricks } from '../bricks/registry';
import '../bricks/builders';
import { plainText } from '../bricks/flowfile';
import type { DryRun, Fix } from '../bricks/dryrun';
import type { RunResult } from '../bricks/run';
import { KINDS, type Kind } from '../bricks/types';

const kindName = (k: Kind) => ({ pdf: t('PDFs'), image: t('pictures'), word: t('Word documents'), sheet: t('workbooks and CSV'), slides: t('slides'), text: t('text files'), html: t('web pages'), other: t('other files') })[k] ?? k;
const into = (what: string) => ({ web: t('a web page'), pdf: t('one PDF'), word: t('a Word document'), sheet: t('a workbook') } as Record<string, string>)[what] ?? what;

/** The bricks offered in the Add list: every PDF step, then the bricks that read and build any kind of file. */
export function addOptions(modules: { name: string }[]): string {
  const pdf = bricks().filter(b => STEPS.some(s => s.id === b.id)), any = bricks().filter(b => !STEPS.some(s => s.id === b.id));
  return `<option value="">${esc(t('Add a brick…'))}</option>
    <optgroup label="${esc(t('Any file'))}">${any.map(b => `<option value="${b.id}">${esc(t(b.label))}</option>`).join('')}</optgroup>
    <optgroup label="${esc(t('PDFs'))}">${pdf.map(b => `<option value="${b.id}">${esc(t(b.label))}</option>`).join('')}</optgroup>
    ${modules.length ? `<optgroup label="${esc(t('My bricks'))}">${modules.map(m => `<option value="module:${esc(m.name)}">▸ ${esc(m.name)}</option>`).join('')}</optgroup>` : ''}`;
}

export function stepLabel(s: WorkStep): string {
  if (s.module) return `▸ ${s.module}`;
  if (s.step === 'merge') return t('Combine into');
  return t(brick(s.step)?.label ?? s.step);
}

export function stepSummary(s: WorkStep): string {
  if (s.module) return t('Folded brick, kept at the version it was added with');
  if (s.step === 'combine') return t('Everything into {what}, “{name}”', { what: into(String(s.params.into)), name: String(s.params.name) });
  if (s.step === 'merge') return t('Everything into one PDF, “{name}”', { name: String(s.params.name) });
  if (s.step === 'topdf') return t('Each picture, document, sheet or text file becomes a PDF');
  return STEPS.find(x => x.id === s.step)?.summary(s.params) ?? t('This PDFBrick does not have that brick: the workflow cannot run until it is removed');
}

/** The small labels under a brick: what it is narrowed to, and when it stops the run. `missing`: a folded brick that is
 *  not on this computer. */
export function stepChips(s: WorkStep, missing: boolean): string {
  const c: string[] = [];
  if (missing) c.push(t('not on this computer: remove it, or open its .brickmodule file'));
  if (s.only?.length) c.push(t('only {kinds}', { kinds: s.only.map(kindName).join(', ') }));
  if (s.first) c.push(t('first {n}', { n: s.first }));
  if (s.required) c.push(t('required'));
  if (s.mustPass) c.push(t('must pass'));
  return c.length ? `<span class="bchips">${c.map(x => `<span>${esc(x)}</span>`).join('')}</span>` : '';
}

/** The "works on" settings every brick has, after its own. */
export function extraFields(s: WorkStep): Field[] {
  const b = brick(s.step), kinds = b?.takes ?? ['pdf'], f: Field[] = [], only = (k: Kind[]) => [k.join(','), t('only {kinds}', { kinds: k.map(kindName).join(', ') })] as [string, string];
  /* several kinds (from a flow file) are one more choice, so saving the settings keeps them */
  if (kinds.length > 1) f.push({ k: 'select', id: '_only', label: t('Works on'), value: s.only?.join(',') ?? '', options: [['', t('Every file it can')], ...(s.only && s.only.length > 1 ? [only(s.only)] : []), ...kinds.map(k => only([k]))] });
  f.push({ k: 'number', id: '_first', label: t('At most this many files (0 = all)'), value: s.first ?? 0, min: 0, max: 100000, step: 1 });
  f.push({ k: 'check', id: '_required', label: t('Required: stop the run if it finds nothing to work on'), value: !!s.required });
  f.push({ k: 'check', id: '_mustPass', label: t('Must pass: stop the run if it fails'), value: !!s.mustPass });
  return f;
}

/** Splits what the settings dialog gave back into the brick's own settings and its "works on" ones. */
export function applyFields(s: WorkStep, v: Record<string, unknown>): void {
  const own: Params = {};
  for (const [k, x] of Object.entries(v)) if (!k.startsWith('_') && k !== 'pw') own[k] = x as string | number | boolean;
  s.params = { ...s.params, ...own };
  const only = String(v._only ?? '').split(',').filter((k): k is Kind => KINDS.includes(k as Kind));
  s.only = only.length ? only : undefined;
  s.first = Number(v._first) > 0 ? Math.floor(Number(v._first)) : undefined;
  s.required = v._required ? true : undefined;
  s.mustPass = v._mustPass ? true : undefined;
}

const bar = (n: number, of: number) => `<span class="bkbar" aria-hidden="true"><i style="width:${of ? Math.round((n / of) * 100) : 0}%"></i></span>`;
/** At most `max` lines of a long list, and how many more there are. */
const some = <T>(list: T[], max: number, line: (x: T) => string) => list.slice(0, max).map(line).join('') + (list.length > max ? `<li>${esc(t('and {n} more', { n: list.length - max }))}</li>` : '');

/** The dry run in a line, for the log (which a screen reader speaks). */
export const dryLine = (d: DryRun) => [t('Dry run: {full} read fully, {partial} best effort, {none} can’t be read.', d.counts), ...d.willStop ? [t('Would stop: {why}', { why: d.willStop })] : [], ...d.suggestions].join(' ');

export function dryPanel(d: DryRun): string {
  const total = d.files.length, row = (mark: string, cls: string, label: string, n: number) => `<div class="bkrow ${cls}"><span class="bmark" aria-hidden="true">${mark}</span><span>${esc(label)}</span>${bar(n, total)}<b>${n}</b></div>`;
  const notFull = d.files.filter(f => f.mark !== 'full').sort((a, b) => Number(b.mark === 'none') - Number(a.mark === 'none'));
  return `<section class="bpanel" aria-label="${esc(t('Dry run'))}"><h3>${esc(t('Dry run'))} <small>${esc(t('nothing was moved or written'))}</small></h3>
    ${row('✓', 'ok', t('Reads fully'), d.counts.full)}${row('◐', 'part', t('Best effort'), d.counts.partial)}${row('✕', 'none', t('Can’t read'), d.counts.none)}
    ${notFull.length ? `<ul class="bfiles">${some(notFull, 200, f => `<li><span class="bmark ${f.mark === 'none' ? 'none' : 'part'}" aria-hidden="true">${f.mark === 'none' ? '✕' : '◐'}</span><b dir="auto">${esc(f.name)}</b> <small>${esc(f.why.join('; '))}</small></li>`)}</ul>` : ''}
    <ol class="btrace">${d.bricks.map(b => `<li class="${b.nothing ? 'nothing' : ''}">${esc(b.label)} <small>${b.nothing ? esc(b.required ? t('nothing to do: required, so the run would stop') : t('nothing to do')) : esc(tn(b.takes, '{n} file', '{n} files'))}</small></li>`).join('')}</ol>
    ${d.fixes.map((f, i) => `<div class="bfix"><span>${esc(f.text)}</span>${f.insert || f.move ? `<button class="secondary press" data-fix="${i}">${esc(t('Do it'))}</button>` : ''}</div>`).join('')}
    ${d.notes.map(n => `<p class="hint">${esc(n)}</p>`).join('')}
    ${d.willStop ? `<p class="bstop">${esc(t('Would stop: {why}', { why: d.willStop }))}</p>` : ''}</section>`;
}

/** How a run ended, in one line: Done only when every file was. */
export function verdict(r: Pick<RunResult, 'review' | 'stopped'>, notDone: number): string {
  /* your own words for these moments, if you gave Ask some ("when a file is done say Sorted, boss"); the reason stays */
  if (r.stopped) { const own = moment('busy.stopped', r.stopped); return own ? `${own.replace(/[^.!?]$/, '$&.')} ${t('Stopped: {why}', { why: r.stopped })}` : t('Stopped: {why}', { why: r.stopped }); }
  const bad = new Set(r.review.flatMap(x => x.files)).size + notDone;
  return bad ? tn(bad, 'Finished, but {n} file was not done', 'Finished, but {n} files were not done') : moment('done.file') ?? t('Done');
}

/** A run over many files in a few numbers: how many went in, were done, were not (grouped by the reason each was given,
 *  the most first) and had nothing done to them, and the size before and after. */
export interface Batch { total: number; done: number; notDone: number; idle: number; reasons: { why: string; n: number }[]; bytesIn: number; bytesOut: number }
/** `cut`: why the run ended before it was through (stopped, or all or nothing): the files left over were then not done, for
 *  that reason, rather than files with nothing to do. */
export function batchOf(o: { total: number; review: { files: string[]; why: string }[]; idle: string[]; done: number; bytesIn: number; bytesOut: number; cut?: string }): Batch {
  const left = o.cut && o.idle.length ? [{ files: o.idle, why: o.cut }] : [], review = [...o.review, ...left];
  const by = new Map<string, Set<string>>();
  for (const v of review) { const k = v.why.trim(); if (!by.has(k)) by.set(k, new Set()); v.files.forEach(f => by.get(k)!.add(f)); }
  const reasons = [...by].map(([why, f]) => ({ why, n: f.size })).sort((a, b) => b.n - a.n);
  return { total: o.total, done: o.done, notDone: new Set(review.flatMap(v => v.files)).size, idle: left.length ? 0 : o.idle.length, reasons, bytesIn: o.bytesIn, bytesOut: o.bytesOut };
}
const mb = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1e3))} KB`);
/** The batch as one line, for the run's log. */
export function batchLine(b: Batch): string {
  const parts = [tn(b.total, '{n} file in', '{n} files in'), tn(b.done, '{n} done', '{n} done')];
  if (b.notDone) parts.push(tn(b.notDone, '{n} not done', '{n} not done'));
  if (b.idle) parts.push(tn(b.idle, '{n} with nothing to do', '{n} with nothing to do'));
  if (b.bytesOut) parts.push(t('{a} → {b}', { a: mb(b.bytesIn), b: mb(b.bytesOut) }));
  return parts.join(' · ');
}
function batchBlock(b: Batch): string {
  if (b.total < 2) return '';
  const row = (label: string, n: number, cls = '') => `<li class="${cls}"><span>${esc(label)}</span>${bar(n, b.total)}<b>${n.toLocaleString()}</b></li>`;
  return `<ul class="bbatch">${row(t('Done'), b.done)}${b.notDone ? row(t('Not done'), b.notDone, 'bad') : ''}${b.idle ? row(t('Nothing to do'), b.idle) : ''}</ul>
    ${b.reasons.length ? `<ul class="bbatch why">${b.reasons.slice(0, 6).map(r => `<li><span dir="auto">${esc(r.why)}</span><b>${r.n.toLocaleString()}</b></li>`).join('')}</ul>` : ''}
    ${b.bytesOut ? `<p class="hint">${esc(t('Size: {a} in, {b} out', { a: mb(b.bytesIn), b: mb(b.bytesOut) }))}</p>` : ''}`;
}

/** `idle`: files nothing was done to. `retry`: what to say beside Run them again ('' for no button). `batch`: the run's
 *  numbers, shown when it took more than one file. */
export function runPanel(r: Pick<RunResult, 'trace' | 'review' | 'stopped'>, wrote: string[], idle: string[], retry = '', batch?: Batch): string {
  const max = Math.max(1, ...r.trace.map(x => Math.max(x.before, x.after)));
  const list = (n: string[], of: number) => `<ul>${n.map(x => `<li dir="auto">${esc(x)}</li>`).join('')}${of > n.length ? `<li>${esc(t('and {n} more', { n: of - n.length }))}</li>` : ''}</ul>`;
  const few = (n: string[]) => (n.length > 100 ? `${n.slice(0, 100).join(', ')} ${t('and {n} more', { n: n.length - 100 })}` : n.join(', '));
  // each brick opens to show the basket before and after it (always there to click, never behind a hover)
  return `<section class="bpanel" aria-label="${esc(t('Run'))}"><h3>${esc(verdict(r, idle.length))}</h3>${batch ? batchBlock(batch) : ''}
    <ol class="btrace">${r.trace.map(x => `<li class="${x.nothing ? 'nothing' : ''}"><details><summary><span>${esc(x.brick)} <small>${x.nothing ? esc(t('nothing to do')) : esc(t('took {n}, basket {a} → {b}', { n: x.took, a: x.before, b: x.after }))}</small></span>${bar(x.after, max)}</summary>
      <div class="bbasket"><div><b>${esc(t('Before'))}</b>${list(x.beforeNames, x.before)}</div><div><b>${esc(t('After'))}</b>${list(x.afterNames, x.after)}</div></div></details></li>`).join('')}</ol>
    ${wrote.length ? `<p class="hint">${esc(t('Made: {files}', { files: few(wrote) }))}</p>` : ''}
    ${idle.length ? `<p class="hint">${esc(t('Nothing was done to: {files}', { files: few(idle) }))}</p>` : ''}
    ${r.review.length ? `<ul class="bfiles">${some(r.review, 200, v => `<li><span class="bmark none" aria-hidden="true">✕</span><b dir="auto">${esc(few(v.files))}</b> <small>${esc(v.why)}</small></li>`)}</ul>` : ''}
    ${retry ? `<div class="bfix"><span>${esc(retry)}</span><button class="secondary press" data-retry>${esc(t('Run them again'))}</button></div>` : ''}</section>`;
}

/** Applies a dry-run fix to the workflow: a brick added, or one moved up. False when it no longer fits the workflow. */
export function applyFix(f: Workflow, fix: Fix | undefined): boolean {
  const there = (i: number) => Number.isInteger(i) && i >= 0 && i < f.steps.length;
  if (fix?.insert) {
    const b = brick(fix.insert.brick);
    if (!b || !(there(fix.insert.at) || fix.insert.at === f.steps.length)) return false;
    f.steps.splice(fix.insert.at, 0, { step: b.id, params: structuredClone(b.defaults) });
    return true;
  }
  if (!fix?.move || !there(fix.move.from) || !there(fix.move.to)) return false;
  f.steps.splice(fix.move.to, 0, ...f.steps.splice(fix.move.from, 1));
  return true;
}

/** A name as a file on Windows can have it. */
export const fileOf = (name: string, max = 80) => plainText(name.replace(/[\\/:*?"<>|]+/g, ' '), max).replace(/^[\s.]+|[\s.]+$/g, '').replace(/\s+/g, ' ') || 'workflow';
/** The name of the scheduled task: no sign a command line or a task's name reads as something else. */
export const taskName = (name: string) => `PDFBrick - ${fileOf(name).replace(/[%^&!'`$()]/g, '')}`;
/** The Windows Task Scheduler line that runs a flow on a folder every few minutes (no admin needed for your own tasks).
 *  A quote, a line end or a \ before the closing quote in a path would end it early: they cannot be in one. */
export function scheduleLine(name: string, flow: string, folder: string, modules: string[] = []): string {
  const path = (p: string) => plainText(p.replace(/"/g, ''), 400).replace(/\\+$/, m => (/^[A-Za-z]:\\$/.test(p.trim()) ? `${m}.` : '')), q = (p: string) => `\\"${path(p)}\\"`;
  return `schtasks /Create /F /SC MINUTE /MO 5 /TN "${taskName(name)}" /TR "\\"%LOCALAPPDATA%\\PDFBrick\\pdfbrick.exe\\" run ${q(flow)} ${q(folder)}${modules.map(m => ` --with ${q(m)}`).join('')}"`;
}
/** Task Scheduler takes at most this many characters after /TR. */
export const tooLong = (line: string) => line.slice(line.indexOf('/TR "') + 5, -1).replace(/\\"/g, '"').length > 261;
