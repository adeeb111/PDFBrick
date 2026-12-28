// A diagram as SVG, by the code the app draws with (src/draw/picture.ts): what is asked for is checked, and what cannot be
// drawn is told in a sentence.
import { Refused, type DrawOptions, type Ops } from './types';
import { drawDiagram, readDiagram } from '../../src/draw/picture';
import { helvetica, measuredBy, spaced, type Measure } from '../../src/draw/measure';
import { lettersOf } from './letters';
import { inWords, t, type Entry, type Lang } from '../../src/i18n/say';

const LETTERS = 1_000_000, no = (what: string): never => { throw new Refused('bad-input', what); };
/** Options that can be used, or a refusal that names the one that cannot. */
function checked(given: unknown): DrawOptions {
  if (given === undefined) return {}; if (!given || typeof given !== 'object' || Array.isArray(given)) return no('The options must be an object.');
  const o = given as DrawOptions, table = (v: unknown) => v === undefined || (!!v && typeof v === 'object' && !Array.isArray(v));
  for (const [k, lo, hi] of [['width', 1, 100_000], ['height', 1, 100_000], ['minText', 1, 200], ['maxBoxes', 1, 5000]] as const) { const v = o[k]; if (v !== undefined && !(typeof v === 'number' && v >= lo && v <= hi)) no(`${k} must be a number from ${lo} to ${hi}.`); }
  if (o.theme !== undefined && o.theme !== 'light' && o.theme !== 'dark') no('theme must be light or dark.');
  if (o.idPrefix !== undefined && (typeof o.idPrefix !== 'string' || !o.idPrefix.trim())) no('idPrefix must be some letters.');
  if (o.font !== undefined && !(table(o.font) && typeof o.font.family === 'string' && table(o.font.widths) && table(o.font.bold))) no('font must have a family, and its widths as a table of numbers.');
  return o;
}
/** The host's own letter widths; Helvetica's for a letter it did not give. */
function measureOf(font: DrawOptions['font']): Measure | undefined {
  const { widths, bold } = font ?? {}; if (!widths) return undefined;
  const good = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= 4;
  return (text, size, b) => { let n = 0; for (const ch of spaced(text)) { const v = (b ? bold?.[ch] : undefined) ?? widths[ch]; n += good(v) ? v * size : helvetica(ch, size, b); } return n; };
}
/* (fr, fr-CA, zh-Hans: any language tag that is well made) */
const isTag = (s: string) => { try { return Intl.getCanonicalLocales(s).length === 1; } catch { return false; } };
function languageOf(w: DrawOptions['words']) {
  if (w === undefined) return undefined;
  if (!w || typeof w.lang !== 'string' || !isTag(w.lang) || !w.table || typeof w.table !== 'object') return no('words must have a language (fr, fr-CA) and a table of sentences.');
  return { lang: w.lang as Lang, table: w.table as Record<string, Entry> };
}

export function draw({ input, options }: Ops['draw']['in']): Ops['draw']['out'] {
  const o = checked(options);
  if (typeof input !== 'string' && (!input || typeof input !== 'object')) no('Give Mermaid text, or boxes and links.');
  if (typeof input === 'object' && input.direction !== undefined && input.direction !== 'down' && input.direction !== 'right') no('direction must be down or right.');
  if (typeof input === 'string' && input.length > LETTERS) throw new Refused('too-large', `The text is longer than ${LETTERS} letters.`);
  if (typeof input === 'object' && lettersOf(input, LETTERS) > LETTERS) throw new Refused('too-large', `The diagram is larger than ${LETTERS} letters.`);
  return measuredBy(measureOf(o.font), () => inWords(languageOf(o.words), () => {
    let plan: ReturnType<typeof readDiagram>;
    try { plan = readDiagram(input, o); } catch (e) { const m = String((e as Error)?.message ?? e); return no(m.length > 300 ? `${[...m].slice(0, 299).join('')}…` : m); }
    try { return drawDiagram(plan, o); } catch { throw new Refused('failed', t('The diagram could not be drawn.')); }
  }));
}
