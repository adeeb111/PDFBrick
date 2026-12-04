// Add the owner's approved website beacon to the publish artifact, never the editor or desktop bundle.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

export const SCRIPT_ORIGIN = 'https://static.cloudflareinsights.com';
export const REPORT_ORIGIN = 'https://cloudflareinsights.com';
const MARKER = '<!-- pdfbrick:web-analytics -->';

export function instrumentPage(html, config) {
  if (!config.enabled || config.scope !== 'public-website-only' || config.hostname !== 'pdfbrick.com' || !/^[a-f0-9]{32}$/.test(config.token)) throw new Error('Invalid approved website analytics configuration');
  // Ownership-verification files are not documents, and must keep their exact contents.
  if (!/<\/body>/i.test(html)) return html;
  const snippet = `${MARKER}<script type="module" src="${SCRIPT_ORIGIN}/beacon.min.js" data-cf-beacon='${JSON.stringify({ token: config.token })}'></script><!-- /pdfbrick:web-analytics -->`;
  let out = html.replace(/<meta\b[^>]*http-equiv="Content-Security-Policy"[^>]*>/i, meta => {
    return meta.replace(/content="([^"]+)"/, (_, policy) => {
      for (const [directive, origin] of [['script-src', SCRIPT_ORIGIN], ['connect-src', REPORT_ORIGIN]]) {
        const pattern = new RegExp(`(^|;\\s*)(${directive}\\s+)([^;]+)`);
        if (!pattern.test(policy)) throw new Error(`Missing ${directive} in website CSP`);
        policy = policy.replace(pattern, (all, lead, name, values) => `${lead}${name}${values.split(/\s+/).includes(origin) ? values : values.trimEnd() + ' ' + origin}`);
      }
      return `content="${policy}"`;
    });
  });
  if (!out.includes(SCRIPT_ORIGIN) || !out.includes(REPORT_ORIGIN)) throw new Error('Website document has no compatible CSP');
  const existing = out.match(/<!-- pdfbrick:web-analytics -->[\s\S]*?<!-- \/pdfbrick:web-analytics -->/g) ?? [];
  if (existing.length > 1) throw new Error('Duplicate website analytics block');
  out = existing.length ? out.replace(existing[0], snippet) : out.replace(/<\/body>/i, `${snippet}\n</body>`);
  if ((out.match(/beacon\.min\.js/g) ?? []).length !== 1) throw new Error('Unexpected duplicate or foreign analytics snippet');
  return out;
}

export function instrumentWebsite(root, config, check = false) {
  const base = resolve(root); let pages = 0;
  if (!existsSync(join(base, 'CNAME')) || readFileSync(join(base, 'CNAME'), 'utf8').trim() !== config.hostname) throw new Error('Expected the public website artifact, not application source');
  const editor = join(base, 'app', 'index.html');
  if (existsSync(editor) && /cloudflareinsights|data-cf-beacon/i.test(readFileSync(editor, 'utf8'))) throw new Error('Unexpected analytics in document editor');
  const visit = dir => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) { if (!['app', '.git'].includes(entry.name)) visit(path); continue; }
      if (!entry.isFile() || !entry.name.endsWith('.html')) continue;
      const source = readFileSync(path, 'utf8');
      const out = instrumentPage(source, config);
      if (out === source && !source.includes(MARKER)) continue;
      if (check && source !== out) throw new Error(`Website analytics missing/stale: ${relative(base, path)}`);
      if (!check && source !== out) writeFileSync(path, out);
      pages++;
    }
  };
  visit(base);
  if (!pages) throw new Error('No website documents instrumented');
  return pages;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const flag = process.argv.indexOf('--dir');
  const directory = flag >= 0 ? process.argv[flag + 1] : null;
  if (!directory) throw new Error('Use --dir <publish artifact>, never the app source');
  const config = JSON.parse(readFileSync('geo/web-analytics.json', 'utf8'));
  console.log(`website analytics: ${instrumentWebsite(directory, config, process.argv.includes('--check'))} public pages ${process.argv.includes('--check') ? 'checked' : 'connected'}; editor excluded`);
}
