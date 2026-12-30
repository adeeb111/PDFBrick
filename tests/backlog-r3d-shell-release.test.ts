// Round-3 backlog, phase 2: the publish pipeline checks what the pages link to (H6-4, H6-5, H6-8, H8-1).
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';

const facts = { released_version: '1.0.0', release_status: 'stable release' };
const exe = { name: 'PDFBrick-Setup.exe', state: 'uploaded', browser_download_url: 'https://github.com/adeeb111/PDFBrick/releases/download/v1.0.0/PDFBrick-Setup.exe' };
const sum = { name: 'PDFBrick-Setup.exe.sha256', state: 'uploaded' };
const release = { tag_name: 'v1.0.0', draft: false, prerelease: false, published_at: '2026-12-02T23:59:09Z', assets: [exe, sum] };

describe('Download moves only to a release that has the installer and its checksum (H6-4)', () => {
  it('the release check asks for the .sha256 the pages link to', async () => {
    const { releaseProblems } = await import('../scripts/discovery-audit.mjs' as string) as { releaseProblems(f: object, r: object): string[] };
    expect(releaseProblems(facts, release)).toEqual([]);
    expect(releaseProblems(facts, { ...release, assets: [exe] }).join(' ')).toContain('PDFBrick-Setup.exe.sha256');
    expect(releaseProblems(facts, { ...release, assets: [exe, { ...sum, state: 'starter' }] }).length).toBe(1);
  });
  it('the release pick in pages.yml asks for both assets', () => {
    const pages = readFileSync('.github/workflows/pages.yml', 'utf8');
    expect(pages).toContain('any(.assets[]; .name == "PDFBrick-Setup.exe") and any(.assets[]; .name == "PDFBrick-Setup.exe.sha256")');
    /* the pages do link it, which is why it is required */
    expect(readFileSync('site/get.html', 'utf8')).toContain('PDFBrick-Setup.exe.sha256');
  });
});

describe('seo:check follows the links on the hand-made pages too (H6-5)', () => {
  type Links = { linkProblems(path: string, text: string, exists: (t: string) => boolean, tools: Set<string>, opens: Set<string>): string[] };
  it('finds a broken link in get.html and privacy.html, and lets app/ through (the Pages workflow builds it)', async () => {
    const { linkProblems } = await import('../scripts/seo-links.mjs' as string) as Links;
    for (const path of ['site/get.html', 'site/privacy.html']) {
      const text = readFileSync(path, 'utf8');
      expect(linkProblems(path, text, existsSync, new Set(), new Set()), path).toEqual([]);
      expect(linkProblems(path, text.replace('assets/icon.svg', 'assets/gone.svg'), existsSync, new Set(), new Set()).join(' ')).toContain('assets/gone.svg goes nowhere');
    }
    expect(readFileSync('site/get.html', 'utf8')).toContain('href="app/"');
    expect(linkProblems('site/get.html', '<a href="app/#tool=nope">x</a>', existsSync, new Set(['merge']), new Set())).toHaveLength(1);
  });
  it('seo.ts runs the check over both hand-made pages', () => {
    const seo = readFileSync('scripts/seo.ts', 'utf8');
    expect(seo).toMatch(/HAND_MADE = \['site\/get\.html', 'site\/privacy\.html'[,\]]/);
    expect(seo).toMatch(/for \(const path of HAND_MADE\) problems\.push\(\.\.\.linkProblems\(/);
  });
});

describe('the tool-count gate reads the blog posts and the theory doc too (H6-8)', () => {
  type Counts = { countedFiles(blog: string[]): string[]; countProblems(path: string, text: string, n: number): string[] };
  it('lists every post and the theory doc beside the three files it read before', async () => {
    const { countedFiles } = await import('../scripts/seo-counts.mjs' as string) as Counts;
    const blog = readdirSync('content/blog');
    const list = countedFiles(blog);
    for (const p of ['geo/products/pdfbrick.json', 'HOW-TO-USE.md', 'site/index.html', 'docs/THEORY-OF-EVERYTHING.md']) expect(list).toContain(p);
    for (const f of blog.filter(f => f.endsWith('.md'))) expect(list).toContain(`content/blog/${f}`);
  });
  it('a post with a stale count is a problem; the right count and the made data are not', async () => {
    const { countProblems } = await import('../scripts/seo-counts.mjs' as string) as Counts;
    expect(countProblems('content/blog/x.md', 'PDFBrick has 80 tools.', 82)).toEqual(['content/blog/x.md: says "80 tools", there are 82']);
    expect(countProblems('content/blog/x.md', 'All 82 PDF tools.', 82)).toEqual([]);
    expect(countProblems('site/index.html', '<!-- seo:jsonld:start -->80 tools<!-- seo:jsonld:end -->', 82)).toEqual([]);
  });
  it('seo.ts uses that list', () => {
    expect(readFileSync('scripts/seo.ts', 'utf8')).toMatch(/for \(const p of countedFiles\(/);
  });
});

describe('the PR job runs the Windows build\'s checks, the benchmarks included (H8-1)', () => {
  it('every npm check that windows.yml runs before building is in discovery.yml\'s application-tests', () => {
    /* a Windows checkout has CRLF line ends */
    const read = (f: string) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
    const pr = read('.github/workflows/discovery.yml').split(/\n  application-tests:\n/)[1] ?? '';
    const runs = (y: string) => [...y.matchAll(/^\s+- run: (npm (?:run [\w:]+|test))\s*$/gm)].map(m => m[1]);
    expect(runs(pr)).toContain('npm run bench');
    const win = runs(read('.github/workflows/windows.yml'));
    for (const r of ['npm run typecheck', 'npm run check:comments', 'npm test', 'npm run bench']) {
      expect(win, r).toContain(r);
      expect(runs(pr), r).toContain(r);
    }
  });
});
