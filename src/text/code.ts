// Code blocks: pasted code keeps its spacing, is coloured by language, and can be tidied with
// Format. Colours are written inline, so they go into the PDF as real, selectable text.
import { cssStack } from './fonts';
import { t } from '../i18n/i18n';

export const CODE_CSS = `font-size:9.5px;line-height:1.4;margin:0 0 8px;padding:6px 8px;background-color:#F6F8FA;color:#1F2328;white-space:pre-wrap;font-family:${cssStack('Noto Sans Mono')}`;

// GitHub's light colours for each kind of token
const COLOURS: Record<string, string> = {
  keyword: '#CF222E', built_in: '#8250DF', type: '#8250DF', literal: '#0550AE', number: '#0550AE', operator: '#CF222E',
  string: '#0A3069', regexp: '#0A3069', symbol: '#0550AE', class: '#953800', function: '#8250DF', title: '#8250DF',
  params: '#1F2328', comment: '#6E7781', doctag: '#CF222E', meta: '#0550AE', tag: '#116329', name: '#116329',
  attr: '#0550AE', attribute: '#0550AE', variable: '#953800', property: '#0550AE', section: '#0550AE', bullet: '#953800', addition: '#116329', deletion: '#82071E',
};

const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));

/** A code block's HTML: highlighted when the language is known or can be guessed. */
export async function codeHtml(text: string, lang = 'auto'): Promise<{ html: string; lang: string }> {
  const hljs = (await import('highlight.js/lib/common')).default;
  // obvious cases first; the guesser can mistake JSON for Python
  // JSON only when it starts like JSON and parses (the parse is skipped for anything else); markup by its first tag
  if (lang === 'auto') { if (/^\s*[[{]/.test(text)) { try { JSON.parse(text); lang = 'json'; } catch { /* not JSON */ } } else if (/^\s*<[!?a-zA-Z]/.test(text)) lang = /<html|<!doctype html|<div|<p[\s>]/i.test(text) ? 'html' : 'xml'; }
  let res: { value: string; language?: string };
  try { res = lang !== 'auto' && hljs.getLanguage(lang) ? hljs.highlight(text, { language: lang, ignoreIllegals: true }) : hljs.highlightAuto(text); }
  catch { res = { value: esc(text) }; }
  // hljs marks tokens with classes; turn them into inline colours (classes do not survive saving)
  const doc = new DOMParser().parseFromString(`<body>${res.value}</body>`, 'text/html');
  doc.body.querySelectorAll('span[class]').forEach(s => {
    const kind = [...s.classList].map(c => c.replace(/^hljs-/, '').split('.')[0]).find(c => COLOURS[c]);
    if (kind) s.setAttribute('style', `color:${COLOURS[kind]}`);
    s.removeAttribute('class');
  });
  const used = lang === 'auto' ? res.language ?? 'plaintext' : lang;
  return { html: `<div data-code="${used.replace(/[^\w+#-]/g, '')}" style="${CODE_CSS.replace(/"/g, '\x27')}">${doc.body.innerHTML || '<br>'}</div>`, lang: used };
}

/** The plain text of a code block, lines kept. */
export function codeText(block: HTMLElement): string {
  return (block.innerText ?? block.textContent ?? '').replace(/ /g, ' ').replace(/\n$/, '');
}

/** The words of each code block in a text. */
export const codeIn = (ed: HTMLElement) => new Set([...ed.querySelectorAll<HTMLElement>('[data-code]')].map(codeText));
/** Colours the code blocks whose words changed, until `still` says the text shown is another one. A block left as it was
 *  (`was`, from codeIn) is not touched: guessed again, one that says its language (```mermaid) got another, and a file
 *  only looked at was marked as changed. */
export async function recolour(ed: HTMLElement, still: () => boolean, was: Set<string>) {
  for (const b of [...ed.querySelectorAll<HTMLElement>('[data-code]')]) {
    const text = codeText(b); if (was.has(text)) continue;
    /* the language is guessed again, since the text may have changed completely; a diagram stays one */
    const { html } = await codeHtml(text, b.dataset.code === 'mermaid' ? 'mermaid' : 'auto');
    /* (another file's words are in the box by now: they are left alone) */
    if (b.isConnected && still()) b.outerHTML = html;
  }
}

function indentMarkup(src: string): string {
  /* a <pre> or <textarea> keeps every space it has: it is set aside whole, and put back as it was */
  const kept: string[] = [];
  const held = src.replace(/<(pre|textarea)\b[\s\S]*?<\/\1\s*>/gi, m => { kept.push(m); return `<!--PDFBRICK-KEEP-${kept.length - 1}-->`; });
  /* only space that holds a line break is layout; a lone space between tags is a space in the text: it stays, with
     the tags on either side of it kept on its line */
  const tokens = held.replace(/>\s*\n\s*</g, '><').trim().split(/(?=<)|(?<=>)/).filter(t => t.trim() || !t.includes('\n'));
  const lines: string[] = [];
  let depth = 0, glue = false;
  for (const t of tokens) {
    if (!t.trim()) { if (lines.length) { lines[lines.length - 1] += t; glue = true; } continue; }
    if (/^<\//.test(t)) depth = Math.max(0, depth - 1);
    if (glue) lines[lines.length - 1] += t.trim(); else lines.push('  '.repeat(depth) + t.trim());
    glue = false;
    if (/^<[^/!?][^>]*>$/.test(t) && !/\/>$/.test(t) && !/^<(br|hr|img|input|meta|link)\b/i.test(t)) depth++;
  }
  return lines.join('\n').replace(/<!--PDFBRICK-KEEP-(\d+)-->/g, (_, i: string) => kept[+i]);
}

/** Tidies code: JSON, XML and HTML here; JavaScript, TypeScript, CSS and more through Prettier. */
export async function formatCode(text: string, lang: string): Promise<string> {
  const l = lang.toLowerCase();
  if (/^\s*[[{]/.test(text)) { try { return JSON.stringify(JSON.parse(text), null, 2); } catch { /* not JSON after all */ } }
  if (l === 'xml' || l === 'html') return indentMarkup(text);
  const parser = { javascript: 'babel', js: 'babel', typescript: 'typescript', ts: 'typescript', css: 'css', scss: 'scss', less: 'less', json: 'json', markdown: 'markdown', yaml: 'yaml', graphql: 'graphql' }[l];
  if (!parser) throw new Error(t('Format works for JSON, XML, HTML, JavaScript, TypeScript, CSS, YAML and Markdown. This looks like {lang}; its spacing is kept as it is.', { lang }));
  const prettier = await import('prettier/standalone');
  const plugins = await Promise.all([import('prettier/plugins/babel'), import('prettier/plugins/estree'), import('prettier/plugins/typescript'), import('prettier/plugins/postcss'), import('prettier/plugins/markdown'), import('prettier/plugins/yaml'), import('prettier/plugins/graphql')]);
  return (await prettier.format(text, { parser, plugins: plugins as never })).replace(/\n$/, '');
}
