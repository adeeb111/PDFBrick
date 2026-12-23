// @vitest-environment happy-dom
// Round-3 backlog, phase 2: the privacy policy in the app has the same words and date as site/privacy.html (T6-4).
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { showPrivacy } from '../src/onboard/privacy';

/* the site page's words, one paragraph, list item or heading a line, with markup and links taken out */
const site = (() => {
  const main = readFileSync('site/privacy.html', 'utf8').match(/<ul class="rows">([\s\S]*?)<\/main>/)![1];
  /* paragraphs, bold titles and headings, and list items that hold only words (not the rows themselves) */
  return [...main.matchAll(/<(b|p|h2)\b[^>]*>([\s\S]*?)<\/\1>|<li>([^<]*)<\/li>/g)]
    .map(m => (m[2] ?? m[3]).replace(/<[^>]+>/g, '').replace(/&#39;|’/g, "'").replace(/\s+/g, ' ').trim()).filter(Boolean);
})();

afterEach(() => document.body.replaceChildren());

describe('the privacy policy in the app (T6-4)', () => {
  it('says every line of the site page, and the same date', () => {
    showPrivacy();
    const dlg = document.querySelector('.privacydlg')!;
    const lines = [...dlg.querySelectorAll('.prlist b, .prlist .rt > span, .prdate')].map(e => e.textContent!.replace(/\s+/g, ' ').trim());
    const date = site.find(l => /^Updated /.test(l))!;
    expect(date).toBe('Updated 23 December 2026.');
    expect(dlg.querySelector('.prdate')!.textContent).toBe(date);
    /* the site's "home page" is a link, and its section headings differ only in markup */
    expect(site.filter(l => !lines.includes(l)), 'on the site, not in the app').toEqual([]);
    expect(lines.filter(l => !site.includes(l)), 'in the app, not on the site').toEqual([]);
  });
  it('no longer says nothing leaves, unqualified, or the old date', () => {
    showPrivacy();
    const text = document.querySelector('.privacydlg')!.textContent!;
    expect(text).toContain('Only text you choose to send with the Assistant leaves');
    expect(text).toContain('Crossref and OpenAlex');
    expect(text).toContain('pdfbrick mcp');
    expect(text).not.toMatch(/(?<!\d)1 December 2026/);
    expect(text).not.toContain('no automatic update checks');
  });
});
