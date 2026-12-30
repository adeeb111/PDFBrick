// The dry run: what PDFBrick can read in each file, what each brick will find to do, and a better order where there is
// one. It suggests; it never blocks a run on quality. Only safety (a loop of folders, a path it refuses, a flow file it
// cannot trust) stops a run, and that is decided elsewhere (safe.ts, flowfile.ts).
import { onLinux } from '../core/system';
import { READABLE, byName } from './kinds';
import { expand } from './flowfile';
import { brick } from './registry';
import { brickLabel, signedTooSoon, takes } from './run';
import { limitProblem, unnamed } from './limits';
import { hash } from './safe';
import { plainWhy } from '../workflow/steps';
import { t, tn } from '../i18n/i18n';
import type { BrickStep, Flow, Item, Kind, Mark, ModuleSource } from './types';

const needsOffice = () => (onLinux() ? t('needs LibreOffice on this computer') : t('needs Office or LibreOffice on this PC'));
export interface FileCheck { name: string; kind: Kind; mark: Mark; why: string[]; /** of its bytes, when it could be read */ hash?: string }
export interface BrickCheck { index: number; label: string; takes: number; nothing: boolean; required: boolean }
/** A suggestion Studio can apply in one tap: add a brick at a place, or move one up. Indexes are the flow's own
 *  (only given when the flow has no folded bricks, so they match what is on screen). */
export interface Fix { text: string; insert?: { at: number; brick: string }; move?: { from: number; to: number } }
export interface DryRun { files: FileCheck[]; bricks: BrickCheck[]; suggestions: string[]; fixes: Fix[]; counts: Record<Mark, number>; willStop?: string; notes: string[]; hashes: Record<string, string> }

/** What a file holds that will not carry over. Supplied by the app (Office and PDF checks); tests pass their own. */
export interface Probe {
  losses?(it: Item, bytes: Uint8Array): Promise<string[]> | string[];
  pdf?(bytes: Uint8Array): Promise<{ encrypted: boolean; hasText: boolean }>;
}

const STYLES = /<style\b|<link\b[^<>]*\brel\s*=\s*["']?stylesheet/i;
const SCRIPTS = /<script\b|<[a-z][^<>]*\son[a-z]+\s*=|javascript:/i, REMOTE = /<(img|source|video|audio|iframe)\b[^<>]*\s(src|srcset|poster)\s*=\s*["']?\s*(https?:)?\/\//i;
/** Formats only Office or LibreOffice on the PC can turn into a PDF. */
const OLD = /\.(doc|xls|ppt|odp)$/i;
/** Office files PDFBrick lays out into a PDF by itself (as own-pdf does); the others need Office or LibreOffice. */
const OWN = /\.(docx|pptx|ppsx|xlsx|xlsm|csv|tsv)$/i;
const SAVE_AS: Partial<Record<Kind, string>> = { word: '.docx', sheet: '.xlsx', slides: '.pptx' };
const intoPdf = (s?: BrickStep) => !!s && (s.brick === 'topdf' || (s.brick === 'combine' && s.params.into === 'pdf'));

/** One file: how well it is read by `first`, the first brick that takes it. */
export async function checkFile(it: Item, probe: Probe, first?: BrickStep): Promise<FileCheck> {
  const why: string[] = [], as = (mark: Mark, ...w: string[]): FileCheck => ({ name: it.name, kind: it.kind, mark, why: [...w, ...why] });
  if (!READABLE.includes(it.kind)) return as('none', t('PDFBrick cannot read this kind of file: convert it to PDF, Word, Excel or a picture'));
  let bytes: Uint8Array, over: string;
  try { over = await limitProblem(it, it.size < 0 ? await it.read() : undefined); if (over) return as('none', t('{why}: it will go to Review', { why: unnamed(it.name, over) })); bytes = await it.read(); }
  catch (e) { return as('none', t('could not be read: {why}', { why: plainWhy(e) })); }
  const ole = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  const desktop = '__TAURI_INTERNALS__' in globalThis, office = ['word', 'sheet', 'slides'].includes(it.kind);
  if (OLD.test(it.name)) {
    /* (own-pdf reads files of Office 97 to 2003 itself) */ const own = ole && /\.(doc|xls|ppt)$/i.test(it.name);
    if (!intoPdf(first) || !(desktop || own)) return as('none', SAVE_AS[it.kind] ? t('a format PDFBrick cannot read here: save it as {ext} first', { ext: SAVE_AS[it.kind]! }) : t('an old Office format PDFBrick cannot read here: save it as .docx, .xlsx or .pptx first'));
    if (!own) why.push(needsOffice());
  } else if (office && intoPdf(first) && !OWN.test(it.name)) {
    /* an OpenDocument or RTF file is read here, but made into a PDF only by Office or LibreOffice on the PC */
    if (!desktop) return as('none', t('This kind of file needs the PDFBrick desktop app with Microsoft Office or LibreOffice on the PC: PDFBrick lays out .docx, .pptx, .xlsx and .csv itself, but not this kind.'));
    why.push(needsOffice());
  } else if (ole && ['word', 'sheet', 'slides'].includes(it.kind)) return as('none', t('needs a password: remove it in Office first'));
  if (it.kind === 'pdf' && probe.pdf) {
    const p = await probe.pdf(bytes).catch(() => null);
    if (!p) return as('none', t('the PDF is damaged'));
    if (p.encrypted) return as('none', t('needs a password: remove it in PDFBrick first'));
    if (!p.hasText) why.push(t('a scan with no text yet: add Make searchable (OCR) above'));
  }
  if (it.kind === 'html') {
    const s = (await import('../formats/registry')).decodeText(bytes);
    if (SCRIPTS.test(s)) why.push(t('scripts and active content are removed, never run'));
    if (REMOTE.test(s)) why.push(t('pictures from the web are left out: nothing is fetched'));
    /* a page is laid out as a document (Write), so its own style sheets do not carry over */
    if (STYLES.test(s)) why.push(t("the page's own styles are not kept: it is laid out as a document"));
  }
  if (probe.losses) {
    try { why.push(...(await probe.losses(it, bytes)).map(x => t('{what} will not carry over', { what: x }))); }
    catch (e) { return as('none', plainWhy(e)); }
  }
  return { ...as(why.length ? 'partial' : 'full'), hash: await hash(bytes) };
}

/** Bricks that give the same result on each file as on the files put together: better above Combine into. */
const PER_FILE = ['ocr', 'compress', 'secure', 'flatten', 'nocomments', 'paper', 'dark'];

/** The first brick that takes a file: how well the file is read depends on it. */
const firstFor = (steps: BrickStep[], it: Item) => steps.find(s => takes({ ...s, first: undefined }, [it]).length);
/** A file that changed since the dry run, checked as the dry run did. */
export const checkAgain = (it: Item, probe: Probe, flow: Flow, modules: ModuleSource = () => undefined) => checkFile(it, probe, firstFor(expand(flow, modules).steps, it));

export async function dryRun(flow: Flow, input: Item[], probe: Probe = {}, modules: ModuleSource = () => undefined): Promise<DryRun> {
  const { steps, from } = expand(flow, modules);
  const items = [...input].sort(byName), files: FileCheck[] = [], notes: string[] = [], hashes: Record<string, string> = {};
  for (const it of items) {
    const f = await checkFile(it, probe, firstFor(steps, it));
    if (f.hash) hashes[it.sources[0]?.file ?? it.name] = f.hash;
    files.push(f);
  }
  const counts = { full: 0, partial: 0, none: 0 } as Record<Mark, number>;
  for (const f of files) counts[f.mark]++;

  // the files as they go down the stack: only what kind each is, and whether a brick has worked on it
  let basket: { kind: Kind; final?: boolean; name: string; used?: boolean }[] = files.filter(f => f.mark !== 'none').map(f => ({ kind: f.kind, name: f.name }));
  const bricks: BrickCheck[] = [], suggestions: string[] = [], fixes: Fix[] = [];
  const flat = flow.steps.every(s => !('module' in s));
  const suggest = (f: Fix) => { suggestions.push(f.text); fixes.push(flat ? f : { text: f.text }); };
  let willStop = signedTooSoon(steps), combinedAt = -1;
  steps.forEach((s, i) => {
    const b = brick(s.brick), label = brickLabel(s, from[i]);
    const took = b ? takes(s, basket) : [];
    bricks.push({ index: i, label, takes: took.length, nothing: !took.length, required: !!s.required });
    if (!b) { willStop ??= t('{brick} is not a brick in this PDFBrick', { brick: label }); return; }
    if (!took.length) {
      if (s.required) willStop ??= t('{brick} is required but will find nothing to work on', { brick: label });
      if (b.takes.length === 1 && b.takes[0] === 'pdf' && basket.some(x => !x.final && x.kind !== 'pdf' && x.kind !== 'other') && !fixes.some(f => f.insert)) suggest({ text: t('{brick} works on PDFs and finds none here: add Make PDFs above it', { brick: label }), insert: { at: i, brick: 'topdf' } });
      return;
    }
    const all = b.mode === 'all', kind = b.gives?.(s.params);
    // a per-file brick after everything was combined into one PDF: one bad file would fail the whole result
    if (combinedAt >= 0 && !all && PER_FILE.includes(b.id)) suggest({ text: t('Run {brick} above Combine into, so one file it cannot handle goes to Review alone', { brick: label }), move: { from: i, to: combinedAt } });
    if (b.id === 'combine' && s.params.into === 'web' && s.params.shrink && took.some(x => x.kind === 'image')) notes.push(t('Pictures are shrunk to screen size for the web page; the originals are not changed (Combine into settings)'));
    took.forEach(x => { x.used = true; });
    if (!kind) return;
    const keep = b.id === 'combine' && !!s.params.keep;
    if (all) basket = [{ kind, name: label, used: true, final: keep }, ...(keep ? basket : basket.filter(x => !took.includes(x)))];
    else took.forEach(x => { x.kind = kind; });
    if (b.id === 'combine' && kind === 'pdf' && !keep && took.length > 1) combinedAt = i;
  });
  const idle = basket.filter(x => !x.used).map(x => x.name);
  if (idle.length) notes.push(tn(idle.length, 'No brick works on {files}: it would go to Review, or stay as it is', 'No brick works on {files}: they would go to Review, or stay as they are', { files: idle.length > 5 ? `${idle.slice(0, 5).join(', ')}…` : idle.join(', ') }));
  return { files, bricks, suggestions, fixes, counts, willStop, notes, hashes };
}
