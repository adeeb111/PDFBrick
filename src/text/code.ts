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

function indentMarkup(src: string): string {
  const tokens = src.replace(/>\s+</g, '><').trim().split(/(?=<)|(?<=>)/).filter(t => t.trim());
  let depth = 0;
  return tokens.map(t => {
    if (/^<\//.test(t)) depth = Math.max(0, depth - 1);
    const line = '  '.repeat(depth) + t.trim();
    if (/^<[^/!?][^>]*>$/.test(t) && !/\/>$/.test(t) && !/^<(br|hr|img|input|meta|link)\b/i.test(t)) depth++;
    return line;
  }).join('\n');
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
