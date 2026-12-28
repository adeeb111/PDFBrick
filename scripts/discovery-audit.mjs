// Read-only publisher-fact checks. Optional network checks report their actual coverage.
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const read = path => readFileSync(path, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
export function releaseProblems(facts, release) {
  const errors = [];
  if (release.tag_name !== `v${facts.released_version}`) errors.push('public release tag differs from reviewed facts');
  if (release.draft || !release.published_at) errors.push('reviewed release is not publicly published');
  if ((facts.release_status === 'stable release') !== !release.prerelease) errors.push('stable/tester status differs from public release');
  const installer = release.assets?.find(asset => asset.name === 'PDFBrick-Setup.exe');
  if (!installer || installer.state !== 'uploaded') errors.push('reviewed release has no uploaded public Windows installer');
  if (installer && installer.browser_download_url !== `https://github.com/adeeb111/PDFBrick/releases/download/v${facts.released_version}/PDFBrick-Setup.exe`) errors.push('installer URL differs from expected reviewed release');
  /* get.html and index.html link the installer's checksum, so it must be there too */
  const sum = release.assets?.find(asset => asset.name === 'PDFBrick-Setup.exe.sha256');
  if (!sum || sum.state !== 'uploaded') errors.push('reviewed release has no uploaded PDFBrick-Setup.exe.sha256');
  return errors;
}

export function parseCsv(text) {
  const rows = []; let row = [], field = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') { if (quoted && text[i + 1] === '"') { field += '"'; i++; } else quoted = !quoted; }
    else if (c === ',' && !quoted) { row.push(field); field = ''; }
    else if ((c === '\n' || c === '\r') && !quoted) { if (c === '\r' && text[i + 1] === '\n') i++; row.push(field); if (row.some(Boolean)) rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (quoted) throw new Error('Unclosed CSV quote');
  if (field || row.length) { row.push(field); rows.push(row); }
  const headers = rows.shift() ?? [];
  return rows.map(values => {
    if (values.length !== headers.length) throw new Error('CSV column count mismatch');
    return Object.fromEntries(headers.map((key, i) => [key, values[i]]));
  });
}

export async function audit(args = process.argv.slice(2)) {
  const problems = [], warnings = [], live = [];
  const f = JSON.parse(read('geo/products/pdfbrick.json'));
  const pkg = JSON.parse(read('package.json'));
  const schema = JSON.parse(read('site/product-facts.json'));
  const require = (ok, message) => { if (!ok) problems.push(message); };
  require(/^\d+\.\d+\.\d+$/.test(f.released_version), 'invalid reviewed version');
  /* (during a beta, 1.4.0-beta.1, the public facts stay with the finished version people are offered) */
  require(/-beta\.\d+$/.test(pkg.version) ? !f.released_version.includes('-') && f.released_version !== pkg.version.replace(/-.*/, '') : f.released_version === pkg.version, 'package version and reviewed facts differ; review before publishing');
  require(f.license === pkg.license, 'package and fact-sheet licences differ');
  require(f.release_url === `https://github.com/adeeb111/PDFBrick/releases/tag/v${f.released_version}`, 'reviewed release URL differs');
  require(schema.name === 'PDFBrick' && schema.softwareVersion === f.released_version, 'public schema name/version differs');
  require(schema.downloadUrl === `https://github.com/adeeb111/PDFBrick/releases/download/v${f.released_version}/PDFBrick-Setup.exe`, 'public schema download differs');
  require(schema.offers?.price === '0' && !schema.aggregateRating && !schema.review, 'review free pricing and unsupported ratings');
  const registry = read('src/tools/registry.ts');
  const toolCount = [...registry.matchAll(/t\(\{ id: '/g)].length;
  require(f.description.includes(`${toolCount} PDF tools`), 'tool count differs from reviewed public description');
  const questions = parseCsv(read('geo/discovery-questions.csv'));
  require(questions.length >= 30 && questions.length <= 50, 'need 30–50 discovery questions');
  require(new Set(questions.map(q => q.id)).size === questions.length, 'duplicate discovery question IDs');
  require(questions.every(q => !/pdfbrick/i.test(q.question)), 'branded discovery question');
  const observations = parseCsv(read('geo/observations.csv'));
  for (const o of observations) {
    require(questions.some(q => q.id === o.question_id), 'unknown observation question');
    const evidence = o.evidence_path ?? '';
    require(/^geo\/evidence\/[A-Za-z0-9_./-]+$/.test(evidence) && !evidence.split('/').includes('..') && existsSync(evidence), 'missing/invalid observation evidence');
  }
  // Public source pages stay free of direct pixels; deployment adds only the approved Cloudflare beacon.
  // Editor source must remain analytics-free. This is a bounded check, not a privacy/security audit.
  for (const path of ['site/index.html', 'site/privacy.html', 'index.html']) {
    require(!/(?:static\.cloudflareinsights\.com|googletagmanager\.com|google-analytics\.com|connect\.facebook\.net)/i.test(read(path)), `${path}: unexpected analytics/pixel provider`);
  }
  if (args.includes('--release-json')) {
    const path = args[args.indexOf('--release-json') + 1];
    if (!path) throw new Error('--release-json requires a local public release metadata file');
    problems.push(...releaseProblems(f, JSON.parse(read(path))));
  }
  if (args.includes('--live')) {
    const urls = ['https://pdfbrick.com/', 'https://pdfbrick.com/robots.txt', 'https://pdfbrick.com/sitemap.xml', 'https://pdfbrick.com/product-facts.html', 'https://pdfbrick.com/app/'];
    for (const url of urls) {
      try {
        const get = () => fetch(url, { signal: AbortSignal.timeout(12000), headers: { 'User-Agent': 'PDFBrickDiscoveryAudit/1.0' } });
        const wait = () => new Promise(done => setTimeout(done, 15000));
        /* a hiccup gets a second try; a site that is still down after it is a problem, not a warning */
        let response = await get().catch(() => null);
        if (!response || response.status >= 500) { await wait(); response = await get(); }
        require(response.status < 500, `live ${response.status}: ${url}`);
        const type = response.headers.get('content-type') ?? '';
        live.push({ url, status: response.status, final_url: response.url, type, robots: response.headers.get('x-robots-tag') });
        require(![404, 410].includes(response.status), `confirmed missing live URL: ${url}`);
        if (!response.ok) warnings.push(`live ${response.status} requires investigation: ${url}`);
        if (response.url !== url) warnings.push(`review live redirect: ${url} -> ${response.url}`);
        require(!/noindex/i.test(response.headers.get('x-robots-tag') ?? ''), `live noindex: ${url}`);
        const text = await response.text();
        if (response.ok && url.endsWith('/robots.txt')) require(/User-agent:\s*\*\s+Allow:\s*\//i.test(text) && text.includes('https://pdfbrick.com/sitemap.xml'), 'live robots policy/sitemap mismatch');
        if (response.ok && url.endsWith('/sitemap.xml')) require(/<urlset\b/.test(text) && type.includes('xml'), 'live sitemap is not XML');
        if (response.ok && url.endsWith('/product-facts.html')) require(text.includes(`Version ${f.released_version}`), 'live fact sheet version differs');
      } catch (error) { problems.push(`no answer from ${url} (${error.name}), tried twice`); }
    }
  }
  const report = { checked_at_utc: new Date().toISOString(), reviewed_version: f.released_version, tool_count: toolCount, discovery_questions: questions.length, recorded_observations: observations.length, problems, warnings, live, note: 'Source/HTTP consistency only. No AI tests, keyword rankings, security certification or visitor growth inferred.' };
  const outIndex = args.indexOf('--out');
  if (outIndex >= 0) { const out = args[outIndex + 1]; if (!out) throw new Error('--out needs a path'); mkdirSync(out, { recursive: true }); writeFileSync(`${out}/discovery-audit.json`, JSON.stringify(report, null, 2) + '\n'); }
  console.log(JSON.stringify(report, null, 2));
  return problems.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await audit();
