// @vitest-environment happy-dom
/* Web pages opened as documents (src/formats/webpage.ts): read in their own encoding, a page saved as one file taken
   apart with its pictures put in place, and nothing run. */
import { describe, it, expect } from 'vitest';
import { readWebPage, htmlText, MAX_PAGE, pictureSize } from '../src/formats/webpage';
import { pageDoc, MAX_CONVERT } from '../src/formats/webpage-doc';
import { kids } from '../src/text/sanitize';
import { formatOf, looksLike } from '../src/formats/registry';
import { SPECIAL } from '../src/formats/open';
import fs from 'fs';

const enc = (s: string) => new TextEncoder().encode(s);
/* a 1×1 PNG */
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('web pages', () => {
  it('opens .html, .htm and .xhtml in Web Studio, and saved archives (.mhtml, .mht) as documents', () => {
    for (const n of ['a.html', 'a.HTM', 'a.xhtml']) { expect(formatOf(n)?.id).toBe('html'); expect(formatOf(n)?.into).toBe('Web Studio'); expect(SPECIAL.test(n)).toBe(false); }
    for (const n of ['a.mhtml', 'a.mht']) { expect(formatOf(n)?.id).toBe('webpage'); expect(SPECIAL.test(n)).toBe(true); }
    expect(looksLike(formatOf('a.xhtml')!, enc('<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><body>Hi</body></html>'))).toBe(true);
  });

  it('reads a page in the encoding its <meta> names', () => {
    const latin = new Uint8Array([...enc('<meta charset="windows-1252"><p>Ren'), 0xe9, ...enc('</p>')]);
    expect(htmlText(latin)).toContain('René');
    expect(htmlText(enc('<meta charset="utf-8"><p>বাংলা</p>'))).toContain('বাংলা');
    /* no <meta>: UTF-8, or Windows-1252 when it is not valid UTF-8 */
    expect(htmlText(new Uint8Array([...enc('<p>Caf'), 0xe9, ...enc('</p>')]))).toContain('Café');
  });

  it('keeps a plain .html as it is (the page is cleaned later, never run)', () => {
    const p = readWebPage(enc('<html><head><title>T</title><script>alert(1)</script></head><body><h1>Hi</h1></body></html>'));
    expect(p.single).toBe(false);
    expect(p.html).toContain('<h1>Hi</h1>');
  });

  it('takes a page saved as one file apart, with its picture in place', () => {
    const mhtml = [
      'From: <Saved by Blink>', 'Subject: Report', 'MIME-Version: 1.0',
      'Content-Type: multipart/related; type="text/html"; boundary="----B"', '',
      '------B', 'Content-Type: text/html; charset="utf-8"', 'Content-Transfer-Encoding: quoted-printable', 'Content-Location: https://example.test/report', '',
      '<html><body><h1>Q3 =E2=80=94 report</h1><img src=3D"https://example.test/chart.png"><img src=3D"https://else.test/x.png"></body></html>',
      '------B', 'Content-Type: image/png', 'Content-Transfer-Encoding: base64', 'Content-Location: https://example.test/chart.png', '',
      PNG, '------B--', '',
    ].join('\r\n');
    const p = readWebPage(enc(mhtml));
    expect(p.single).toBe(true);
    expect(p.inside).toBe(1);
    expect(p.html).toContain('Q3 — report');
    expect(p.html).toContain(`src="data:image/png;base64,${PNG}"`);
    /* a picture the file does not carry keeps its address (the opener leaves it out and says so) */
    expect(p.html).toContain('https://else.test/x.png');
  });

  it('refuses a page bigger than 40 MB, and a one-file page with no page in it', () => {
    expect(() => readWebPage(new Uint8Array(MAX_PAGE + 1))).toThrow();
    const noPage = ['MIME-Version: 1.0', 'Content-Type: multipart/related; boundary="B"', '', '--B', 'Content-Type: image/png', 'Content-Transfer-Encoding: base64', '', PNG, '--B--'].join('\r\n');
    expect(() => readWebPage(enc(noPage))).toThrow();
  });

  it('opens .mht through the same opener (a .mht did nothing before)', () => {
    const src = fs.readFileSync('src/formats/open.ts', 'utf8');
    const re = new RegExp(/re: (\/\\\.\(x\?html\?\|mht\(ml\)\?\)\$\/i)/.exec(src)![1].slice(1, -2), 'i');
    for (const n of ['a.html', 'a.htm', 'a.xhtml', 'a.mhtml', 'a.mht']) expect(re.test(n)).toBe(true);
  });

  it('puts in the pictures of a Word or Internet Explorer page, saved by their relative address', () => {
    const mht = ['MIME-Version: 1.0', 'Content-Type: multipart/related; boundary="----=_NextPart_01"', '',
      '------=_NextPart_01', 'Content-Location: file:///C:/D1234/Report.htm', 'Content-Transfer-Encoding: quoted-printable', 'Content-Type: text/html; charset="windows-1252"', '',
      '<html><body><p>Caf=E9</p><img src=3D"Report_files/image002.png"></body></html>',
      '------=_NextPart_01', 'Content-Location: file:///C:/D1234/Report_files/image002.png', 'Content-Transfer-Encoding: base64', 'Content-Type: image/png', '', PNG,
      '------=_NextPart_01--'].join('\r\n');
    const p = readWebPage(enc(mht));
    expect(p.inside).toBe(1);
    expect(p.html).toContain('Café');
    expect(p.html).toContain('data:image/png;base64,');
  });

  it('finds the page inside a nested part, and leaves alone an .html that only mentions MIME', () => {
    const nested = ['MIME-Version: 1.0', 'Content-Type: multipart/related; boundary="A"', '', '--A', 'Content-Type: multipart/alternative; boundary="B"', '',
      '--B', 'Content-Type: text/plain', '', 'plain', '--B', 'Content-Type: text/html', '', '<p>Inner page</p>', '--B--', '--A--'].join('\r\n');
    expect(readWebPage(enc(nested)).html).toContain('Inner page');
    const mention = '<html><body><pre>MIME-Version: 1.0\nContent-Type: multipart/related; boundary=X\n\nhello</pre></body></html>';
    expect(readWebPage(enc(mention)).single).toBe(false);
  });

  it('matches a thousand pictures in one pass, quickly', () => {
    const n = 1000, lines = ['MIME-Version: 1.0', 'Content-Type: multipart/related; boundary="G"', '', '--G', 'Content-Type: text/html', 'Content-Location: https://g.test/', '',
      `<html><body>${Array.from({ length: n }, (_, i) => `<img src="p${i}.png">`).join('')}</body></html>`];
    for (let i = 0; i < n; i++) lines.push('--G', 'Content-Type: image/png', 'Content-Transfer-Encoding: base64', `Content-Location: https://g.test/p${i}.png`, '', PNG);
    lines.push('--G--');
    const t0 = Date.now(), p = readWebPage(enc(lines.join('\r\n')));
    expect(p.inside).toBe(n);
    expect(Date.now() - t0).toBeLessThan(5000);
  });

  it('tells the size of a picture from its first bytes', () => {
    expect(pictureSize(`data:image/png;base64,${PNG}`)).toEqual({ w: 1, h: 1 });
    const gif = btoa(String.fromCharCode(...[0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x2c, 0x01, 0xc8, 0x00, 0, 0, 0, 0]));
    expect(pictureSize(`data:image/gif;base64,${gif}`)).toEqual({ w: 300, h: 200 });
    const jpeg = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0x01, 0x90, 0x02, 0x58, 3, 0, 0, 0));
    expect(pictureSize(`data:image/jpeg;base64,${jpeg}`)).toEqual({ w: 600, h: 400 });
    const vp8x = 'RIFF\0\0\0\0WEBPVP8X\0\0\0\0\0\0\0\0' + String.fromCharCode(0x89, 0x18, 0, 0x89, 0x18, 0);
    expect(pictureSize(`data:image/webp;base64,${btoa(vp8x)}`)).toEqual({ w: 6282, h: 6282 });
  });

  it('leaves out what a reader never sees, and keeps terms, captions and a page that is only a menu', async () => {
    const p = await pageDoc(`<body><nav>Home</nav><h1>Doc</h1><div style="display: none !important">preview text</div><div style="visibility:hidden">x</div>
      <div role="navigation">menu</div><dialog>popup</dialog><p data-cc="drop" data-field="date">Kept</p>
      <dl><dt>Term</dt><dd>Meaning</dd></dl><figure><figcaption>Caption</figcaption></figure><details><summary>More</summary><p>Inside</p></details>
      <img src="https://t.test/px.gif" width="1" height="1"><svg><circle r="3"/></svg></body>`, async () => null);
    expect(p.html).not.toMatch(/Home|preview text|menu|popup|data-cc|data-field/);
    expect(p.html).toContain('<p><b>Term</b></p><p>Meaning</p>');
    expect(p.html).toMatch(/<p>Caption<\/p>/);
    expect(p.html).toMatch(/<p>More<\/p>/);
    expect(p.away).toBe(0);
    expect(p.drawings).toBe(1);
    const toc = await pageDoc('<body><nav><h1>Contents</h1><ol><li>One</li></ol></nav></body>');
    expect(toc.html).toContain('Contents');
  });

  it('converts GIF and WebP only within a budget', async () => {
    const gif = btoa(String.fromCharCode(...[0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 10, 0, 10, 0, 0, 0, 0, 0]));
    const big = btoa(String.fromCharCode(...[0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0xff, 0xff, 0xff, 0xff, 0, 0, 0, 0]));
    let calls = 0;
    const page = `<body><p>x</p>${`<img src="data:image/gif;base64,${gif}">`.repeat(MAX_CONVERT + 10)}<img src="data:image/gif;base64,${big}"></body>`;
    const p = await pageDoc(page, async () => { calls++; return `data:image/png;base64,${PNG}`; });
    expect(calls).toBe(MAX_CONVERT);
    expect(p.unshown).toBe(11);
  });

  it('moves 150,000 children in one go, without spreading them into one call', () => {
    /* a light stand-in for an element (the test DOM is too slow at this size): only what kids() touches */
    type N = { firstChild: N | null; next: N | null };
    const el = { firstChild: null as N | null, ownerDocument: { createDocumentFragment: () => {
      const f = { n: 0, appendChild(c: N) { el.firstChild = c.next; f.n++; } }; return f; } } };
    let head: N | null = null; for (let i = 0; i < 150000; i++) head = { firstChild: null, next: head };
    el.firstChild = head;
    const f = kids(el as unknown as Node) as unknown as { n: number };
    expect(f.n).toBe(150000);
    expect(el.firstChild).toBe(null);
  });
});
