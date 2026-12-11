// @vitest-environment happy-dom
// Text readers: srcset pictures in saved pages, surrogate references, BibTeX, RIS, WebVTT, QIF (backlog round 3).
import { describe, it, expect } from 'vitest';
import { strToU8 } from 'fflate';
import * as P from '../src/formats/parse';
import { parseXml } from '../src/formats/xmlite';
import { readWebPage } from '../src/formats/webpage';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC';

describe('saved pages (T107-5)', () => {
  it('a picture named only in srcset is carried in', () => {
    const mht = strToU8(`MIME-Version: 1.0\r\nContent-Type: multipart/related; boundary="B"\r\n\r\n--B\r\nContent-Type: text/html\r\nContent-Location: http://x/page.html\r\n\r\n<p>Hi</p><img srcset="http://x/pic.png 1x, http://x/other.png 2x">\r\n--B\r\nContent-Type: image/png\r\nContent-Transfer-Encoding: base64\r\nContent-Location: http://x/pic.png\r\n\r\n${PNG}\r\n--B--\r\n`);
    const p = readWebPage(mht);
    expect(p.inside).toBe(1);
    expect(p.html).toMatch(/srcset="data:image\/png;base64,[^ ]+ 1x, http:\/\/x\/other\.png 2x"/);
  });
});

describe('surrogate character references (T107-6, T96-3)', () => {
  it('decodeEntities keeps a surrogate reference as written', () => {
    expect(P.decodeEntities('a&#xD800;b&#55296;c&#x1F600;')).toBe('a&#xD800;b&#55296;c\u{1F600}');
  });
  it('xmlite drops a surrogate reference', () => {
    expect(parseXml('<a>x&#xD800;y</a>').kids[0].text).toBe('xy');
  });
});

describe('references', () => {
  it('a BibTeX entry with only its key is kept (T127-4)', () => {
    const r = P.bibtex('@misc{onlykey}\n@book{b, title={T}}');
    expect(r.map(x => x.key)).toEqual(['onlykey', 'b']);
  });
  it('RIS end page alone is the page, not –456 (T88-1)', () => {
    const r = P.ris('TY  - JOUR\nEP  - 456\nER  - \nTY  - JOUR\nEP  - 9\nSP  - 1\nER  - \n');
    expect(r.map(x => x.pages)).toEqual(['456', '1–9']);
  });
  it('RIS: a second TY ends the open entry instead of dropping it (T45-3)', () => {
    const r = P.ris('TY  - JOUR\nTI  - First\nTY  - BOOK\nTI  - Second\nER  - \n');
    expect(r.map(x => x.title)).toEqual(['First', 'Second']);
  });
});

describe('WebVTT times (T88-2)', () => {
  it('1:02.500 is tidied to 00:01:02.500', () => {
    const c = P.subtitles('WEBVTT\n\n1:02.500 --> 1:05.000\nHello\n');
    expect([c[0].start, c[0].end]).toEqual(['00:01:02.500', '00:01:05']);
  });
});

describe('QIF', () => {
  it('a last transaction with no closing ^ is kept (T44-7)', () => {
    const r = P.qifRows('!Type:Bank\nD01/02/2026\nT10.00\nPA\n^\nD01/03/2026\nT20.00\nPB\n');
    expect(r.slice(1).map(x => x[1])).toEqual(['A', 'B']);
  });
  it('a trailing minus is a negative amount (T51-5)', () => {
    expect(['1.234-', '1234.56-', '1.234,56-', '12,50-'].map(P.qifAmount)).toEqual(['-1.234', '-1234.56', '-1234.56', '-12.50']);
  });
});
