// The dry run: what PDFBrick can read in each file, what each brick will find to do, and a better order where there is
// one. It suggests; it never blocks a run on quality. Only safety (a loop of folders, a path it refuses, a flow file it
// cannot trust) stops a run, and that is decided elsewhere (safe.ts, flowfile.ts).
import { READABLE, byName } from './kinds';
import { expand } from './flowfile';
import { brick } from './registry';
import type { Flow, Item, Kind, Mark, ModuleSource } from './types';

export interface FileCheck { name: string; kind: Kind; mark: Mark; why: string[] }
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

export const SCRIPTS = /<script\b|\bon[a-z]+\s*=|javascript:/i;

export async function checkFile(it: Item, probe: Probe): Promise<FileCheck> {
  if (!READABLE.includes(it.kind)) return { name: it.name, kind: it.kind, mark: 'none', why: ['PDFBrick cannot read this kind of file: convert it to PDF, Word, Excel or a picture'] };
  let bytes: Uint8Array;
  try { bytes = await it.read(); } catch (e) { return { name: it.name, kind: it.kind, mark: 'none', why: [`could not be read: ${(e as Error).message}`] }; }
  const why: string[] = [];
  let mark: Mark = 'full';
  if (it.kind === 'pdf' && probe.pdf) {
    const p = await probe.pdf(bytes).catch(() => null);
    if (!p) return { name: it.name, kind: it.kind, mark: 'none', why: ['the PDF is damaged'] };
    if (p.encrypted) return { name: it.name, kind: it.kind, mark: 'none', why: ['needs a password: remove it in PDFBrick first'] };
    if (!p.hasText) { mark = 'partial'; why.push('a scan with no text yet: add Make searchable (OCR) above'); }
  }
  if (it.kind === 'html' && SCRIPTS.test(new TextDecoder().decode(bytes.subarray(0, 4_000_000)))) { mark = 'partial'; why.push('scripts and active content are removed, never run'); }
  if (probe.losses) {
    const l = await probe.losses(it, bytes);
    if (l.length) { mark = 'partial'; why.push(...l.map(x => `${x} will not carry over`)); }
  }
  return { name: it.name, kind: it.kind, mark, why };
}

export async function dryRun(flow: Flow, input: Item[], probe: Probe = {}, modules: ModuleSource = () => undefined): Promise<DryRun> {
  const items = [...input].sort(byName);
  const files: FileCheck[] = [], notes: string[] = [], hashes: Record<string, string> = {};
  const { hash } = await import('./safe'), { limitProblem } = await import('./limits');
  for (const it of items) {
    const f = await checkFile(it, probe);
    if (f.mark !== 'none') {
      const b = await it.read();
      hashes[it.name] = await hash(b);
      const over = await limitProblem(it, b);
      if (over) { f.mark = 'none'; f.why = [over.replace(`${it.name}: `, '') + ': it will go to Review']; }
    }
    files.push(f);
  }
  const counts = { full: 0, partial: 0, none: 0 } as Record<Mark, number>;
  for (const f of files) counts[f.mark]++;

  const { steps } = expand(flow, modules);
  const have = new Map<Kind, number>();
  for (const f of files) if (f.mark !== 'none') have.set(f.kind, (have.get(f.kind) ?? 0) + 1);
  const bricks: BrickCheck[] = [], suggestions: string[] = [], fixes: Fix[] = [];
  const flat = flow.steps.every(s => !('module' in s));
  const suggest = (f: Fix) => { suggestions.push(f.text); fixes.push(flat ? f : { text: f.text }); };
  let willStop: string | undefined, combinedAt = -1, before = 0;
  steps.forEach((s, i) => {
    const b = brick(s.brick);
    const label = b?.label ?? s.brick;
    if (!b) { willStop ??= `${label} is not a brick in this PDFBrick`; return; }
    const kinds = b.takes.filter(k => (have.get(k) ?? 0) > 0 && (!s.only || s.only.includes(k)));
    let n = kinds.reduce((a, k) => a + (have.get(k) ?? 0), 0);
    if (s.first) n = Math.min(n, s.first);
    bricks.push({ index: i, label, takes: n, nothing: !n, required: !!s.required });
    if (!n) {
      if (s.required) willStop ??= `${label} is required but will find nothing to work on`;
      const others = [...have.keys()].filter(k => k !== 'pdf');
      if (b.takes.length === 1 && b.takes[0] === 'pdf' && others.length) suggest({ text: `${label} works on PDFs and finds none here: add Make PDFs above it`, insert: { at: i, brick: 'topdf' } });
      return;
    }
    const mode = s.mode ?? (b.mode === 'both' ? 'each' : b.mode);
    // a per-file PDF brick after everything was combined into one PDF: one bad file would fail the whole result
    if (combinedAt >= 0 && mode === 'each' && b.takes.includes('pdf') && before > 1 && ['ocr', 'compress'].includes(b.id))
      suggest({ text: `Run ${label} above Combine into, so one file it cannot handle goes to Review alone`, move: { from: i, to: combinedAt } });
    if (b.id === 'combine' && s.params.into === 'web' && s.params.shrink && kinds.includes('image')) notes.push('Pictures are shrunk to screen size for the web page; the originals are not changed (Combine into settings)');
    if (b.gives && !(b.id === 'combine' && s.params.keep)) {
      const k = b.gives(s.params);
      for (const t of kinds) have.delete(t);
      if (mode === 'all') { have.set(k, (have.get(k) ?? 0) + 1); if (b.id === 'combine' && k === 'pdf') { combinedAt = i; before = n; } }
      else have.set(k, (have.get(k) ?? 0) + n);
    }
  });
  return { files, bricks, suggestions, fixes, counts, willStop, notes, hashes };
}
