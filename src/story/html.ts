// The scrolling story: one web page file with every picture inside it. It opens in any
// browser, offline, and has no scripts.
import type { Story } from './model';
import { COLORS } from './render';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
// a blank line starts a paragraph; a single line break stays a line break, as in the video and the photo book.
// Every block of words takes its direction from its own first letters (dir="auto"), so an Arabic or Hebrew story reads
// right to left while an English one beside it stays left to right.
const paras = (s: string) => s.trim().split(/\n{2,}/).filter(Boolean).map(p => `<p dir="auto">${p.split('\n').map(esc).join('<br>')}</p>`).join('');

export function storyHtml(story: Story): string {
  const c = COLORS[story.theme];
  const body = story.scenes.map((s, i) => {
    if (s.kind === 'text') return i === 0 ? `<header><h1 dir="auto">${esc(s.caption)}</h1>${paras(s.text)}</header>` : `<section class="t"><h2 dir="auto">${esc(s.caption)}</h2>${paras(s.text)}</section>`;
    return `<figure><img src="${esc(s.src)}" alt="${esc(s.caption || 'Picture')}" loading="lazy">${s.caption.trim() ? `<figcaption dir="auto">${esc(s.caption)}</figcaption>` : ''}</figure>`;
  }).join('\n');
  const hasHeader = story.scenes[0]?.kind === 'text';
  return `<!doctype html>
<html lang="${esc(navigator.language || 'en')}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="PDFBrick">
<title dir="auto">${esc(story.title)}</title>
<style>
:root { color-scheme: ${story.theme}; }
* { box-sizing: border-box; }
body { margin: 0; background: ${c.bg}; color: ${c.fg}; font: 18px/1.65 "Segoe UI", system-ui, -apple-system, "Noto Sans", sans-serif; }
main { width: min(880px, 100% - 40px); margin: 0 auto; padding: 72px 0 96px; }
header { margin-bottom: 64px; }
h1 { font-size: clamp(2.2rem, 5vw, 3.6rem); line-height: 1.08; letter-spacing: -0.02em; margin: 0 0 18px; text-wrap: balance; }
h2 { font-size: clamp(1.5rem, 3vw, 2.1rem); line-height: 1.15; margin: 0 0 12px; text-wrap: balance; }
p { margin: 0 0 12px; max-width: 64ch; color: ${c.muted}; }
section.t { margin: 80px 0 56px; }
figure { margin: 0 0 56px; }
figure img { display: block; width: 100%; height: auto; border-radius: 10px; }
figcaption { margin-top: 12px; color: ${c.muted}; font-size: 16px; }
footer { color: ${c.muted}; font-size: 14px; margin-top: 64px; }
</style></head>
<body><main>
${hasHeader ? '' : `<header><h1 dir="auto">${esc(story.title)}</h1></header>`}
${body}
<footer>Made with PDFBrick</footer>
</main></body></html>
`;
}
