// Mermaid text shown as a picture where it is typed, picked or read (the Mermaid window and Doc to Diagram in Draw, the
// preview in Files): drawn by the kit, off the window's thread, in the app's theme and language.
import { kit } from '../core/kit';
import { esc } from '../core/esc';
import { isDark } from '../ui/settings';
import { t, wordsOf } from '../i18n/i18n';
import { LEFT_SAYS } from './left';

/** What the app's own Mermaid reader can say, in the app's language for the kit's worker (the kit's other notes stay in English). */
export const SAYS = ['This is a Mermaid "{kind}" diagram. PDFBrick turns flowcharts (graph TD or flowchart LR) and sequence diagrams into drawings.', 'Start with "graph TD" or "flowchart LR".', 'This line could not be read: {line}', 'A link has nothing at its end: {line}', 'The & signs in this flowchart make more than {n} links: too many to draw.', 'The flowchart has no boxes.',
  'This is not a Mermaid sequence diagram.', 'Not understood: {line}', 'This sequence diagram has nobody in it.', 'Diagram', ...LEFT_SAYS] as const;

/** The picture, or the reason there is none; nothing for no text, or when it was stopped for a newer one. */
export async function mermaidPicture(text: string, signal?: AbortSignal): Promise<string> {
  if (!text.trim()) return '';
  const r = await kit.draw(text, { theme: isDark() ? 'dark' : 'light', words: wordsOf(SAYS), timeoutMs: 8000, signal });
  if (!r.ok) return r.error.code === 'cancelled' ? '' : `<p class="hint dgwhy" dir="auto">${esc(r.error.message)}</p>`;
  /* (as an <img> it is only a picture: nothing in it can run or reach out) */
  return `<img class="dgpic" src="data:image/svg+xml,${encodeURIComponent(r.svg)}" width="${r.width}" height="${r.height}" alt="${esc(t('Diagram'))}">${r.notes.map(n => `<p class="hint" dir="auto">${esc(n)}</p>`).join('')}`;
}

/** The Mermaid blocks of a Markdown text (the first 20): each picture by the number of the line that ends its block. */
export async function mermaidBlocks(lines: string[]): Promise<Map<number, string>> {
  const out = new Map<number, string>(), found: [number, string][] = [];
  for (let i = 0; i < lines.length && found.length < 20; i++) {
    const open = /^\s{0,3}(`{3,}|~{3,})\s*(\S*)/.exec(lines[i]); if (!open) continue;
    let end = i + 1; while (end < lines.length && !(lines[end].trim().startsWith(open[1]) && !lines[end].trim().replace(/^[`~]+/, ''))) end++;
    if (/^mermaid$/i.test(open[2]) && end < lines.length) found.push([end, lines.slice(i + 1, end).join('\n')]);
    i = end;
  }
  await Promise.all(found.map(async ([end, src]) => { out.set(end, await mermaidPicture(src)); }));
  return out;
}
