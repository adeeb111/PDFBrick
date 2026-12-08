// Workflow Studio as a stack of bricks: what each brick shows, its "works on" settings, the dry run and the run view.
// Any brick can sit on any brick; each does its part on the files it understands and passes the rest through.
import { esc } from '../app/dom';
import type { Field } from '../app/form';
import { t, tn } from '../i18n/i18n';
import { STEPS, type Params, type Workflow, type WorkStep } from './steps';
import { brick, bricks } from '../bricks/registry';
import '../bricks/builders';
import type { DryRun } from '../bricks/dryrun';
import type { RunResult } from '../bricks/run';
import type { Kind } from '../bricks/types';

export const KIND_LABEL: Record<Kind, string> = { pdf: 'PDFs', image: 'pictures', word: 'Word documents', sheet: 'workbooks and CSV', slides: 'slides', text: 'text files', html: 'web pages', other: 'other files' };
const INTO: Record<string, string> = { web: 'a web page', pdf: 'one PDF', word: 'a Word document', sheet: 'a workbook' };

/** The bricks offered in the Add list: every PDF step, then the bricks that read and build any kind of file. */
export function addOptions(modules: { name: string }[]): string {
  const own = bricks().filter(b => !b.id.startsWith('test-') && !b.id.startsWith('gate-'));
  const pdf = own.filter(b => STEPS.some(s => s.id === b.id)), any = own.filter(b => !STEPS.some(s => s.id === b.id));
  return `<option value="">${esc(t('Add a brick…'))}</option>
    <optgroup label="${esc(t('Any file'))}">${any.map(b => `<option value="${b.id}">${esc(t(b.label))}</option>`).join('')}</optgroup>
    <optgroup label="${esc(t('PDFs'))}">${pdf.map(b => `<option value="${b.id}">${esc(t(b.label))}</option>`).join('')}</optgroup>
    ${modules.length ? `<optgroup label="${esc(t('My bricks'))}">${modules.map(m => `<option value="module:${esc(m.name)}">▸ ${esc(m.name)}</option>`).join('')}</optgroup>` : ''}`;
}

export function stepLabel(s: WorkStep): string {
  if (s.module) return `▸ ${s.module}`;
  if (s.step === 'merge') return t('Combine into');
  return t(brick(s.step)?.label ?? STEPS.find(x => x.id === s.step)?.label ?? s.step);
}

export function stepSummary(s: WorkStep): string {
  if (s.module) return t('Folded brick, kept at the version it was added with');
  if (s.step === 'combine') return t('Everything into {what}, “{name}”', { what: t(INTO[String(s.params.into)] ?? String(s.params.into)), name: String(s.params.name) });
  if (s.step === 'merge') return t('Everything into one PDF, “{name}”', { name: String(s.params.name) });
  if (s.step === 'topdf') return t('Each picture, document, sheet or text file becomes a PDF');
  return STEPS.find(x => x.id === s.step)?.summary(s.params) ?? '';
}

/** The small labels under a brick: what it is narrowed to, and when it stops the run. */
export function stepChips(s: WorkStep): string {
  const c: string[] = [];
  if (s.only?.length) c.push(t('only {kinds}', { kinds: s.only.map(k => t(KIND_LABEL[k])).join(', ') }));
  if (s.first) c.push(t('first {n}', { n: s.first }));
  if (s.mode === 'all') c.push(t('once on all files'));
  if (s.required) c.push(t('required'));
  if (s.mustPass) c.push(t('must pass'));
  return c.length ? `<span class="bchips">${c.map(x => `<span>${esc(x)}</span>`).join('')}</span>` : '';
}

/** The "works on" settings every brick has, after its own. */
export function extraFields(s: WorkStep): Field[] {
  const b = brick(s.step), kinds = b?.takes ?? ['pdf'];
  const f: Field[] = [];
  if (kinds.length > 1) f.push({ k: 'select', id: '_only', label: 'Works on', value: s.only?.[0] ?? '', options: [['', 'Every file it can'], ...kinds.map(k => [k, `Only ${KIND_LABEL[k]}`] as [string, string])] });
  f.push({ k: 'number', id: '_first', label: 'At most this many files (0 = all)', value: s.first ?? 0, min: 0, max: 100000, step: 1 });
  if (b?.mode === 'both') f.push({ k: 'select', id: '_mode', label: 'Runs', value: s.mode ?? 'each', options: [['each', 'On each file'], ['all', 'Once on all files']] });
  f.push({ k: 'check', id: '_required', label: 'Required: stop the run if it finds nothing to work on', value: !!s.required });
  f.push({ k: 'check', id: '_mustPass', label: 'Must pass: stop the run if it fails', value: !!s.mustPass });
  return f;
}

/** Splits what the settings dialog gave back into the brick's own settings and its "works on" ones. */
export function applyFields(s: WorkStep, v: Record<string, unknown>): void {
  const own: Params = {};
  for (const [k, x] of Object.entries(v)) if (!k.startsWith('_') && k !== 'pw') own[k] = x as string | number | boolean;
  s.params = { ...s.params, ...own };
  s.only = v._only ? [v._only as Kind] : undefined;
  s.first = Number(v._first) > 0 ? Math.floor(Number(v._first)) : undefined;
  s.mode = v._mode === 'all' ? 'all' : v._mode === 'each' ? 'each' : undefined;
  s.required = v._required ? true : undefined;
  s.mustPass = v._mustPass ? true : undefined;
}

const bar = (n: number, of: number) => `<span class="bkbar" aria-hidden="true"><i style="width:${of ? Math.round((n / of) * 100) : 0}%"></i></span>`;

export function dryPanel(d: DryRun): string {
  const total = d.files.length, row = (mark: string, cls: string, label: string, n: number) => `<div class="bkrow ${cls}"><span class="bmark">${mark}</span><span>${esc(t(label))}</span>${bar(n, total)}<b>${n}</b></div>`;
  const notFull = d.files.filter(f => f.mark !== 'full');
  return `<section class="bpanel" aria-label="${esc(t('Dry run'))}"><h3>${esc(t('Dry run'))} <small>${esc(t('nothing was moved or written'))}</small></h3>
    ${row('✓', 'ok', 'Reads fully', d.counts.full)}${row('◐', 'part', 'Best effort', d.counts.partial)}${row('✕', 'none', 'Can’t read', d.counts.none)}
    ${notFull.length ? `<ul class="bfiles">${notFull.map(f => `<li><span class="bmark ${f.mark === 'none' ? 'none' : 'part'}">${f.mark === 'none' ? '✕' : '◐'}</span><b>${esc(f.name)}</b> <small>${esc(f.why.join('; '))}</small></li>`).join('')}</ul>` : ''}
    <ol class="btrace">${d.bricks.map(b => `<li class="${b.nothing ? 'nothing' : ''}">${esc(b.label)} <small>${b.nothing ? esc(b.required ? t('nothing to do: required, so the run would stop') : t('nothing to do')) : esc(tn(b.takes, '{n} file', '{n} files'))}</small></li>`).join('')}</ol>
    ${d.fixes.map((f, i) => `<div class="bfix"><span>${esc(f.text)}</span>${f.insert || f.move ? `<button class="secondary press" data-fix="${i}">${esc(t('Do it'))}</button>` : ''}</div>`).join('')}
    ${d.notes.map(n => `<p class="hint">${esc(n)}</p>`).join('')}
    ${d.willStop ? `<p class="bstop">${esc(t('Would stop: {why}', { why: d.willStop }))}</p>` : ''}</section>`;
}

export function runPanel(r: Pick<RunResult, 'trace' | 'review' | 'stopped'> & { untouched?: { name: string }[] }, wrote: string[], retry = ''): string {
  const max = Math.max(1, ...r.trace.map(x => Math.max(x.before, x.after)));
  const list = (n: string[], of: number) => `<ul>${n.map(x => `<li>${esc(x)}</li>`).join('')}${of > n.length ? `<li>${esc(t('and {n} more', { n: of - n.length }))}</li>` : ''}</ul>`;
  // each brick opens to show the basket before and after it (always there to click, never behind a hover)
  return `<section class="bpanel" aria-label="${esc(t('Run'))}"><h3>${esc(r.stopped ? t('Stopped: {why}', { why: r.stopped }) : t('Done'))}</h3>
    <ol class="btrace">${r.trace.map(x => `<li class="${x.nothing ? 'nothing' : ''}"><details><summary><span>${esc(x.brick)} <small>${x.nothing ? esc(t('nothing to do')) : esc(t('took {n}, basket {a} → {b}', { n: x.took, a: x.before, b: x.after }))}</small></span>${bar(x.after, max)}</summary>
      <div class="bbasket"><div><b>${esc(t('Before'))}</b>${list(x.beforeNames, x.before)}</div><div><b>${esc(t('After'))}</b>${list(x.afterNames, x.after)}</div></div></details></li>`).join('')}</ol>
    ${wrote.length ? `<p class="hint">${esc(t('Made: {files}', { files: wrote.join(', ') }))}</p>` : ''}
    ${r.untouched?.length ? `<p class="hint">${esc(t('No brick used: {files}', { files: r.untouched.map(u => u.name).join(', ') }))}</p>` : ''}
    ${r.review.length ? `<ul class="bfiles">${r.review.map(v => `<li><span class="bmark none">✕</span><b>${esc(v.files.join(', '))}</b> <small>${esc(v.why)}</small></li>`).join('')}</ul>` : ''}
    ${r.review.length && retry ? `<div class="bfix"><span>${esc(retry)}</span><button class="secondary press" data-retry>${esc(t('Run them again'))}</button></div>` : ''}</section>`;
}

/** Applies a dry-run fix to the workflow: a brick added, or one moved up. */
export function applyFix(f: Workflow, fix: { insert?: { at: number; brick: string }; move?: { from: number; to: number } }) {
  if (fix.insert) { const b = brick(fix.insert.brick); if (b) f.steps.splice(fix.insert.at, 0, { step: b.id, params: structuredClone(b.defaults) }); }
  if (fix.move) { const [s] = f.steps.splice(fix.move.from, 1); f.steps.splice(fix.move.to, 0, s); }
}

/** The Windows Task Scheduler line that runs a flow on a folder every few minutes (no admin needed for your own tasks). */
export const scheduleLine = (name: string) =>
  `schtasks /Create /SC MINUTE /MO 5 /TN "PDFBrick - ${name.replace(/["%]/g, '')}" /TR "\\"%LOCALAPPDATA%\\PDFBrick\\pdfbrick.exe\\" run \\"C:\\Flows\\${name.replace(/["%\\/:*?<>|]/g, '')}.brickflow\\" \\"D:\\Scans\\""`;
