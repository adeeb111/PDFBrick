import type { Kind } from './types';

const BY_NAME: [RegExp, Kind][] = [
  [/\.pdf$/i, 'pdf'],
  [/\.(png|jpe?g|webp|gif|bmp)$/i, 'image'], /* (not TIFF: nothing here can read one) */
  [/\.(docx|doc|odt|rtf)$/i, 'word'],
  [/\.(xlsx|xlsm|xls|ods|csv|tsv)$/i, 'sheet'],
  [/\.(pptx|ppt|ppsx|odp)$/i, 'slides'],
  [/\.html?$/i, 'html'],
  [/\.(txt|log|md|markdown|json|xml|ya?ml|cfg|conf|ini|cli|text)$/i, 'text'],
];

/** What kind of file this is, by its name and, when the name says nothing, its first bytes. */
export function kindOf(name: string, head?: Uint8Array): Kind {
  for (const [re, k] of BY_NAME) if (re.test(name)) return k;
  if (head && head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46) return 'pdf';
  if (head && ((head[0] === 0x89 && head[1] === 0x50) || (head[0] === 0xff && head[1] === 0xd8))) return 'image';
  return 'other';
}

/** Files PDFBrick reads: the rest are marked "can't read" in the dry run. */
export const READABLE: Kind[] = ['pdf', 'image', 'word', 'sheet', 'slides', 'text', 'html'];

/** Natural, case-blind order ("2.pdf" before "10.pdf"): every run of a flow takes files in the same order. */
export const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, 'en', { numeric: true, sensitivity: 'base' }) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
