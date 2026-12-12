/* H8-8: audit()'s --release-json and --live branches, with a temporary release file and a stand-in for fetch */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Audit = { audit(a: string[]): Promise<number> };
const facts = JSON.parse(readFileSync('geo/products/pdfbrick.json', 'utf8').replace(/^\uFEFF/, '')) as { released_version: string; release_status: string };
const v = facts.released_version;

/** Runs audit with these arguments; the exit code and the report it printed. */
async function run(args: string[]) {
  const say = vi.spyOn(console, 'log').mockImplementation(() => {});
  try {
    const { audit } = await import('../scripts/discovery-audit.mjs' as string) as Audit;
    const code = await audit(args);
    return { code, report: JSON.parse(String(say.mock.calls[0][0])) as { problems: string[]; warnings: string[]; live: { url: string; status: number }[] } };
  } finally { say.mockRestore(); }
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('--release-json', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pdfbrick-audit-'));
  const exe = { name: 'PDFBrick-Setup.exe', state: 'uploaded', browser_download_url: `https://github.com/adeeb111/PDFBrick/releases/download/v${v}/PDFBrick-Setup.exe` };
  const sum = { name: 'PDFBrick-Setup.exe.sha256', state: 'uploaded' };
  const release = { tag_name: `v${v}`, draft: false, published_at: '2026-12-07T00:00:00Z', prerelease: facts.release_status !== 'stable release', assets: [exe, sum] };
  const file = (name: string, o: object) => { const p = join(dir, name); writeFileSync(p, JSON.stringify(o)); return p; };
  it('a release that matches the facts passes', async () => {
    expect((await run(['--release-json', file('ok.json', release)])).code).toBe(0);
  });
  it('a release that does not is a problem, read from the file', async () => {
    const r = await run(['--release-json', file('bad.json', { ...release, tag_name: 'v0.0.1', assets: [exe] })]);
    expect(r.code).toBe(1);
    expect(r.report.problems).toEqual(expect.arrayContaining(['public release tag differs from reviewed facts', 'reviewed release has no uploaded PDFBrick-Setup.exe.sha256']));
    rmSync(dir, { recursive: true, force: true });
  });
  it('the option without a file is refused', async () => {
    const { audit } = await import('../scripts/discovery-audit.mjs' as string) as Audit;
    await expect(audit(['--release-json'])).rejects.toThrow('--release-json requires');
  });
});

describe('--live', () => {
  const body = (url: string) => (url.endsWith('/robots.txt') ? 'User-agent: *\nAllow: /\nSitemap: https://pdfbrick.com/sitemap.xml' : url.endsWith('/sitemap.xml') ? '<urlset></urlset>' : url.endsWith('/product-facts.html') ? `<p>Version ${v}</p>` : '<html></html>');
  const answer = (url: string, status = 200) => ({ status, ok: status >= 200 && status < 300, url, headers: new Headers({ 'content-type': url.endsWith('.xml') ? 'application/xml' : 'text/html' }), text: async () => body(url) });
  /** fetch answering each URL in turn from `plan` (a status, 'fail' for no answer), then 200 */
  const fake = (plan: Record<string, (number | 'fail')[]> = {}) => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(url);
      const next = plan[url]?.shift() ?? 200;
      if (next === 'fail') throw Object.assign(new Error('socket hang up'), { name: 'TypeError' });
      return answer(url, next);
    });
    /* (the 15 s wait before a second try, made instant) */
    vi.stubGlobal('setTimeout', (fn: () => void) => { fn(); return 0; });
    return calls;
  };
  it('a site that answers is checked page by page', async () => {
    const calls = fake();
    const r = await run(['--live']);
    expect([r.code, r.report.problems]).toEqual([0, []]);
    expect(r.report.live.map(x => x.status)).toEqual([200, 200, 200, 200, 200]);
    expect(calls).toHaveLength(5);
  });
  it('one hiccup gets a second try, and passes when that answers', async () => {
    const calls = fake({ 'https://pdfbrick.com/': ['fail'], 'https://pdfbrick.com/app/': [503] });
    const r = await run(['--live']);
    expect([r.code, r.report.problems]).toEqual([0, []]);
    expect(calls.filter(u => u === 'https://pdfbrick.com/')).toHaveLength(2);
    expect(calls.filter(u => u === 'https://pdfbrick.com/app/')).toHaveLength(2);
  });
  it('still down after the second try is a problem, not a warning', async () => {
    fake({ 'https://pdfbrick.com/': [502, 503], 'https://pdfbrick.com/robots.txt': ['fail', 'fail'], 'https://pdfbrick.com/app/': [404] });
    const r = await run(['--live']);
    expect(r.code).toBe(1);
    expect(r.report.problems).toEqual(expect.arrayContaining(['live 503: https://pdfbrick.com/', 'no answer from https://pdfbrick.com/robots.txt (TypeError), tried twice', 'confirmed missing live URL: https://pdfbrick.com/app/']));
  });
  it('a live page that differs from the facts is a problem', async () => {
    vi.stubGlobal('fetch', async (url: string) => ({ ...answer(url), text: async () => (url.endsWith('/product-facts.html') ? '<p>Version 0.0.1</p>' : body(url)) }));
    const r = await run(['--live']);
    expect(r.report.problems).toContain('live fact sheet version differs');
  });
});
