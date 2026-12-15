// Print presets: settings kept under a name ("Draft, two-sided", "Class handouts"), optionally for one printer.
// A few ready-made ones come with PDFBrick; the person's own are kept on this computer.
import type { PrintOpts } from '../app/print-layout';
import { t } from '../i18n/i18n';

/** What a preset keeps: how to print, not what (the pages, a chosen part, marks on this document's pages). */
export type Settings = Omit<PrintOpts, 'which' | 'range' | 'subset' | 'reverse' | 'area' | 'areaAll' | 'paint' | 'skip'>;
/** en: a ready-made preset's name in English, the same in every language */
export interface Preset { name: string; opts: Partial<Settings>; printer?: string; builtIn?: boolean; en?: string }

const KEY = 'pdfbrick.print.presets';

// the ready-made names are read when shown, in the language chosen then
export const BUILT_IN: Preset[] = [
  { en: 'Draft: two-sided, grayscale', get name() { return t('Draft: two-sided, grayscale'); }, builtIn: true, opts: { handling: 'scale', sizing: 'fit', quality: 'draft', gray: true, duplex: 'long' } },
  { en: 'Handouts: 3 slides with notes', get name() { return t('Handouts: 3 slides with notes'); }, builtIn: true, opts: { handling: 'handout', perSheet: 3, noteLines: true, slideNumbers: true } },
  { en: 'Booklet with cutting guides', get name() { return t('Booklet with cutting guides'); }, builtIn: true, opts: { handling: 'booklet', cutGuides: true, gutter: 0 } },
  { en: 'Poster with assembly guide', get name() { return t('Poster with assembly guide'); }, builtIn: true, opts: { handling: 'tile', scale: 200, overlap: 18, assembly: true, tileLabels: true, cutGuides: true } },
  { en: 'Engineering: exact size with ruler', get name() { return t('Engineering: exact size with ruler'); }, builtIn: true, opts: { handling: 'engineering', sizing: 'actual', scaleFrom: 1, scaleTo: 1, ruler: true, quality: 'high' } },
];

export function presets(): Preset[] {
  try { const mine = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Preset[]; return [...BUILT_IN, ...mine.filter(p => p && typeof p.name === 'string')]; } catch { return [...BUILT_IN]; }
}

/** Keeps the settings under a name (replacing one of the same name). Built-in names are not overwritten. */
export function savePreset(name: string, o: PrintOpts, printer?: string) {
  const { which: _w, range: _r, subset: _s, reverse: _v, area: _a, areaAll: _aa, paint: _p, skip: _k, ...opts } = o;
  const clean = name.trim().slice(0, 60);
  /* (a ready-made name is refused as it reads now and in English, so another language does not show it twice) */
  const taken = (b: Preset) => [b.name, b.en].some(n => n?.toLowerCase() === clean.toLowerCase());
  if (!clean || clean === '+' || clean === '-' || BUILT_IN.some(taken)) throw new Error(t('Choose another name.'));
  const mine = presets().filter(p => !p.builtIn && p.name !== clean);
  mine.push({ name: clean, opts, printer });
  try { localStorage.setItem(KEY, JSON.stringify(mine)); } catch { throw new Error(t('The settings could not be kept on this computer.')); }
}

export function deletePreset(name: string) {
  const mine = presets().filter(p => !p.builtIn && p.name !== name);
  try { localStorage.setItem(KEY, JSON.stringify(mine)); } catch { /* not kept */ }
}
