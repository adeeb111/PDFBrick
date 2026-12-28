// Round 2 (CODE-3/4): an OpenDocument file cannot slip an outside link past the cleaner, and a crafted part cannot
// make the cleaner slow.
import { describe, it, expect } from 'vitest';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { offlineOdf } from '../src/tools/convert/office-to-pdf';

const odt = (content: Uint8Array) => zipSync({ mimetype: [strToU8('application/vnd.oasis.opendocument.text'), { level: 0 }], 'content.xml': content });
const clean = async (c: string | Uint8Array) => { const b = await offlineOdf(odt(typeof c === 'string' ? strToU8(c) : c)); return strFromU8(unzipSync(b)['content.xml']); };
const NS = 'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:xlink="http://www.w3.org/1999/xlink"';

describe('ODF links (round 2)', () => {
  it('a prefix in any letters, on the attribute or the element', async () => {
    expect(await clean(`<office:document-content ${NS} xmlns:xé="http://www.w3.org/1999/xlink"><draw:image xé:href="http://evil.example/a.png"/></office:document-content>`)).not.toContain('evil.example');
    expect(await clean(`<office:document-content ${NS} xmlns:dé="d"><dé:image xlink:href="http://evil.example/b.png"/></office:document-content>`)).not.toContain('evil.example');
  });
  it('xml:base and a tab inside the scheme', async () => {
    expect(await clean(`<office:document-content ${NS}><draw:frame xml:base="http://evil.example/"><draw:image xlink:href="Pictures/e.png"/></draw:frame></office:document-content>`)).not.toContain('evil.example');
    expect(await clean(`<office:document-content ${NS}><draw:image xlink:href="ht&#9;tp://evil.example/f.png"/></office:document-content>`)).not.toContain('evil.example');
  });
  it('a DTD or a UTF-16 part is not converted', async () => {
    await expect(clean(`<!DOCTYPE x [<!ENTITY e "http://evil.example/d.png">]><office:document-content ${NS}><draw:image xlink:href="&e;"/></office:document-content>`)).rejects.toThrow();
    const s = `<office:document-content ${NS}><draw:image xlink:href="http://evil.example/c.png"/></office:document-content>`;
    const u16 = new Uint8Array(2 + s.length * 2); u16[0] = 0xff; u16[1] = 0xfe;
    for (let i = 0; i < s.length; i++) u16[2 + 2 * i] = s.charCodeAt(i);
    await expect(clean(u16)).rejects.toThrow();
  });
  it('keeps what is inside, text links, comments and the rest of the text as it was', async () => {
    const x = `<?xml version="1.0"?><office:document-content ${NS}><!-- <draw:image xlink:href="http://c.example/"/> --><draw:image xlink:href="Pictures/in.png" draw:name='a>b'/><text:a xlink:href="https://keep.example/">w</text:a><x/></office:document-content>`;
    expect(await clean(x)).toBe(x);
  });
  it('a long crafted part is refused at once (round 3: a part that is not well-formed is not converted)', async () => {
    const s = `<office:document-content ${NS}>` + '<a b'.repeat(80000);
    const t0 = Date.now(); await expect(clean(s)).rejects.toThrow('cannot check'); expect(Date.now() - t0).toBeLessThan(2000);
  });
});

describe('round 3 (SAFETY-1/2/3)', () => {
  it('any attribute holding an outside address, and paths that climb out', async () => {
    const out = await clean(`<office:document-content ${NS}><form:image form:image-data="http://evil.example/i.png"/><office:dde-source office:dde-topic="\\\\host\\share\\x.xls"/><draw:image xlink:href="Pictures/../../../x.png"/><draw:image xlink:href="Pictures\\..\\..\\y.png"/></office:document-content>`);
    for (const gone of ['evil.example', 'host', 'x.png', 'y.png']) expect(out).not.toContain(gone);
    expect(out).toContain('xmlns:xlink="http://www.w3.org/1999/xlink"');
  });
  it('RTF loses its template and linked fields', async () => {
    const { offlineRtf } = await import('../src/tools/convert/office-to-pdf');
    const rtf = '{\\rtf1{\\*\\template \\\\host\\share\\t.dot}{\\field{\\*\\fldinst INCLUDEPICTURE "http://evil.example/p.png"}}hello}';
    const back = new TextDecoder('latin1').decode(offlineRtf(Uint8Array.from(rtf, c => c.charCodeAt(0))));
    expect(back).not.toContain('template');
    expect(back).not.toContain('INCLUDEPICTURE');
    expect(back).toContain('hello');
  });
});

describe('final review (P1-1/2/3)', () => {
  it('a relationship target after a quoted ">" is still cleaned', async () => {
    const { offlineOoxml } = await import('../src/tools/convert/office-to-pdf');
    const rels = '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" TargetMode="External" Type="http://x/attachedTemplate" Target="http://evil.example/t.dotm?a>1"/><Relationship Id="r2" Type="http://x/hyperlink" TargetMode="External" Target="https://keep.example/"/></Relationships>';
    const out = strFromU8(unzipSync(await offlineOoxml(zipSync({ 'word/_rels/settings.xml.rels': strToU8(rels) })))['word/_rels/settings.xml.rels']);
    expect(out).not.toContain('evil.example');
    expect(out).toContain('keep.example');
  });
  it('RTF: split, escaped, older and nested field and template forms all go; the shown text stays', async () => {
    const { offlineRtf } = await import('../src/tools/convert/office-to-pdf');
    const clean = (s: string) => new TextDecoder('latin1').decode(offlineRtf(Uint8Array.from(s, c => c.charCodeAt(0))));
    for (const rtf of [
      '{\\rtf1{\\field{\\*\\fldinst {INCLUDE}{PICTURE "\\\\\\\\evil\\\\p.png" \\\\d}}{\\fldrslt shown}}}',
      '{\\rtf1{\\field{\\*\\fldinst INCLUDE "\\\\\\\\evil\\\\t.doc"}{\\fldrslt shown}}}',
      "{\\rtf1{\\field{\\*\\fldinst \\'49NCLUDEPICTURE \"http://evil.example/p.png\"}{\\fldrslt shown}}}",
      '{\\rtf1{\\*\\template {\\x \\\\\\\\evil\\\\t.dot}}{\\field{\\*\\fldinst PAGE}{\\fldrslt shown}}}',
      '{\\rtf1{\\object\\objautlink{\\*\\objclass Excel}{\\*\\objdata 00}{\\*\\linkself \\\\\\\\evil\\\\x.xls}{\\result shown}}}',
    ]) {
      const out = clean(rtf);
      expect(out).not.toMatch(/evil/i);
      expect(out).toContain('shown');
    }
  });
  it('an OpenDocument package is cleaned whatever its first bytes are', async () => {
    const { convertWithOffice } = await import('../src/tools/convert/office-to-pdf');
    expect(typeof convertWithOffice).toBe('function');
    /* the ODF clean-up runs for every package: a package with a long first entry still loses its outside links */
    const { offlineOdf } = await import('../src/tools/convert/office-to-pdf');
    const z = zipSync({ 'aaaa-long-first-entry-name-to-push-mimetype-later.txt': new Uint8Array(400), 'content.xml': strToU8(`<office:document-content ${NS}><draw:image xlink:href="http://evil.example/z.png"/></office:document-content>`) });
    expect(strFromU8(unzipSync(await offlineOdf(z))['content.xml'])).not.toContain('evil.example');
    const src = (await import('node:fs')).readFileSync('src/tools/convert/office-to-pdf.ts', 'utf8');
    expect(src).toContain('bytes = await cleanForOffice(name, bytes, left);');
  });
});

describe('a linked picture on Linux', () => {
  const G = globalThis as { __PDFBRICK_LINUX__?: boolean }, x = `<office:document-content ${NS}><draw:image xlink:href="file:///home/me/a.png"/><draw:image xlink:href="Pictures/in.png"/></office:document-content>`;
  it('is left with no address, which LibreOffice opens, and is counted', async () => {
    const { cleanForOffice } = await import('../src/tools/convert/office-to-pdf'), left = { pictures: 0 };
    G.__PDFBRICK_LINUX__ = true;
    try { expect(strFromU8(unzipSync(await cleanForOffice('a.odt', odt(strToU8(x)), left))['content.xml'])).toBe(x.replace('file:///home/me/a.png', '')); } finally { delete G.__PDFBRICK_LINUX__; }
    expect(left.pictures).toBe(1);
  });
  it('is as it was on Windows', async () => { expect(await clean(x)).toBe(x.replace('file:///home/me/a.png', 'removed-link')); });
});
