// Files of Office 97 to 2003 (.doc, .xls, .ppt) as today's (.docx, .xlsx, .pptx), made on this computer by PDFBrick's own
// readers: no Office is needed and nothing in the file is run. What a reader does not carry over is named.
import { t } from '../i18n/i18n';

export class Locked extends Error { constructor() { super('it is protected with a password: open it in Office and save it without one'); } }
/** The new file, and what the old one had that is not in it. */
export interface Old { bytes: Uint8Array; left: string[] }

const NEW: Record<string, 'docx' | 'xlsx' | 'pptx'> = { doc: 'docx', dot: 'docx', xls: 'xlsx', xlt: 'xlsx', ppt: 'pptx', pps: 'pptx', pot: 'pptx' };
const endOf = (n: string) => (/\.([a-z]+)$/i.exec(n)?.[1] ?? '').toLowerCase();
/** Whether a file is one of these: by its ending and its first bytes (a .doc is often another kind of file). */
export const isOld = (name: string, b: Uint8Array) => (endOf(name) in NEW && b.length > 512 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) || !!writtenAs(name, b);
/* what other programs often save as .doc: a text in RTF or a web page, which Word opens as what it is */
function writtenAs(name: string, b: Uint8Array): 'rtf' | 'html' | '' {
  if (NEW[endOf(name)] !== 'docx') return '';
  const s = new TextDecoder('windows-1252').decode(b.subarray(0, 4096)).replace(/\0/g, '').replace(/^(\u00ef\u00bb\u00bf|\u00ff\u00fe|\u00fe\u00ff)/, '').replace(/^\s*(<\?xml[^>]*>\s*|<!--[\s\S]*?-->\s*)*/, '');
  /* (one that does not end with its last bracket was cut short: refused as damaged, as before) */
  return s.startsWith('{\\rtf') ? (/\}[\s\0]*$/.test(new TextDecoder('windows-1252').decode(b.subarray(-64))) ? 'rtf' : '') : /^<(!doctype\s+html|html|head|body)\b/i.test(s) ? 'html' : '';
}
/** An RTF text or a web page as a Word file, with what of it did not come in. */
async function fromWritten(as: 'rtf' | 'html', b: Uint8Array, title: string): Promise<Old> {
  const { htmlToDocx, picturesForWord } = await import('./docx-io'), [w, h] = (await import('./paper')).paperSize(), left: string[] = [];
  let html: string;
  if (as === 'rtf') {
    const lost: import('../formats/documents').LeftOut = {};
    html = (await import('../formats/documents')).rtfToHtml(new TextDecoder('windows-1252').decode(b).trimStart(), lost);
    left.push(...(lost.pictures ? [t('Pictures')] : []), ...(lost.tables ? [t('Tables (their text came in)')] : []), ...(lost.notes ? [t('Footnotes and endnotes')] : []), ...(lost.comments ? [t('Comments')] : []), ...(lost.hidden ? [t('Hidden text')] : []), ...(lost.cut ? [t('the rest of the document (it is very long)')] : []), t('Fonts, sizes and colours'));
  } else {
    /* (in the letters the page says it is written in) */
    const said = /<meta\b[^>]*charset\s*=\s*["']?([\w-]+)/i.exec(new TextDecoder('windows-1252').decode(b.subarray(0, 4096)))?.[1];
    let page = (await import('../formats/registry')).decodeText(b);
    if (said && !/^utf/i.test(said)) try { page = new TextDecoder(said).decode(b); } catch { /* a name no reader knows: as read above */ }
    html = (await import('../text/sanitize')).sanitizeHtml(page, true);
    const pics = (s: string) => (s.match(/<img\b/gi) ?? []).length;
    left.push(...(pics(page) > pics(html) ? [t('Pictures')] : []), ...(/<style\b/i.test(page) ? [t('Fonts, sizes and colours')] : []));
  }
  if (!html.replace(/<(?!img\b)[^>]*>/gi, '').trim()) throw new Error('there are no words in it');
  return { bytes: htmlToDocx(await picturesForWord(html), { w, h, margin: 72 }, title), left };
}

export async function fromOld(name: string, b: Uint8Array): Promise<Old & { name: string }> {
  const kind = NEW[endOf(name)], as = writtenAs(name, b);
  try {
    const r = as ? await fromWritten(as, b, name.replace(/\.[^.]+$/, '')) : kind === 'xlsx' ? (await import('./old-xls')).readXls(b) : kind === 'pptx' ? await (await import('./old-ppt')).readPpt(b) : (await import('./old-doc')).readDoc(b);
    return { ...r, name: name.replace(/\.[^.]+$/, () => `.${kind}`) };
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
