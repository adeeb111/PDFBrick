// Writes what is made from src/formats/registry.ts and must not drift from it: the desktop app's list of files it
// opens (src-tauri/src/files.rs) and the website's table of formats (site/index.html, between the formats markers).
// npm run formats   (node strips the types; the registry has no imports)
import { readFileSync, writeFileSync } from 'node:fs';
import { FORMATS, ALL_EXTS, BY_CONTENT } from '../src/formats/registry.ts';

export function rustList(): string {
  return `pub const OPENS: &[&str] = &[${ALL_EXTS.map(e => `"${e}"`).join(', ')}];\n/// Opened only when the contents say what they are (never in Explorer's menu).\npub const BY_CONTENT: &[&str] = &[${BY_CONTENT.map(e => `"${e}"`).join(', ')}];`;
}

const PACK: Record<string, string> = { packNetwork: 'Network', packDev: 'Developer', packOffice: 'Office', packFinance: 'Finance', packMaps: 'Maps', packResearch: 'Research', packMedia: 'Media' };
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
export function siteTable(): string {
  const rows = FORMATS.map(f => `<tr><td>${esc(f.name)}</td><td>${f.exts.map(e => `.${e}`).join(' ')}</td><td data-l="Opens in">${f.into}</td><td data-l="Pack">${f.pack ? PACK[f.pack] : 'Core'}</td><td>${esc(f.what)}</td></tr>`).join('\n        ');
  return `<!-- formats:start (made by npm run formats from src/formats/registry.ts; do not edit by hand) -->
      <div class="fmtwrap"><table class="fmt"><thead><tr><th>Files</th><th>Extensions</th><th>Opens in</th><th>Pack</th><th>What you get</th></tr></thead><tbody>
        ${rows}
      </tbody></table></div>
      <!-- formats:end -->`;
}

if (process.argv[1]?.endsWith('formats.ts')) {
  const rs = 'src-tauri/src/files.rs', site = 'site/index.html';
  writeFileSync(rs, readFileSync(rs, 'utf8').replace(/pub const OPENS: &\[&str\] = &\[[^\]]*\];(\n\/\/\/ Opened only[^\n]*\npub const BY_CONTENT: &\[&str\] = &\[[^\]]*\];)?/, rustList()));
  const html = readFileSync(site, 'utf8');
  if (!/<!-- formats:start[\s\S]*?<!-- formats:end -->/.test(html)) throw new Error('site/index.html has no formats markers');
  writeFileSync(site, html.replace(/<!-- formats:start[\s\S]*?<!-- formats:end -->/, siteTable()));
  console.log(`${FORMATS.length} formats, ${ALL_EXTS.length} extensions written`);
}
