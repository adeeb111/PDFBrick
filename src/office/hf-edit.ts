// Write's header and footer: typed as plain lines, with {page} and {pages} for the page number and the number of
// pages. A header read from a Word file keeps its own formatting (and its part in the file, office/package.ts) until
// its words are changed here.
import { askForm } from '../app/form';
import { esc } from '../app/dom';
import { STYLES } from '../text/word';
import { t } from '../i18n/i18n';
import type { HFPart, HFSet } from '../draw/model';

const FIELD = /<span\b[^>]*data-field="(page|pages)"[^>]*>[\s\S]*?<\/span>/g;
/** A header's words, a line per paragraph, its fields as {page} and {pages}. */
export function hfText(html = ''): string {
  if (!html) return '';
  const d = new DOMParser().parseFromString(`<body>${html.replace(FIELD, (_m, f) => `{${f}}`)}</body>`, 'text/html');
  const lines = [...d.body.querySelectorAll('p,h1,h2,h3,li,td')].filter(e => !e.querySelector('p,h1,h2,h3,li,td')).map(e => (e.textContent ?? '').trim());
  return (lines.length ? lines : [(d.body.textContent ?? '').trim()]).join('\n').replace(/\n+$/, '');
}
/** Formatting the plain lines cannot keep: pictures, tables, several fonts or colours. */
const rich = (html = '') => /<(img|table)\b/i.test(html) || (html.match(/font-family|color:|font-weight:7|font-style:italic/g) ?? []).length > 1;
/** Plain lines as a header's rich text: small grey text, set left, centre or right. */
export function hfHtml(text: string, align: string): string {
  const css = `${STYLES[0].css};margin:0;font-size:9px;color:#5B6270${align !== 'left' ? `;text-align:${align}` : ''}`;
  return text.split('\n').map(l => `<p data-style="normal" style="${css}">${esc(l).replace(/\{(page|pages)\}/g, (_m, f) => `<span data-field="${f}">#</span>`) || '<br>'}</p>`).join('');
}
const alignOf = (html = '') => /text-align:\s*(center|right)/.exec(html)?.[1] ?? (html ? 'left' : 'center');

/** Asks for the header and footer: the new set (undefined when there are none), or null when cancelled or unchanged. */
export async function editHeaders(hf: HFSet | undefined): Promise<HFSet | undefined | null> {
  const h = hfText(hf?.header?.html), f = hfText(hf?.footer?.html);
  const kept = rich(hf?.header?.html) || rich(hf?.footer?.html);
  const hint = [t('Type {page} for the page number and {pages} for the number of pages.', { page: '{page}', pages: '{pages}' }), kept ? t('Changing the words here replaces the formatting they have now.') : ''].filter(Boolean).join(' ');
  /* raw: the labels are already in the chosen language */
  const v = await askForm(t('Header and footer'), [
    { k: 'area', id: 'h', label: t('Header'), value: h, rows: 2, raw: true },
    { k: 'area', id: 'f', label: t('Footer'), value: f, rows: 2, raw: true },
    { k: 'select', id: 'al', label: t('Place'), value: alignOf(hf?.footer?.html || hf?.header?.html), options: [['left', t('Left')], ['center', t('Center')], ['right', t('Right')]], raw: true },
    { k: 'check', id: 'first', label: t('Leave the first page without them'), value: !!hf?.titlePg && !hf.firstHeader && !hf.firstFooter, raw: true },
  ], t('Apply'), hint);
  if (!v) return null;
  const nh = String(v.h ?? '').replace(/\r/g, '').trimEnd(), nf = String(v.f ?? '').replace(/\r/g, '').trimEnd(), al = String(v.al), first = !!v.first;
  const out: HFSet = { ...(hf ?? {}) };
  const put = (key: 'header' | 'footer', was: string, now: string) => {
    // words not changed and the same place: the part stays exactly as it was (its formatting, its place in the file)
    if (now === was && alignOf(out[key]?.html) === al) return;
    const part: HFPart | undefined = now ? { html: hfHtml(now, al) } : undefined;
    out[key] = part;
    // even pages show the same, unless the file gave them their own and they were not changed
    if (out.evenOdd) out[key === 'header' ? 'evenHeader' : 'evenFooter'] = part;
  };
  put('header', h, nh); put('footer', f, nf);
  if (first) { out.titlePg = true; delete out.firstHeader; delete out.firstFooter; }
  else if (hf?.titlePg && !hf.firstHeader && !hf.firstFooter) delete out.titlePg;
  const any = ['header', 'footer', 'firstHeader', 'firstFooter', 'evenHeader', 'evenFooter'].some(k => (out as Record<string, unknown>)[k]);
  return any ? out : undefined;
}
