// Writes what is made from src/formats/registry.ts and must not drift from it: the desktop app's list of files it
// opens (src-tauri/src/files.rs) and the website's table of formats (site/index.html, between the formats markers).
// npm run formats   (node strips the types; the registry has no imports)
import { readFileSync, writeFileSync } from 'node:fs';
import { FORMATS, ALL_EXTS, MENU_EXTS, BY_CONTENT } from '../src/formats/registry.ts';
import { ABOUT } from '../src/tools/about.ts';
import { toolIcons } from '../src/ui/tool-icons.ts';
import { CARD } from './site-cards.ts';
import { slugOf } from './site-slugs.ts';

export function rustList(): string {
  return `pub const OPENS: &[&str] = &[${MENU_EXTS.map(e => `"${e}"`).join(', ')}];\n/// Opened only when the contents say what they are (never in Explorer's menu).\npub const BY_CONTENT: &[&str] = &[${BY_CONTENT.map(e => `"${e}"`).join(', ')}];`;
}

const PACK: Record<string, string> = { packNetwork: 'Network', packDev: 'Developer', packOffice: 'Office', packFinance: 'Finance', packMaps: 'Maps', packResearch: 'Research', packMedia: 'Media' };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
export function siteTable(): string {
  const odd = FORMATS.find(f => f.pack && !PACK[f.pack]);
  if (odd) throw new Error(`${odd.name}: its pack (${odd.pack}) has no name in PACK`);
  const rows = FORMATS.map(f => `<tr><td>${esc(f.name)}</td><td>${f.exts.map(e => `.${e}`).join(' ')}</td><td data-l="Opens in">${f.into}</td><td data-l="Pack">${f.pack ? PACK[f.pack] : 'Core'}</td><td>${esc(f.what)}</td></tr>`).join('\n        ');
  return `<!-- formats:start (made by npm run formats from src/formats/registry.ts; do not edit by hand) -->
      <div class="fmtwrap"><table class="fmt"><thead><tr><th>Files</th><th>Extensions</th><th>Opens in</th><th>Pack</th><th>What you get</th></tr></thead><tbody>
        ${rows}
      </tbody></table></div>
      <!-- formats:end -->`;
}

/** The website's tool wall, from the tool registry (read as text: it imports app state), with each tool's icon and
 *  its one-line description for the ?. */
export function siteTools(): string {
  const src = readFileSync('src/tools/registry.ts', 'utf8');
  // the search words too (the app's search finds tools by them, so the website's search should as well)
  const tools = [...src.matchAll(/t\(\{ id: '([^']+)', label: '([^']+)', group: '([^']+)', icon: '([^']+)'([^\n]*)/g)].map(m => ({ id: m[1], label: m[2], group: m[3], icon: m[4], words: [.../keywords: \[([^\]]*)\]/.exec(m[5])?.[1].matchAll(/'([^']*)'/g) ?? []].map(k => k[1]).join(' ') }));
  if (tools.length !== (src.match(/\bt\(\{/g) ?? []).length) throw new Error('src/tools/registry.ts: each tool is one line, t({ id, label, group, icon … }); one is written another way, and would be missing from the website');
  const attr = (x: string) => esc(x).replace(/"/g, '&quot;');
  const li = tools.map(t => `<li class="brick" data-id="${t.id}" data-g="${t.group}" data-d="${attr(ABOUT[t.id] ?? '')}"${CARD[t.id] ? ` data-s="${attr(CARD[t.id])}"` : ''} data-k="${attr(t.words)}"><a class="go" href="app/#tool=${t.id}"><svg viewBox="0 0 24 24" aria-hidden="true">${toolIcons[t.icon] ?? ''}</svg><span>${esc(t.label)}</span></a><a class="about" href="tools/${slugOf(t)}.html" aria-label="How ${attr(t.label)} works">?</a></li>`);
  return `<!-- tools:start (made by npm run formats from src/tools; do not edit by hand) -->
      <ul class="plain">
        ${li.join('\n        ')}
      </ul>
      <!-- tools:end -->`;
}

if (process.argv[1]?.endsWith('formats.ts')) {
  // the files may have Windows line endings: the BY_CONTENT line is matched either way, so it is not written twice
  const rs = 'src-tauri/src/files.rs', site = 'site/index.html';
  const LIST = /pub const OPENS: &\[&str\] = &\[[^\]]*\];(\r?\n\/\/\/ Opened only[^\r\n]*\r?\npub const BY_CONTENT: &\[&str\] = &\[[^\]]*\];)?/, rust = readFileSync(rs, 'utf8');
  if (!LIST.test(rust)) throw new Error(`${rs} has no OPENS list`);
  writeFileSync(rs, rust.replace(LIST, rustList()));
  const html = readFileSync(site, 'utf8');
  if (!/<!-- formats:start[\s\S]*?<!-- formats:end -->/.test(html)) throw new Error('site/index.html has no formats markers');
  if (!/<!-- tools:start[\s\S]*?<!-- tools:end -->/.test(html)) throw new Error('site/index.html has no tools markers');
  writeFileSync(site, html.replace(/<!-- formats:start[\s\S]*?<!-- formats:end -->/, siteTable()).replace(/<!-- tools:start[\s\S]*?<!-- tools:end -->/, siteTools())
    // the tool count in the heading and the page description follows the list
    .replace(/Search \d+ tools/, `Search ${(siteTools().match(/<li /g) ?? []).length} tools`)
    .replace(/\d+ tools, laid brick by brick/, `${(siteTools().match(/<li /g) ?? []).length} tools, laid brick by brick`)
    .replace(/\d+ PDF tools plus/, `${(siteTools().match(/<li /g) ?? []).length} PDF tools plus`));
  console.log(`${FORMATS.length} formats, ${ALL_EXTS.length} extensions written`);
}
