// @vitest-environment happy-dom
// Web Studio and websites that are not in UTF-8: every letter is read, a file nobody changed keeps its bytes, and one
// that is changed is saved as UTF-8 and says so, with the scripts and sheets it uses.
import { describe, it, expect } from 'vitest';
import { textOf, put, titleOf, syncMenus, assetsOf, type Site } from '../src/web/site';
import { read, asUtf8 } from '../src/web/charset';

const win = (s: string) => Uint8Array.from(s, c => ({ '€': 0x80, '…': 0x85 }[c] ?? c.charCodeAt(0)));
const utf = (b: Uint8Array) => new TextDecoder('utf-8', { fatal: true }).decode(b);
const page = (charset: string, body: string) => `<!DOCTYPE html>\n<html><head><meta charset="${charset}"><title>Café</title><link rel="stylesheet" href="css/a.css"><script src="a.js"></script></head><body>${body}</body></html>`;
const site = (files: Record<string, Uint8Array>): Site => ({ name: 's', files: new Map(Object.entries(files)), changed: new Set() });

describe('Web Studio: websites not in UTF-8', () => {
  const html = win(page('iso-8859-1', 'Café Zoé … 5 € été')), css = win('@import "b.css";\n.a::after{content:"é"}'), b2 = win('.b::after{content:"à"}'), js = win('alert("déjà")'), other = win(page('windows-1252', 'à côté'));
  it('reads every letter, and saving with nothing changed keeps every byte', () => {
    const s = site({ 'index.html': html });
    const src = textOf(s, 'index.html')!;
    expect(src).toContain('Café Zoé … 5 € été'); expect(src).toContain('charset="utf-8"'); expect(titleOf(src, 'index.html')).toBe('Café');
    put(s, 'index.html', src); syncMenus(s);
    expect(s.changed.size).toBe(0); expect(s.files.get('index.html')).toBe(html);
  });
  it('saves a changed page as UTF-8 that says so, with what it uses; the rest stays as it was', () => {
    const s = site({ 'index.html': html, 'about.html': other, 'css/a.css': css, 'css/b.css': b2, 'a.js': js, 'unused.js': js });
    put(s, 'index.html', textOf(s, 'index.html')!.replace('Zoé', 'Noël'));
    const now = utf(s.files.get('index.html')!);
    expect(now).toContain('Café Noël … 5 € été'); expect(now).toContain('<meta charset="utf-8">');
    expect(utf(s.files.get('css/a.css')!)).toBe('@charset "utf-8";\n@import "b.css";\n.a::after{content:"é"}');
    expect(utf(s.files.get('css/b.css')!)).toContain('"à"');
    expect([...s.files.get('a.js')!.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); expect(utf(s.files.get('a.js')!)).toContain('déjà');
    expect(s.files.get('about.html')).toBe(other); expect(s.files.get('unused.js')).toBe(js);
    expect([...s.changed].sort()).toEqual(['a.js', 'css/a.css', 'css/b.css', 'index.html']);
  });
  it('shows the style sheets with their letters, and keeps what names the encoding first', () => {
    const s = site({ 'css/a.css': win('@charset "iso-8859-1";\n.a::after{content:"é"}') });
    expect(assetsOf(s).text('css/a.css')).toContain('"é"');
    put(s, 'css/a.css', `/* look */\n${textOf(s, 'css/a.css')}`);
    expect(utf(s.files.get('css/a.css')!)).toBe('@charset "utf-8";\n/* look */\n.a::after{content:"é"}');
  });
  it('goes by the encoding a file names, by UTF-16, and says UTF-8 where a page named none', () => {
    const cyr = Uint8Array.from([...win('<head><meta http-equiv="Content-Type" content="text/html; charset=windows-1251"></head>'), 0xcf, 0xf0, 0xe8]);
    expect(read(cyr)).toEqual({ text: expect.stringContaining('При'), enc: 'windows-1251' });
    expect(asUtf8(cyr, 'a.html')).toContain('charset=utf-8"');
    const u16 = Uint8Array.from([0xff, 0xfe, ...[...'<html><head></head><p>Zoé Привет</p>'].flatMap(c => [c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8])]);
    expect(asUtf8(u16, 'a.html')).toBe('<html><head><meta charset="utf-8"></head><p>Zoé Привет</p>');
    expect(asUtf8(win('<!doctype html><p>é'), 'a.html')).toBe('<!doctype html><meta charset="utf-8"><p>é');
    expect(asUtf8(win('<?xml version="1.0" encoding="ISO-8859-1"?><svg>é</svg>'), 'a.svg')).toBe('<?xml version="1.0" encoding="utf-8"?><svg>é</svg>');
  });
  it('a UTF-8 page with one stray Windows byte keeps all its letters', () => {
    const b = Uint8Array.from([...new TextEncoder().encode('<meta charset="utf-8"><p>Привет é '), 0xe9, 0x74, ...new TextEncoder().encode('</p>')]);
    expect(read(b).text).toBe('<meta charset="utf-8"><p>Привет é ét</p>');
  });
});
