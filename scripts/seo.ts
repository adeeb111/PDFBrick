// The website's findable pages, made from sources that must not drift from them:
//   geo/products/pdfbrick.json   reviewed facts   -> site/product-facts.html, product-facts.json, llms.txt, home JSON-LD
//   src/tools/registry.ts (text), about.ts, learn.ts, how.ts -> site/tools/ (one page per tool) and its index
//   content/how-it-works/*.md                        -> illustrated methods on the existing tool URLs (first, where a tool has one)
//   content/blog/*.md                                -> site/blog/ and its index
//   content/agents/*.md, geo/agent-tools.json (npm run agent-tools) -> site/agents/: page, guide.md, tools.json
//   HOW-TO-USE.md, docs/THEORY-OF-EVERYTHING.md      -> site/how-to-use.html, site/theory-of-everything.html
//   all of the above                                 -> site/sitemap.xml
// npm run seo           writes them
// npm run seo -- --check  fails when any is stale or a page breaks a rule (the Pages workflow runs it before publishing)
// Node strips the types; about.ts, learn.ts, how.ts and tool-icons.ts have no imports, the registry and rows.ts are read as text.
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { ABOUT as SAID } from '../src/tools/about.ts';
/* (the app's Windows and Linux versions each say this in their own words; the website speaks to both) */
const ABOUT: Record<string, string> = Object.fromEntries(Object.keys(SAID).map(k => [k, (SAID as Record<string, string>)[k].replace('Windows app only.', 'Windows or Linux app.')]));
import { LEARN, SOURCE } from '../src/tools/learn.ts';
import { HOW } from '../src/tools/how.ts';
import { toolIcons } from '../src/ui/tool-icons.ts';
import { contentDate } from './seo-dates.mjs';
import { slugOf } from './site-slugs.ts';
import { readToolLessons } from './tool-lessons.mjs';
import { linkProblems } from './seo-links.mjs';
import { countedFiles, countProblems } from './seo-counts.mjs';
import { GUIDES } from './site-guides.ts';

const SITE = 'https://pdfbrick.com/';
const CHECK = process.argv.includes('--check');
const readText = (path: string) => readFileSync(path, 'utf8').replace(/\r\n?/g, '\n');
const DATE_PATH = 'geo/page-dates.json';
const previousDates = existsSync(DATE_PATH) ? JSON.parse(readText(DATE_PATH)) : {};
const nextDates: Record<string, { hash: string; lastmod: string }> = {};
const F = JSON.parse(readText('geo/products/pdfbrick.json')) as {
  name: string; released_version: string; release_status: string; reviewed: string; release_url: string; slogan: string;
  description: string; requirements: string; languages: string[]; license: string; license_url: string;
  features: { text: string; url: string; link?: string }[]; limitations: string[]; privacy: string; sources: string[];
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const svg = (paths: string, cls = '') => `<svg${cls ? ` class="${cls}"` : ''} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const SHIELD = svg('<path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6z"/><path d="m9 12 2 2 4-4"/>');
const THEME = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg>';

// ---------------------------------------------------------------- the tools, as the app lists them
const GROUP_NAMES: Record<string, string> = { automate: 'Automate', organize: 'Organize', edit: 'Edit', convert: 'Convert', optimize: 'Optimize and extract', protect: 'Protect and share' };
const reg = readText('src/tools/registry.ts');
const TOOLS = [...reg.matchAll(/t\(\{ id: '([^']+)', label: '([^']+)', group: '([^']+)', icon: '([^']+)'([^\n]*)/g)].map(m => ({
  id: m[1], label: m[2], group: m[3], icon: m[4],
  keywords: [...(m[5].match(/keywords: \[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([^']+)'/g)].map(k => k[1]),
  needsDocument: !/needsDocument: false/.test(m[5]),
  pack: m[5].match(/pack: '([^']+)'/)?.[1],
}));
if (TOOLS.length !== (reg.match(/\bt\(\{/g) ?? []).length) throw new Error('src/tools/registry.ts: each tool is one line, t({ id, label, group, icon … }); one is written another way, and would have no page');
for (const t of TOOLS) if (!GROUP_NAMES[t.group]) throw new Error(`${t.id}: its group (${t.group}) has no name in GROUP_NAMES`);
/** Tools the browser can't run (they use Word or LibreOffice on the PC); keep in step with src/app/solo.ts. */
const DESKTOP_ONLY = new Set([...readText('src/app/solo.ts').match(/DESKTOP_ONLY = new Set\(\[([^\]]*)\]/)![1].matchAll(/'([^']+)'/g)].map(m => m[1]));
const ROW_ICONS = Object.fromEntries([...readText('src/ui/rows.ts').matchAll(/^\s+([a-zA-Z]+): '(<[^']*)',?$/gm)].map(m => [m[1], m[2]]));

// ---------------------------------------------------------------- a small Markdown reader (what our docs use, no more)
function inline(s: string): string {
  return esc(s)
    /* (`` a`b `` holds a backtick, as in Markdown) */
    .replace(/``\s?(.+?)\s?``/g, (_m, c: string) => `<code>${c.replace(/`/g, '&#96;')}</code>`)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, text, url) => `<a href="${url.replace(/&amp;/g, '&')}">${text}</a>`);
}
const idOf = (s: string) => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export function markdown(md: string): { html: string; toc: { id: string; text: string }[] } {
  const lines = md.replace(/\r/g, '').split('\n'), out: string[] = [], toc: { id: string; text: string }[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith('```')) { const body: string[] = []; i++; while (i < lines.length && !lines[i].startsWith('```')) body.push(lines[i++]); i++; out.push(`<pre><code>${esc(body.join('\n'))}</code></pre>`); continue; }
    // raw HTML (figures, drawings): kept as written, up to the next blank line
    if (l.startsWith('<')) { const body: string[] = []; while (i < lines.length && lines[i].trim()) body.push(lines[i++]); out.push(body.join('\n')); continue; }
    const h = l.match(/^(#{1,4})\s+(.*?)(?:\s+\{#([a-z0-9-]+)\})?$/);
    if (h) { const n = h[1].length, text = inline(h[2]), id = h[3] ?? idOf(h[2]); if (n === 2) toc.push({ id, text: h[2].replace(/[`*]/g, '') }); out.push(`<h${n} id="${id}">${text}</h${n}>`); i++; continue; }
    if (/^---+$/.test(l.trim())) { out.push('<hr>'); i++; continue; }
    if (l.startsWith('|')) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].startsWith('|')) { rows.push(lines[i].replace(/^\||\|$/g, '').split('|').map(c => c.trim())); i++; }
      const body = rows.filter(r => !r.every(c => /^:?-+:?$/.test(c)));
      const [head, ...rest] = body;
      out.push(`<div class="tablewrap"><table><thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rest.map(r => `<tr>${r.map(c => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (l.startsWith('> ')) { const body: string[] = []; while (i < lines.length && lines[i].startsWith('>')) body.push(lines[i++].replace(/^>\s?/, '')); out.push(`<blockquote><p>${inline(body.join(' '))}</p></blockquote>`); continue; }
    const li = l.match(/^(\s*)([-*]|\d+\.)\s+(.*)$/);
    if (li) {
      const ordered = /\d/.test(li[2]), items: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^\s*([-*]|\d+\.)\s+(.*)$/);
        if (m) { items.push(m[2]); i++; continue; }
        if (lines[i].startsWith('  ') && lines[i].trim() && items.length) { items[items.length - 1] += ' ' + lines[i].trim(); i++; continue; }
        break;
      }
      out.push(`<${ordered ? 'ol' : 'ul'}>${items.map(x => `<li>${inline(x)}</li>`).join('')}</${ordered ? 'ol' : 'ul'}>`);
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|```|\||> |\s*([-*]|\d+\.)\s|<|---+$)/.test(lines[i])) para.push(lines[i++].trim());
    out.push(`<p>${inline(para.join(' '))}</p>`);
  }
  return { html: out.join('\n'), toc };
}

// ---------------------------------------------------------------- the page around every reading page
/** A search-result description: at most 160 characters, cut at a sentence end, else at a word. */
function short(d: string): string {
  if (d.length <= 160) return d;
  const cut = d.slice(0, 160);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\u0020'));
  if (end > 80) return cut.slice(0, end + 1);
  return cut.slice(0, cut.lastIndexOf(' ', 157)).replace(/[,;:]$/, '') + '…';
}
type Page = { path: string; title: string; description: string; body: string; jsonld?: object[]; nav?: string; ogType?: string; lastmod: string };
function page(p: Page): string {
  const url = SITE + p.path.replace(/index\.html$/, '');
  const ld = (p.jsonld ?? []).map(o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`).join('\n');
  const navLink = (href: string, text: string) => `<a href="${href}"${p.nav === href ? ' aria-current="page"' : ''}>${text}</a>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(short(p.description))}">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'">
<link rel="canonical" href="${url}">
<meta property="og:type" content="${p.ogType ?? 'website'}">
<meta property="og:site_name" content="PDFBrick">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(p.title.replace(/ \| PDFBrick$/, ''))}">
<meta property="og:description" content="${esc(p.description)}">
<meta property="og:image" content="${SITE}assets/og.png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#FFFFFF">
<link rel="icon" href="/assets/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<script src="/assets/theme.js"></script>
<link rel="stylesheet" href="/assets/page.css">
${ld}
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="top"><div class="wrap"><a class="mark" href="/"><img src="/assets/icon.svg" alt="" width="30" height="30">PDFBrick</a>
<nav aria-label="Site">${navLink('/tools/', 'Tools')}${navLink('/blog/', 'Blog')}${navLink('/how-to-use.html', 'How to use')}${navLink('/agents/', 'AI agents')}${navLink('/get', 'Download')}</nav>
<button class="themeflip" type="button" data-theme-flip aria-label="Dark theme" aria-pressed="false" title="Light or dark">${THEME}</button></div></header>
<main id="main"><div class="wrap">
${p.body}
</div></main>
<footer class="foot"><div class="wrap"><nav aria-label="More">
<a href="/tools/">All tools</a><a href="/blog/">Blog</a><a href="/how-to-use.html">How to use</a><a href="/workspaces.html">Workspaces</a><a href="/rights.html">PDFBrick Rights</a><a href="/agents/">For AI agents</a><a href="/theory-of-everything.html">Theory of Everything</a><a href="/product-facts.html">Product facts</a><a href="/privacy.html">Privacy</a><a href="/app/">Open PDFBrick Web</a>
</nav><p>${esc(F.slogan)} Free and open source.</p></div></footer>
</body>
</html>
`;
}

const files = new Map<string, string>();
const sitemap: { loc: string; lastmod: string }[] = [];
const add = (p: Page) => {
  const stamp = contentDate(p.path, [p.title, p.description, p.body].join('\n\0\n'), p.lastmod, previousDates, nextDates);
  const dated = { ...p, lastmod: stamp, jsonld: p.jsonld?.map(ld => 'dateModified' in ld ? { ...ld, dateModified: stamp } : ld) };
  files.set('site/' + p.path, page(dated));
  sitemap.push({ loc: SITE + p.path.replace(/index\.html$/, ''), lastmod: stamp });
};
const crumbs = (items: [string, string?][]) => `<p class="crumbs">${items.map(([t, h]) => h ? `<a href="${h}">${esc(t)}</a>` : `<span>${esc(t)}</span>`).join(' / ')}</p>`;
const crumbLd = (items: [string, string][]) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, item], i) => ({ '@type': 'ListItem', position: i + 1, name, item })) });
const faqLd = (qa: [string, string][]) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: qa.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) });
const faqHtml = (qa: [string, string][]) => qa.map(([q, a]) => `<details class="q"><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n');

type Post = { slug: string; title: string; headline: string; description: string; published: string; reviewed: string; /** the release its words were checked against */ version: string; minutes: number; tools: string[]; body: string };
const posts: Post[] = existsSync('content/blog') ? readdirSync('content/blog').filter(f => f.endsWith('.md')).sort().map(f => {
  const text = readText(join('content/blog', f)), m = text.match(/^---json\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`content/blog/${f}: starts with ---json ... ---`);
  if (!/^\d+\.\d+\.\d+$/.test(JSON.parse(m[1]).version ?? '')) throw new Error(`content/blog/${f}: "version" says which release the post was checked against`);
  return { slug: f.replace(/\.md$/, ''), ...JSON.parse(m[1]), body: m[2] };
}) : [];
const lessons = readToolLessons('content/how-it-works', new Set(TOOLS.map(t => t.id)));
const lessonReview = JSON.parse(readText('geo/lesson-review.json'));
if (lessonReview.released_version !== F.released_version) throw new Error('Review tool lessons against the new public release first');
const lessonSource = `https://github.com/adeeb111/PDFBrick/blob/v${F.released_version}/`;
/* needs a server of the person's own, and the app: what the other pages say of accounts and offline is not so here */
const OWN_SERVER = 'protect-people';
function lessonHtml(lesson: ReturnType<typeof readToolLessons> extends Map<string, infer V> ? V : never, desktop: boolean, id = '') {
  // The generated device drawing includes a phone even for Windows-only conversions; the page states the real requirement.
  const body = lesson.body.replace(/<figure class="dev">[\s\S]*?<\/figure>/g, '');
  const parts = body.split(/\n## (While it runs|If it fails|Read more)\n/);
  const lead = markdown(parts[0]).html;
  const folded = [];
  for (let i = 1; i < parts.length; i += 2) folded.push(`<details class="lesson-fold"><summary>${esc(parts[i])}</summary><div>${markdown(parts[i + 1]).html}</div></details>`);
  return `<section class="tool-lesson" id="how" aria-label="How this tool works">${lead}
<p class="lesson-device">${id === OWN_SERVER ? 'Experimental. Needs the PDFBrick app for Windows, or for Linux (beta), and a rights server of your own.' : desktop ? 'Needs the Windows app, with Office or LibreOffice on the PC, or the Linux app (beta), with LibreOffice.' : 'In your browser or the Windows app. Your file stays on your device.'}</p>
${folded.join('\n')}
<p class="sources">Checked against PDFBrick ${esc(F.released_version)}: ${lesson.code.map(c => `<a href="${lessonSource}${c}">${esc(c)}</a>`).join(', ')}.</p></section>`;
}

// ---------------------------------------------------------------- one page per tool
const GENERIC: [string, string, string][] = [
  ['open', 'Open the tool', 'In PDFBrick Web (the browser) or the Windows app.'],
  ['pdf', 'Choose your file', 'It is read on your device. Nothing is uploaded.'],
  ['save', 'Save the result', 'Download it, or keep working on it in PDFBrick.'],
];
/* the website does not speak of other companies' products: what names one stays in the app */
const OTHERS = /\b(Acrobat|Adobe|Microsoft|LibreOffice)\b/;
const toolCard = (t: typeof TOOLS[number]) => `<li><a class="card" href="/tools/${slugOf(t)}.html"><span class="ci">${svg(toolIcons[t.icon] ?? '')}</span><span><b>${esc(t.label)}</b><span>${esc(ABOUT[t.id] ?? '')}</span></span></a></li>`;
for (const t of TOOLS) {
  const about = ABOUT[t.id] ?? '', learn = LEARN[t.id], desktop = DESKTOP_ONLY.has(t.id), slug = slugOf(t), own = t.id === OWN_SERVER;
  const lesson = lessons.get(t.id);
  const guides = posts.filter(p => p.tools.includes(t.id));
  const steps = learn ? learn.steps.map(([ic, short, line]) => [ic, short, line] as [string, string, string]) : GENERIC;
  const qa: [string, string][] = [
    ['Is it free?', `Yes. ${t.label} is part of PDFBrick, which is free and open source (Apache-2.0), with no account, watermark or limit on files.`],
    ['Is my file uploaded?', desktop
      ? 'No. This tool runs in the PDFBrick app on your PC, and the file stays there.'
      : 'No. The file is read and changed on your own device, in your browser or in the Windows app. PDFBrick has no server that receives files.'],
    desktop
      ? ['Can I use it in the browser?', 'Not this one: it turns the file into a PDF with Word or LibreOffice on your PC, so it needs the PDFBrick app for Windows, or for Linux (beta).']
      : ['Does it work offline?', t.id === 'ocr' ? 'The Windows app includes OCR language data. PDFBrick Web needs an initial load and downloads a language the first time you use it, then keeps it for offline use.' : 'Yes. PDFBrick Web works offline after its first visit, and can be saved as an app on a phone, Mac or PC. The Windows app works offline.'],
  ];
  if (own) qa.splice(0, qa.length,
    ['Is it free?', `Yes. ${t.label} is part of PDFBrick, which is free and open source (Apache-2.0). You run the rights server yourself, and each reader has an account on it.`],
    ['Is my file uploaded?', 'No. It is encrypted on your PC. The rights server gets its title, its key and the names of the people.'],
    ['Does it work offline?', 'Protecting a file needs the server. A reader can open it without the server only for the time you allow.'],
    ['Can I rely on it for secrets?', 'Not yet. It is experimental and has not been checked by an outside security reviewer.'],
  );
  if (t.id === 'word-count') qa.push(
    ['Why does my PDF show zero words?', 'Word count reads the PDF text layer. A picture-only scan has no text to count. Use Make searchable (OCR), check the recognized text, then count again. A zero count alone does not prove a page is blank.'],
    ['How is PDF reading time estimated?', 'PDFBrick estimates reading time at 230 words per minute. It is an estimate, not a measurement of your reading speed.'],
  );
  if (t.id === 'remove-duplicates') qa.push(
    ['Does it keep the first copy of a repeated page?', 'Yes. PDFBrick identifies later pages matching an earlier page in text and visual fingerprint. It asks before removing them, and Undo brings them back.'],
    ['Why were two scans of the same page not removed?', 'Separate scans can differ in rotation, cropping, marks or text. Similar content does not guarantee a matching fingerprint. Check the remaining pages yourself before saving.'],
  );
  const related = TOOLS.filter(x => x.group === t.group && x.id !== t.id).slice(0, 6);
  const words = [t.label, ...t.keywords.filter(k => k.toLowerCase() !== t.label.toLowerCase()).slice(0, 4)].join(', ');
  const searchCopy: Record<string, [string, string]> = {
    'word-count': ['PDF Word Counter: Words, Pages and Reading Time | PDFBrick', 'Count words and characters in a PDF, see per-page totals and estimate reading time. Free in your browser; files stay on your device.'],
    'remove-duplicates': ['Remove Duplicate PDF Pages on Your Device | PDFBrick', 'Find repeated PDF pages using text and visual fingerprints. Keep the first copy, confirm removal and undo changes. Free in your browser.'],
  };
  const title = searchCopy[t.id]?.[0] ?? `${t.label}: free, on your own device | PDFBrick`;
  const description = searchCopy[t.id]?.[1] ?? `${about} Free, ${desktop || own ? "in the app" : "in your browser or on Windows"}, and the file never leaves your device.`.replace(/\s+/g, ' ').slice(0, 300);
  /* the app's own article: its drawings, the longer text, what happens while it runs and what to do when it fails */
  const h = HOW[t.id], ours = (p: string[]) => !OTHERS.test(p.join(' '));
  const drawn = h ? `<h2 id="how">${esc(h.q)}</h2>\n${[...h.figs, [h.steps, ''] as [string, string]].filter(ours).map(([pic, cap]) => `<figure class="how">${pic}${cap ? `<figcaption>${esc(cap)}</figcaption>` : ''}</figure>`).join('\n')}\n` : '';
  const list = (title: string, rows: string[][], item: (r: string[]) => string) => { const own = rows.filter(ours); return own.length ? `\n<h3>${title}</h3><ul>${own.map(x => `<li>${item(x)}</li>`).join('')}</ul>` : ''; };
  const more = h ? `${!learn ? (h.more ?? []).filter(ours).map(([a, b]) => `\n<h3>${esc(a)}</h3><p>${esc(b)}</p>`).join('') : ''}${list('While it runs', h.run, x => esc(x[1]))}${list('If it fails', h.fail, x => `<b>${esc(x[0])}</b>: ${esc(x[1])}`)}${!learn && h.code.length ? `\n<h3>Check it yourself</h3><p>The code that does it: ${h.code.map(x => `<a href="${SOURCE}${x}">${esc(x)}</a>`).join(', ')}.</p>` : ''}` : '';
  /* an illustrated lesson (content/how-it-works) is the method where a tool has one; else the app's own article */
  const howTo = lesson ? lessonHtml(lesson, desktop, t.id) : drawn + (learn ? `${h ? '<h3>Step by step</h3>' : '<h2 id="how">How it works</h2>'}
<ol class="steps">${steps.map(([ic, s, line]) => `<li><span class="si">${svg(ROW_ICONS[ic] ?? toolIcons[t.icon] ?? '')}</span><span><b>${esc(s)}</b><span>${esc(line)}</span></span></li>`).join('')}</ol>
<h3>The method</h3>${learn.method.map(m => `<p>${esc(m)}</p>`).join('')}
<div class="note"><p><b>What to expect.</b> ${esc(learn.expect)}</p></div>
<h3>Check it yourself</h3><p>The code that does it: ${learn.code.map(c => `<a href="${SOURCE}${c}">${esc(c)}</a>`).join(', ')}.</p>`
    : `${h ? '<h3>How to use it</h3>' : '<h2 id="how">How to use it</h2>'}
<ol class="steps">${steps.map(([ic, s, line]) => `<li><span class="si">${svg(ROW_ICONS[ic] ?? '')}</span><span><b>${esc(s)}</b><span>${esc(line)}</span></span></li>`).join('')}</ol>`) + more;
  const open = desktop || own
    ? `<a class="btn primary" href="/get">${svg('<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/>')}Get the Windows app</a>`
    : `<a class="btn primary" href="/app/#tool=${t.id}">Open ${esc(t.label)}</a><a class="btn plain" href="/get">Windows app</a>`;
  add({
    path: `tools/${slug}.html`, title, description, nav: '/tools/', lastmod: lesson ? lessonReview.reviewed : F.reviewed,
    jsonld: [crumbLd([['PDFBrick', SITE], ['Tools', SITE + 'tools/'], [t.label, SITE + `tools/${slug}.html`]]), faqLd(qa), ...(lesson ? [{ '@context': 'https://schema.org', '@type': 'TechArticle', headline: lesson.title, description: about, url: SITE + `tools/${slug}.html`, inLanguage: 'en', dateModified: lessonReview.reviewed, about: { '@id': SITE + '#software' }, citation: lesson.code.map(c => lessonSource + c) }] : [])],
    body: `${crumbs([['PDFBrick', '/'], ['Tools', '/tools/'], [t.label]])}
<article>
<h1>${esc(t.label)}</h1>
<p class="dek">${esc(about)}</p>
<p class="safe">${SHIELD}Done on your device. Your file is not uploaded.</p>
<div class="cta">${open}${t.id === 'protect-people' ? '<a class="btn plain" href="/rights.html">Get the rights server</a>' : ''}</div>
${t.pack ? '<p class="note">Part of an optional pack in PDFBrick: turn it on in Settings › Packs.</p>' : ''}
${howTo}
${t.id === "compress" && lesson ? '<p class="sources">Illustration sizes are examples, not measured compression results. Actual savings depend on the file.</p>' : ''}
<h2 id="questions">Questions</h2>
${faqHtml(qa)}
${guides.length ? `<h2>Practical guides</h2><ul class="grid">${guides.map(p => `<li><a class="card post" href="/blog/${p.slug}.html"><span><b>${esc(p.headline)}</b><span>${esc(p.description)}</span></span></a></li>`).join('')}</ul>` : ''}
<p class="sources">Also found by: ${esc(words)}.</p>
</article>
${related.length ? `<h2>More ${esc(GROUP_NAMES[t.group].toLowerCase())} tools</h2><ul class="grid">${related.map(toolCard).join('')}</ul>` : ''}`,
  });
}
add({
  path: 'tools/index.html', title: `All ${TOOLS.length} PDF tools, free and on your device | PDFBrick`, nav: '/tools/', lastmod: F.reviewed,
  description: `Merge, split, compress, convert, sign, fill, redact, OCR and ${TOOLS.length - 8} more PDF tools. Free and open source; files never leave your device.`,
  jsonld: [crumbLd([['PDFBrick', SITE], ['Tools', SITE + 'tools/']]),
    { '@context': 'https://schema.org', '@type': 'ItemList', name: 'PDFBrick tools', numberOfItems: TOOLS.length, itemListElement: TOOLS.map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.label, url: SITE + `tools/${slugOf(t)}.html` })) }],
  body: `${crumbs([['PDFBrick', '/'], ['Tools']])}
<h1>All ${TOOLS.length} tools</h1>
<p class="dek">Each one runs on your own device. Use PDFBrick Web in your browser or the Windows app; turning a web page into a PDF needs the app, on Windows or Linux (beta). Free, no account, nothing uploaded.</p>
${Object.entries(GROUP_NAMES).map(([g, name]) => { const list = TOOLS.filter(t => t.group === g); return list.length ? `<h2 class="group-h" id="${g}">${esc(name)}</h2><ul class="grid">${list.map(toolCard).join('')}</ul>` : ''; }).join('\n')}`,
});

// ---------------------------------------------------------------- the blog
const bySlug = new Map(TOOLS.map(t => [t.id, t]));
for (const p of posts) {
  /* the page draws the headline itself: a "# " title and the "*dek*" line under it come out of the Markdown */
  const dek = p.body.match(/^\*(.+)\*$/m)?.[1] ?? '';
  const { html } = markdown(p.body.replace(/^\s*# .*\n+(\*.+\*\n+)?/, ''));
  const tools = p.tools.map(id => bySlug.get(id)).filter(Boolean) as typeof TOOLS;
  add({
    path: `blog/${p.slug}.html`, title: `${p.title} | PDFBrick`, description: p.description, nav: '/blog/', ogType: 'article', lastmod: p.reviewed,
    jsonld: [crumbLd([['PDFBrick', SITE], ['Blog', SITE + 'blog/'], [p.headline, SITE + `blog/${p.slug}.html`]]),
      { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.headline, description: p.description, url: SITE + `blog/${p.slug}.html`, mainEntityOfPage: SITE + `blog/${p.slug}.html`, datePublished: p.published, dateModified: p.reviewed, inLanguage: 'en', image: SITE + 'assets/og.png', author: { '@type': 'Person', name: 'Adeeb Khan' }, publisher: { '@type': 'Organization', name: 'PDFBrick', url: SITE, logo: SITE + 'assets/icon-512.png' } }],
    body: `${crumbs([['PDFBrick', '/'], ['Blog', '/blog/'], [p.headline]])}
<article>
<h1>${esc(p.headline)}</h1>
${dek ? `<p class="dek">${inline(dek)}</p>\n` : ''}<ul class="meta"><li>${p.minutes} min read</li><li>Reviewed <time datetime="${p.reviewed}">${new Date(p.reviewed + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}</time></li><li>PDFBrick ${esc(p.version)}</li></ul>
${html}
${tools.length ? `<h2>The tools in this guide</h2><ul class="grid">${tools.map(toolCard).join('')}</ul>` : ''}
<section class="end"><h2>Try it on your own file.</h2><p>PDFBrick is free and open source. Your file stays on your device.</p><div class="cta"><a class="btn primary" href="/app/${tools[0] ? `#tool=${tools[0].id}` : ''}">Open PDFBrick Web</a><a class="btn plain" href="/get">Windows app</a></div></section>
</article>`,
  });
}
if (posts.length) add({
  path: 'blog/index.html', title: 'Blog: PDF jobs, done on your own device | PDFBrick', nav: '/blog/', lastmod: posts.map(p => p.reviewed).sort().pop()!,
  description: 'Quick PDF jobs in your browser: merge files, fix page order, turn photos into PDFs, fill forms, sign, compress and keep files private.',
  jsonld: [crumbLd([['PDFBrick', SITE], ['Blog', SITE + 'blog/']]), { '@context': 'https://schema.org', '@type': 'Blog', name: 'PDFBrick Blog', url: SITE + 'blog/', blogPost: posts.map(p => ({ '@type': 'BlogPosting', headline: p.headline, url: SITE + `blog/${p.slug}.html`, datePublished: p.published })) }],
  body: `${crumbs([['PDFBrick', '/'], ['Blog']])}
<h1>Blog</h1>
<p class="dek">Everyday PDF jobs, explained in a few minutes: what happens to your file, and how to do it on your own device.</p>
<ul class="grid">${[...posts].sort((a, b) => b.published.localeCompare(a.published)).map(p => `<li><a class="card post" href="/blog/${p.slug}.html"><span><b>${esc(p.headline)}</b><span>${esc(p.description)}</span></span></a></li>`).join('')}</ul>`,
});

// ---------------------------------------------------------------- How to use and the Theory of Everything
for (const [src, path, nav] of [['HOW-TO-USE.md', 'how-to-use.html', '/how-to-use.html'], ['docs/THEORY-OF-EVERYTHING.md', 'theory-of-everything.html', '']] as const) {
  if (!existsSync(src)) continue;
  const md = readText(src), title = md.match(/^# (.*)$/m)![1], dek = md.match(/^\*(.+)\*$/m)?.[1] ?? '';
  const { html, toc } = markdown(md.replace(/^# .*\n+(\*.+\*\n+)?/, ''));
  const plain = title.replace(/^PDFBrick: /, '');
  add({
    path, title: `${plain} | PDFBrick`, description: dek, nav: nav || undefined, ogType: 'article', lastmod: F.reviewed,
    jsonld: [crumbLd([['PDFBrick', SITE], [plain, SITE + path]]), { '@context': 'https://schema.org', '@type': 'TechArticle', headline: title, description: dek, url: SITE + path, dateModified: F.reviewed, inLanguage: 'en', author: { '@type': 'Person', name: 'Adeeb Khan' }, about: { '@id': SITE + '#software' } }],
    body: `${crumbs([['PDFBrick', '/'], [plain]])}
<div class="doc">
<h1>${esc(title)}</h1>
<p class="dek">${inline(dek)}</p>
<nav aria-label="Contents" class="note"><p><b>Contents</b></p><p>${toc.map(x => `<a href="#${x.id}">${esc(x.text)}</a>`).join(' · ')}</p></nav>
${html}
</div>`,
  });
}

// ---------------------------------------------------------------- the picture guides: PDFBrick Rights, Workspaces
for (const g of GUIDES) add({
  path: g.path, title: g.title, description: g.description, nav: '', lastmod: F.reviewed,
  jsonld: [crumbLd([['PDFBrick', SITE], [g.name, SITE + g.path]]), faqLd(g.qa)],
  body: `${crumbs([['PDFBrick', '/'], [g.name]])}\n<div class="guide">\n${g.body}\n</div>`,
});

// ---------------------------------------------------------------- for AI agents: how to connect, the guide, the tools as data
type AgentTool = { id: string; label: string; scriptable: boolean };
const agentTools = JSON.parse(readText('geo/agent-tools.json')) as AgentTool[];
const canRun = agentTools.filter(t => t.scriptable), forPeople = agentTools.filter(t => !t.scriptable);
const fill = (s: string) => s.replace(/\{\{SCRIPTABLE\}\}/g, String(canRun.length)).replace(/\{\{WINDOWS\}\}/g, String(forPeople.length)).replace(/\{\{INTERACTIVE\}\}/g, forPeople.map(t => t.label).join(', '));
/* the MCP tools as the app itself lists them, so this list cannot fall behind it */
const mcpTools = [...readText('src-tauri/src/mcp.rs').matchAll(/\{ "name": "([a-z_]+)", "title": "[^"]*",\s*\n/g)].map(m => m[1]);
files.set('site/agents/tools.json', `${JSON.stringify({
  name: 'pdfbrick', title: 'PDFBrick', version: F.released_version, about: SITE + 'agents/', guide: SITE + 'agents/guide.md', os: 'Windows 10, Windows 11', price: 'free', license: F.license,
  mcp: { transport: 'stdio', command: '%LOCALAPPDATA%\\PDFBrick\\pdfbrick.exe', args: ['mcp', '--folder', 'FOLDER'], turnOn: 'Ask > Your agent, or Settings > Intelligence > Your agent', tools: mcpTools },
  commandLine: { run: 'pdfbrick.exe run TOOL FILE.pdf [--setting value] [--with FILE] -o OUT --json', check: 'pdfbrick.exe check FILE.pdf [conditions] --json', exitCodes: { 0: 'done', 1: 'a file could not be done, or a check failed', 2: 'the command was wrong', 3: 'stopped by the time limit' } },
  tools: agentTools,
}, null, 1)}\n`);
files.set('site/agents/guide.md', fill(readText('content/agents/guide.md')));
/** The page's parts, by the id of each heading: the text stays in content/agents/page.md, the shape is given here. */
const agentPart = Object.fromEntries(fill(readText('content/agents/page.md')).replace(/\r/g, '').split(/^## /m).slice(1).map(s => {
  const [, title, id] = s.match(/^(.*?)\s+\{#([a-z-]+)\}/)!, [lead, ...subs] = s.slice(s.indexOf('\n') + 1).split(/^### /m);
  return [id, { title, lead, subs: subs.map(x => ({ title: x.slice(0, x.indexOf('\n')).trim(), md: x.slice(x.indexOf('\n') + 1) })) }];
}));
const mdHtml = (md: string) => markdown(md).html;
/* every block of code has a Copy button (site/assets/agents.js shows it: without scripts there is nothing it could do) */
const withCopy = (html: string) => html.replace(/<pre>([\s\S]*?)<\/pre>/g, '<div class="code"><button class="copy" type="button" data-copy hidden>Copy</button><pre tabindex="0">$1</pre></div>');
const agentHead = (id: string) => `<h2 id="${id}">${esc(agentPart[id].title)}</h2>`;
/* one AI app's settings at a time. Radio buttons, so it works with the keyboard and without scripts, and all of it is in the page */
const agentApps = `<fieldset class="apps"><legend>Your AI app</legend>${agentPart.connect.subs.map((a, i) => `<input type="radio" name="app" id="app-${i}"${i ? '' : ' checked'}><label for="app-${i}">${esc(a.title)}</label>`).join('')}${agentPart.connect.subs.map((a, i) => {
  /* (the last one's closing line is for all of them) */
  return `<div class="appset" data-i="${i}">${withCopy(mdHtml(a.md.replace(/\nThis keeps the AI app to[\s\S]*$/, '\n')))}</div>`;
}).join('')}</fieldset>${mdHtml(agentPart.connect.subs.at(-1)!.md.match(/^This keeps the AI app to[\s\S]*$/m)![0])}`;
const agentTable = (md: string) => [...md.matchAll(/^\| (`[a-z_]+`) \| (.*) \|$/gm)].map(m => `<div><dt>${mdHtml(m[1]).replace(/<\/?p>/g, '')}</dt><dd>${mdHtml(m[2]).replace(/<\/?p>/g, '')}</dd></div>`).join('');
const agentCalls = `<div class="calls">${agentPart.tools.subs.map(g => `<section><h3>${esc(g.title)}</h3><dl>${agentTable(g.md)}</dl></section>`).join('')}</div>`;
const agentFold = (id: string) => `<details class="lesson-fold"><summary><h2>${esc(agentPart[id].title)}</h2></summary><div id="${id}">${withCopy(mdHtml(agentPart[id].lead))}</div></details>`;
/* a real job, with the app's own answers (PDFBrick 1.3.0 over MCP, the people and the address made up) */
const RUN = [['read_office', 'agreement.docx', '8 parts read'], ['change_office', '30 days to 60 days', '1 place, as a tracked change'], ['run_tool', 'office-to-pdf', 'A PDF of it'], ['redact', '613-555-0142', 'Removed, new file checked'], ['check_pdf', '1 page, holds “60 days”, no scripts', '3 of 3 pass']] as const;
const TICK = '<svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const agentRun = `<figure class="run"><p class="ask">Make the notice period 60 days, then give me a PDF without the phone number.</p>
<ol>${RUN.map(([t, a, b]) => `<li><span class="ok">${TICK}</span><span><code>${t}</code> <span class="arg">${esc(a)}</span><span class="res">${esc(b)}</span></span></li>`).join('')}</ol>
<figcaption>A new Word file and a new PDF. <b>agreement.docx</b> is as it was.</figcaption></figure>`;
const AGENT_QA: [string, string][] = [
  ['Is it free?', 'Yes. PDFBrick is free and open source (Apache-2.0). There is no account, key or limit on calls.'],
  ['Does PDFBrick send my files to an AI?', 'No. PDFBrick works on your PC and has no server. An AI app you connect sees what it reads through PDFBrick, and may send that to its own service.'],
  ['Can an AI app delete or change my files?', 'Not through PDFBrick. It writes new files only, and only in the folder you allow.'],
  ['Does it work without MCP?', 'Yes. The same tools run from any script with pdfbrick.exe run, and answer in JSON.'],
];
const DOT = [['shield', 'One folder, your choice', 'Files anywhere else are refused.'], ['file', 'New files only', 'Your original is never replaced.'], ['check', 'Words you hide', 'Names and amounts become [hidden 1].']] as const;
const DOT_ICON: Record<string, string> = { shield: '<path d="M12 3 5 6v6c0 4 3 7 7 9 4-2 7-5 7-9V6z"/><path d="m9 12 2 2 4-4"/>', file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 11v6M9 14h6"/>', check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>' };
add({
  path: 'agents/index.html', title: 'PDF and Office tools for AI agents: free MCP server | PDFBrick', nav: '/agents/', lastmod: F.reviewed,
  description: `Give your AI agent ${canRun.length} PDF tools, and Word, Excel and PowerPoint files it can read and change, on your own PC. Free MCP server and command line for Windows.`,
  jsonld: [crumbLd([['PDFBrick', SITE], ['For AI agents', SITE + 'agents/']]), faqLd(AGENT_QA), { '@context': 'https://schema.org', '@type': 'TechArticle', headline: 'PDF and Office tools for AI agents', description: 'How to connect an AI app to PDFBrick over MCP or the command line, what it can call, and what it cannot do.', url: SITE + 'agents/', dateModified: F.reviewed, inLanguage: 'en', author: { '@type': 'Person', name: 'Adeeb Khan' }, about: { '@id': SITE + '#software' } }],
  body: `${crumbs([['PDFBrick', '/'], ['For AI agents']])}
<div class="agents">
<div class="ahero"><div>
<h1>PDF and Office tools for your AI agent</h1>
<p class="dek">It reads, changes and checks your files through PDFBrick, on your PC. Your originals stay as they are.</p>
<div class="cta"><a class="btn primary" href="#connect">Connect it</a><a class="btn plain" href="/get">Get the Windows app</a></div>
<p class="meta-line">Free. No account, no key. MCP and command line.</p>
</div>
${agentRun}</div>
<ul class="steps plainsteps">${DOT.map(([i, a, b]) => `<li><span class="si">${svg(DOT_ICON[i])}</span><span><b>${esc(a)}</b><span>${esc(b)}</span></span></li>`).join('')}</ul>
${agentHead('connect')}
<div class="split"><div>${mdHtml(agentPart.connect.lead)}</div><div>${agentApps}</div></div>
${agentHead('tools')}
${agentCalls}
<p class="after">All of them, with every setting, as data: <a href="/agents/tools.json">tools.json</a>. Each call answers with data too, except <code>read_text</code>.</p>
${agentHead('jobs')}
${mdHtml(agentPart.jobs.lead)}
${agentHead('safe')}
<div class="cannot">${mdHtml(agentPart.safe.lead)}</div>
${agentHead('guide')}
${mdHtml(agentPart.guide.lead)}
<h2 id="more">For more</h2>
${agentFold('cli')}
${agentFold('limits')}
<h2 id="questions">Questions</h2>
${faqHtml(AGENT_QA)}
<p class="sources">Checked against PDFBrick ${esc(F.released_version)}: <a href="${lessonSource}src-tauri/src/mcp.rs">src-tauri/src/mcp.rs</a>, <a href="${lessonSource}src-tauri/src/cli.rs">src-tauri/src/cli.rs</a>.</p>
</div>
<script src="/assets/agents.js"></script>`,
});

// ---------------------------------------------------------------- facts: one record for people, crawlers and AI tools
const download = `https://github.com/adeeb111/PDFBrick/releases/download/v${F.released_version}/PDFBrick-Setup.exe`;
const software = {
  '@context': 'https://schema.org', '@type': 'SoftwareApplication', '@id': SITE + '#software',
  name: F.name, url: SITE, description: F.description, softwareVersion: F.released_version,
  /* (what this version, with this download, runs on: the Linux beta has a version and a download of its own) */
  operatingSystem: F.operating_systems.join(', '), applicationCategory: 'BusinessApplication', applicationSubCategory: 'PDF editor',
  softwareRequirements: F.requirements, downloadUrl: download, installUrl: SITE + 'get', inLanguage: ['en', 'fr', 'es', 'ar', 'bn', 'zh-Hans'],
  license: F.license_url, isAccessibleForFree: true, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
  featureList: F.features.map(x => x.text), releaseNotes: F.release_url, image: SITE + 'assets/icon-512.png',
  author: { '@type': 'Person', name: 'Adeeb Khan' },
};
const factsJson = JSON.stringify(software, null, 2) + '\n';
files.set('site/product-facts.json', factsJson);
add({
  path: 'product-facts.html', title: 'PDFBrick product facts: the Windows app and PDFBrick Web | PDFBrick', lastmod: F.reviewed,
  description: 'Reviewed PDFBrick release facts: what it does, requirements, privacy, limits and sources.',
  jsonld: [software],
  body: `${crumbs([['PDFBrick', '/'], ['Product facts']])}
<div class="doc">
<h1>PDFBrick. The facts.</h1>
<p class="dek">${esc(F.description)}</p>
<ul class="meta"><li>Version ${esc(F.released_version)} (${esc(F.release_status)})</li><li>Facts reviewed <time datetime="${F.reviewed}">${F.reviewed}</time></li><li>Licence ${esc(F.license)}</li></ul>
<div class="cta"><a class="btn primary" href="/app/">Open PDFBrick Web</a><a class="btn plain" href="/get">Windows app</a></div>
<h2>What it does</h2><ul>${F.features.map(x => `<li>${esc(x.text)} <a href="${esc(x.url)}">${esc(x.link ?? 'More')}</a></li>`).join('')}</ul>
<h2>Requirements</h2><p>${esc(F.requirements)}</p><p>Languages: ${esc(F.languages.join(', '))}.</p>
<h2>Know the limits</h2><ul>${F.limitations.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
<h2>Privacy</h2><ul>${F.privacy.split(/(?<=\.) /).map(x => `<li>${esc(x)}</li>`).join('')}</ul><p><a href="/privacy.html">The privacy policy</a>.</p>
<h2>Sources</h2><p><a href="${esc(F.release_url)}">Release notes for ${esc(F.released_version)}</a> · <a href="/product-facts.json">Machine-readable facts</a></p><ul class="sources">${F.sources.map(s => `<li><a href="${esc(s)}">${esc(s)}</a></li>`).join('')}</ul>
<p class="sources">These are facts from the publisher, not an independent review or an endorsement by a search engine or AI service.</p>
</div>`,
});
files.set('site/llms.txt', `# PDFBrick

> ${F.description}

Publisher-provided reference links. Version: ${F.released_version} (${F.release_status}). Reviewed: ${F.reviewed}.

- [Linux and Raspberry Pi beta downloads](${SITE}get#linux) — Use the ARM64 .deb on 64-bit Raspberry Pi OS with a desktop. For headless automation, use the English PDFBrick kit with Node 22.
- [Product facts](${SITE}product-facts.html)
- [All tools](${SITE}tools/)
- [How to use](${SITE}how-to-use.html)
- [Workspaces: every version of a document, and copies joined](${SITE}workspaces.html)
- [PDFBrick Rights: choose who can open a PDF; download, set up, use](${SITE}rights.html)
- [Theory of Everything: how every part works](${SITE}theory-of-everything.html)
- [Blog](${SITE}blog/)
- [Privacy](${SITE}privacy.html)
- [PDFBrick Web, in the browser](${SITE}app/)
- [Download: Windows app, Linux app (beta)](${SITE}get)
- [Release notes and source](${F.release_url})

## For AI agents

The Windows app is a local MCP server (stdio) and a command line with ${canRun.length} tools: OCR, tables to Excel, compress, convert, merge, split, clean and check PDFs. Over MCP it also reads a PDF page by page, finds words in a folder of files, fills in a form, redacts words for good, and runs a saved workflow once the person says yes in PDFBrick's own window. Answers come as text and as data. No key or account. The person turns it on in Settings > Intelligence.

- [How to connect, what it can do, its limits](${SITE}agents/)
- [Short guide for an agent (Markdown)](${SITE}agents/guide.md)
- [Every tool and setting (JSON)](${SITE}agents/tools.json)

## Good to know

PDFBrick Web and the Windows app open and change files on the user's own device. A few tools need the Windows app; see the fact sheet's limits.
`);

// ---------------------------------------------------------------- the home page's structured data (between markers)
const homeQa: [string, string][] = [];
const home = readText('site/index.html');
// the questions the home page shows, word for word, so the FAQ data says only what a visitor can read
const faqBlock = home.match(/<h2>Questions<\/h2>([\s\S]*?)<\/section>/)?.[1] ?? '';
for (const m of faqBlock.matchAll(/<details>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g)) {
  const q = m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(), a = m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  if (q && a) homeQa.push([q, a]);
}
const website = { '@context': 'https://schema.org', '@type': 'WebSite', '@id': SITE + '#website', name: 'PDFBrick', url: SITE, description: F.description, inLanguage: 'en', publisher: { '@type': 'Person', name: 'Adeeb Khan' } };
const homeLd = `<!-- seo:jsonld:start (made by npm run seo from geo/products/pdfbrick.json; do not edit by hand) -->
<script type="application/ld+json">${JSON.stringify(website)}</script>
<script type="application/ld+json">${JSON.stringify(software)}</script>
${homeQa.length ? `<script type="application/ld+json">${JSON.stringify(faqLd(homeQa)).replace(/</g, '\\u003c')}</script>\n` : ''}<!-- seo:jsonld:end -->`;
const homeNew = /<!-- seo:jsonld:start[\s\S]*?seo:jsonld:end -->/.test(home)
  ? home.replace(/<!-- seo:jsonld:start[\s\S]*?seo:jsonld:end -->/, homeLd)
  : home.replace('</head>', `${homeLd}\n</head>`);
/* Download goes to the released version also before the publish fills in the newest one */
files.set('site/index.html', homeNew.replace(/(releases\/(?:download|tag)\/v)\d[^/"]*/g, `$1${F.released_version}`).replace(/(data-ver>)\d[^<]*/g, `$1${F.released_version}`));

// ---------------------------------------------------------------- the sitemap: the hand-made pages, then the made ones
const fixed = [['', F.reviewed], ['app/', F.reviewed], ['get', F.reviewed], ['demo.html', F.reviewed], ['privacy.html', F.reviewed]] as const;
const all = [...fixed.map(([p, d]) => {
  const path = p === '' ? 'site/index.html' : p === 'get' ? 'site/get.html' : 'site/' + p;
  // The browser app is generated in CI; its released functionality is reviewed in the fact sheet.
  const { reviewed: _reviewed, ...appFacts } = F;
  const content = p === 'app/' ? JSON.stringify(appFacts) : readText(path).match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? readText(path);
  return { loc: SITE + p, lastmod: contentDate(p || 'index.html', content, d, previousDates, nextDates) };
}), ...sitemap];
files.set(DATE_PATH, JSON.stringify(nextDates, null, 2) + '\n');
files.set('site/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${all.map(u => `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod></url>`).join('\n')}
</urlset>
`);

// ---------------------------------------------------------------- write, or check
const problems: string[] = [];
/* the tools as data must be the app's tools (npm run agent-tools asks the app again) */
{ const [a, b] = [agentTools.map(t => `${t.id}|${t.label}`), TOOLS.map(t => `${t.id}|${t.label}`)]; if (a.join() !== b.join()) problems.push('geo/agent-tools.json is not the app\'s tools: run npm run agent-tools'); }
if (!homeQa.length) problems.push('site/index.html: its questions were not found (the "Questions" heading), so search engines get none');
/* how many tools there are, wherever it is written by hand */
for (const p of countedFiles(existsSync('content/blog') ? readdirSync('content/blog') : [])) if (existsSync(p)) problems.push(...countProblems(p, readText(p), TOOLS.length));
const toolIds = new Set(TOOLS.map(t => t.id)), opens = new Set([...readText('src/app/deeplink.ts').match(/OPENS = new Set\(\[([^\]]*)\]/)![1].matchAll(/'([^']+)'/g)].map(m => m[1]));
const locs = all.map(u => u.loc);
const linkTarget = (target: string) => files.has(target) || existsSync(target);
/** Pages in site/ written by hand, not made here, whose links are checked all the same. */
const HAND_MADE = ['site/get.html', 'site/privacy.html'];
if (new Set(locs).size !== locs.length) problems.push('the sitemap lists a page twice (two tools with the same address?)');
for (const [path, text] of files) {
  if (path.endsWith('.html')) {
    for (const m of text.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) { try { JSON.parse(m[1]); } catch { problems.push(`${path}: structured data is not valid JSON`); } }
    if (!/<link rel="canonical" href="https:\/\/pdfbrick\.com\//.test(text)) problems.push(`${path}: no canonical address`);
    if (/noindex/i.test(text)) problems.push(`${path}: says noindex`);
    // every link inside the site goes to a page or file that exists (made now, or already in site/)
    problems.push(...linkProblems(path, text, linkTarget, toolIds, opens, SITE));
  }
}
/* the hand-made pages are published too, so their links are checked the same way */
for (const path of HAND_MADE) problems.push(...linkProblems(path, readText(path), linkTarget, toolIds, opens, SITE));
if (!existsSync('site/robots.txt')) problems.push('site/robots.txt is missing');
else if (!/User-agent:\s*\*\s+Allow:\s*\//i.test(readText('site/robots.txt'))) problems.push('robots.txt no longer lets every crawler in: the owner decides that');
// a page the generator used to make but no longer does (a renamed tool) is removed, so no stale page stays findable
const made = new Set([...files.keys()]);
const stale = ['site/tools', 'site/blog', 'site/agents'].flatMap(d => existsSync(d) ? readdirSync(d).map(f => `${d}/${f}`) : []).filter(f => !made.has(f));

if (CHECK) {
  for (const [path, text] of files) if (!existsSync(path) || readText(path) !== text) problems.push(`${path} is out of date: run npm run seo`);
  for (const f of stale) problems.push(`${f} is no longer made: run npm run seo`);
} else {
  for (const f of stale) rmSync(f);
  for (const [path, text] of files) { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); }
}
for (const p of problems) console.error('seo:', p);
console.log(`seo: ${TOOLS.length} tool pages, ${posts.length} posts, ${all.length} sitemap addresses${CHECK ? ' checked' : ' written'}; ${problems.length} problems`);
process.exit(problems.length ? 1 : 0);
