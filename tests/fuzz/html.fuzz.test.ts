// @vitest-environment happy-dom
// Fuzz: sanitizeHtml (src/text/sanitize.ts) and the web-page and RTF cleaners Office gets (offlineHtml, offlineRtf in
// src/tools/convert/office-clean.ts). Random markup built from nasty pieces must never get a script, an event
// handler, a frame, an SVG, a javascript: address or a remote picture through, and never hang or throw a non-Error.
import { describe, it, expect } from 'vitest';
import { strToU8, strFromU8 } from 'fflate';
import { sanitizeHtml } from '../../src/text/sanitize';
import { offlineHtml, offlineRtf } from '../../src/tools/convert/office-clean';
import { rng, timed, type Rng } from './fuzz-kit';

const RUNS = 300, SLOW = 3000;

const OPEN = ['<script>', '<SCRIPT src=//x>', '<iframe src="javascript:alert(1)">', '<svg onload=alert(1)>', '<svg><script>', '<math>',
  '<img src=x onerror=alert(1)>', '<img src="data:image/png;base64,AAAA" onerror="x">', '<img src="https://e.test/a.png">', '<IMG SRC=JaVaScRiPt:alert(1)>',
  '<a href="javascript:alert(1)">', '<a href="  javascript:x">', '<a href="java&#x09;script:x">', '<a href="https://ok.test/">', '<a href="mailto:a@b.c">',
  '<a href="#page=3">', '<a href="data:text/html,<script>x</script>">', '<a href=vbscript:x>', '<div style="background:url(javascript:x)">',
  '<span style="width:expression(alert(1))">', '<p style="color:red;font-size:99999px">', '<b ONCLICK="x">', '<i on\u0000click=x>', '<u/onmouseover=x>',
  '<table background="https://e.test/x">', '<td onclick=x>', '<object data=x>', '<embed src=x>', '<template><script>x</script>', '<style>@import "x"</style>',
  '<noscript><p title="</noscript><img src=x onerror=alert(1)>">', '<form action=x>', '<input autofocus onfocus=x>', '<details open ontoggle=x>',
  '<base href=//e.test/>', '<link rel=stylesheet href=//e.test>', '<meta http-equiv=refresh content="0;url=//e.test">', '<o:p>', '<x:y onclick=1>',
  '<font face="x" color="red" onclick=x>', '<sup data-fn="1">', '<p dir=rtl lang=ar>', '<frame src=x>', '<frameset>', '<portal src=x>', '<video poster=//e.test>',
  '<select><template><style><img src=x onerror=x>', '<textarea><img src=x onerror=x></textarea>', '<title><img src=x onerror=x></title>'];
const CLOSE = ['</script>', '</svg>', '</a>', '</iframe>', '</p>', '</div>', '</b>', '</table>', '</math>', '</template>', '</noscript>', '</style>', '</font>'];
const TEXT = ['hello', '<', '>', '&', '&lt;script&gt;', '"', "'", '`', '=', '/', ' ', '\n', '​', '<!--', '-->', '<![CDATA[', ']]>', '<?x?>', 'javascript:', 'onerror=',
  '<scr<script>ipt>', '<<script>', '<script/x>', '<svg/onload=x>', '=WEBSERVICE("http://e.test")', '-cmd|\'/c calc\'!A1'];

function markup(r: Rng): string {
  let s = '';
  for (let k = r.int(30); k--;) { const w = r.int(10); s += w < 4 ? r.pick(OPEN) : w < 6 ? r.pick(CLOSE) : r.pick(TEXT); }
  /* (a few characters changed: a cut tag, an extra quote) */
  if (r.chance(0.3) && s) { const at = r.int(s.length); s = s.slice(0, at) + r.pick(['"', "'", '<', '>', '', ' ']) + s.slice(at + 1); }
  return s;
}

const TAGS = new Set(['P', 'H1', 'H2', 'H3', 'DIV', 'SPAN', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'DEL', 'INS', 'SUB', 'SUP', 'BR',
  'UL', 'OL', 'LI', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH', 'BLOCKQUOTE', 'PRE', 'CODE', 'IMG', 'FONT', 'COL', 'COLGROUP', 'A']);

/** What sanitizeHtml promises, checked on its output read again as a page (so a string that only becomes markup once
 *  parsed again is caught too). */
function checkSafe(out: string, keepLinks: boolean) {
  expect(out).not.toMatch(/<\s*(script|iframe|svg|math|object|embed|style|template|link|meta|base|form|frame)\b/i);
  const doc = new DOMParser().parseFromString(`<body>${out}</body>`, 'text/html');
  for (const el of doc.body.querySelectorAll('*')) {
    expect(TAGS.has(el.tagName.toUpperCase()), `tag ${el.tagName}`).toBe(true);
    if (el.tagName === 'A') expect(keepLinks, 'a link kept when links are not').toBe(true);
    for (const a of el.attributes) {
      expect(a.name, `attribute on ${el.tagName}`).not.toMatch(/^on/i);
      expect(a.value).not.toMatch(/javascript:|vbscript:|expression\(|url\(/i);
      if (a.name === 'href') expect(a.value).toMatch(/^(https?:\/\/|mailto:|#)/i);
      if (a.name === 'src') { expect(el.tagName).toBe('IMG'); expect(a.value).toMatch(/^data:image\/(png|jpeg);base64,/); }
    }
    if (el.tagName === 'IMG') expect(el.getAttribute('src') ?? '').toMatch(/^data:image\/(png|jpeg);base64,/);
  }
}

describe('fuzz: sanitizeHtml', () => {
  it('random hostile markup comes out with nothing that runs or fetches', () => {
    const r = rng(0x5a17e1);
    for (let i = 0; i < RUNS; i++) {
      const html = markup(r), keep = r.chance(0.5);
      const res = timed(() => sanitizeHtml(html, keep));
      expect(res.ms).toBeLessThan(SLOW);
      if (res.error !== undefined) { expect(res.error).toBeInstanceOf(Error); continue; }
      checkSafe(res.value!, keep);
      /* cleaning what was cleaned finds nothing new to let through either */
      checkSafe(sanitizeHtml(res.value!, keep), keep);
    }
  });
  it('random characters and deep or long markup: quick, and safe', () => {
    const r = rng(0x5a17e2);
    for (let i = 0; i < 60; i++) {
      const html = r.chance(0.5) ? r.chars(r.int(3000), '<>/="\' abcdefghijklmnopqrstuvwxyz:;&#\n') : r.pick(['<div>', '<b>', '<span style="x">', '<a href=x>']).repeat(200 + r.int(800)) + markup(r);
      const res = timed(() => sanitizeHtml(html, true));
      expect(res.ms).toBeLessThan(SLOW * 2);
      if (res.error !== undefined) { expect(res.error).toBeInstanceOf(Error); continue; }
      checkSafe(res.value!, true);
    }
  });
});

describe('fuzz: offlineHtml (web pages before Office opens them)', () => {
  it('nothing that runs or reaches out survives', () => {
    const r = rng(0x0ff1ce);
    for (let i = 0; i < RUNS; i++) {
      const page = r.chance(0.5) ? `<!DOCTYPE html><html><head>${markup(r)}</head><body>${markup(r)}</body></html>` : markup(r);
      const res = timed(() => offlineHtml(strToU8(page)));
      expect(res.ms).toBeLessThan(SLOW);
      if (res.error !== undefined) { expect(res.error).toBeInstanceOf(Error); continue; }
      const doc = new DOMParser().parseFromString(strFromU8(res.value!), 'text/html');
      expect(doc.querySelectorAll('script, iframe, frame, frameset, object, embed, applet, link, base, form, portal, meta[http-equiv]').length).toBe(0);
      for (const el of doc.querySelectorAll('*')) for (const a of el.attributes) {
        const n = a.name.toLowerCase();
        expect(n).not.toMatch(/^on/);
        if (n === 'href' && el.tagName === 'A') expect(a.value).toMatch(/^\s*(https?:|mailto:|#)/i);
        else if (['src', 'href', 'background', 'poster', 'data', 'action', 'formaction'].includes(n)) expect(a.value).toMatch(/^\s*(data:image\/|#)/i);
      }
    }
  });
});

const RTF_BITS = ['{', '}', '{\\rtf1 ', '\\fldinst ', '{\\*\\fldinst HYPERLINK "http://e.test"}', '{\\fldrslt shown}', '\\field ', '{\\field{\\*\\fldinst INCLUDEPICTURE "\\\\\\\\host\\\\x"}{\\fldrslt r}}',
  '{\\*\\template http://e.test/t.dot}', '\\template ', '{\\object\\objautlink{\\*\\objclass Word}{\\result{\\pict x}}}', '\\objlink ', '\\linkself ', '{\\result ',
  '\\bin5 ', '\\bin', '\\bin99999999999 ', '\\bin-3 ', "\\'7b", "\\'7d", '\\{', '\\}', '\\\\', '\\', 'text ', '\\par ', '\\u-1234?', '\x00', '\\*'];

describe('fuzz: offlineRtf', () => {
  it('random RTF: returns bytes quickly, and cleaning the result again changes nothing', () => {
    const r = rng(0x0ff1ce + 1);
    for (let i = 0; i < RUNS; i++) {
      let s = ''; for (let k = r.int(40); k--;) s += r.pick(RTF_BITS);
      const res = timed(() => offlineRtf(strToU8(s, true)));
      expect(res.ms).toBeLessThan(SLOW);
      if (res.error !== undefined) { expect(res.error).toBeInstanceOf(Error); continue; }
      expect(res.value).toBeInstanceOf(Uint8Array);
      /* whatever removing a group revealed (a field now at another depth) would be found by a second pass */
      const again = offlineRtf(res.value!);
      expect(strFromU8(again, true)).toBe(strFromU8(res.value!, true));
    }
  });
  it('without \\bin data, no field instruction, template or link survives inside a group', () => {
    const r = rng(0x0ff1ce + 2);
    for (let i = 0; i < RUNS; i++) {
      let s = '{\\rtf1 '; for (let k = r.int(30); k--;) s += r.pick(RTF_BITS.filter(b => !b.startsWith('\\bin') && b !== '\\\\' && b !== '\\'));
      const out = strFromU8(offlineRtf(strToU8(s + '}', true)), true);
      /* a control word is outside every group only once its braces are unbalanced: that case is the round trip above */
      let depth = 0, bad = '';
      for (let k = 0; k < out.length; k++) {
        const c = out[k];
        if (c === '\\') { const w = /^[a-z]+/.exec(out.slice(k + 1))?.[0] ?? ''; if (depth > 0 && /^(fldinst|template|objautlink|objlink|linkself)$/.test(w)) bad = w; k += Math.max(1, w.length); continue; }
        if (c === '{') depth++; else if (c === '}') depth--;
      }
      expect(bad, `input ${JSON.stringify(s)} gave ${JSON.stringify(out)}`).toBe('');
    }
  });
});
