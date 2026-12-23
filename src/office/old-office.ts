// Files of Office 97 to 2003 (.doc, .xls, .ppt) as today's (.docx, .xlsx, .pptx), made on this computer by PDFBrick's own
// readers: no Office is needed and nothing in the file is run. What a reader does not carry over is named.
import { t } from '../i18n/i18n';

export class Locked extends Error { constructor() { super('it is protected with a password: open it in Office and save it without one'); } }
/** The new file, and what the old one had that is not in it. */
export interface Old { bytes: Uint8Array; left: string[] }

const NEW: Record<string, 'docx' | 'xlsx' | 'pptx'> = { doc: 'docx', dot: 'docx', xls: 'xlsx', xlt: 'xlsx', ppt: 'pptx', pps: 'pptx', pot: 'pptx' };
const endOf = (n: string) => (/\.([a-z]+)$/i.exec(n)?.[1] ?? '').toLowerCase();
/** Whether a file is one of these: by its ending and its first bytes (a .doc is often another kind of file). */
export const isOld = (name: string, b: Uint8Array) => endOf(name) in NEW && b.length > 512 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;

export async function fromOld(name: string, b: Uint8Array): Promise<Old & { name: string }> {
  const kind = NEW[endOf(name)];
  try {
    const r = kind === 'xlsx' ? (await import('./old-xls')).readXls(b) : kind === 'pptx' ? await (await import('./old-ppt')).readPpt(b) : (await import('./old-doc')).readDoc(b);
    return { ...r, name: name.replace(/\.[^.]+$/, `.${kind}`) };
  } catch (e) {
    /* (the readers say what is wrong with a plain Error; anything else is a file they could not follow) */
    if (e instanceof Locked || (e as Error)?.constructor === Error) throw e; throw new Error('it is damaged, or not a file of that kind');
  }
}

/** What was left out, in the app's language and in few words (the command line has the whole of it). */
export function leftWords(left: string[]): string {
  const K: [RegExp, string][] = [[/macro/, t('macros')], [/chart|^objects/, t('charts and objects')], [/picture/, t('older kinds of pictures')], [/draw|shape|text box/, t('some drawings')], [/comment/, t('comments')], [/animation|transition|sound/, t('movement and sound')], [/formula/, t('some formulas (their values stay)')], [/footer|automatic/, t('automatic dates and numbers')], [/pivot|filter|list|conditional|tables inside/, t('filters, rules and other extras')], [/damaged|could not/, t('damaged parts')]];
  return [...new Set(left.map(l => K.find(k => k[0].test(l))?.[1] ?? l))].join(', ');
}
