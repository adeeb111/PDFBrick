// @vitest-environment happy-dom
// Fuzz: the draw.io, SVG and Excalidraw readers (src/formats/diagrams.ts, svg-shapes.ts). Random and damaged files
// must give pages or an Error, quickly; a file that declares its own entities is always refused; numbers that come
// out are finite.
import { describe, it, expect } from 'vitest';
import { deflateSync, strToU8, zlibSync } from 'fflate';
import { readDrawio, mxfileOf, readExcalidraw, readSvgShapes, pathPoints, type DiagramPage } from '../../src/formats/diagrams';
import { rng, mutate, timed, type Rng } from './fuzz-kit';

const RUNS = 250, SLOW = 4000;
const NUM = ['0', '-1', '1e308', '-1e308', 'NaN', 'Infinity', '1e-320', '10', '99999999', '', 'x', '3.5', '-0'];

function cell(r: Rng, id: number): string {
  const n = () => r.pick(NUM);
  const style = r.pick(['', 'rounded=1;fillColor=#ff0000;', 'ellipse;whiteSpace=wrap;', 'edgeStyle=orthogonal;endArrow=block;', 'text;html=1;', 'shape=image;image=https://e.test/x.png;', 'group;', 'swimlane;opacity=x;', 'fillColor=javascript:x;']);
  const geo = r.chance(0.8) ? `<mxGeometry x="${n()}" y="${n()}" width="${n()}" height="${n()}" ${r.chance(0.3) ? 'relative="1"' : ''} as="geometry">${r.chance(0.3) ? `<Array as="points"><mxPoint x="${n()}" y="${n()}"/></Array>` : ''}</mxGeometry>` : '';
  const parent = r.pick(['1', '0', String(r.int(id + 3)), String(id), 'nope']);
  const edge = r.chance(0.3) ? ` edge="1" source="${r.int(id + 2)}" target="${r.int(id + 2)}"` : ' vertex="1"';
  const value = r.pick(['', 'Box', '&lt;b&gt;bold&lt;/b&gt;', '&lt;img src=x onerror=alert(1)&gt;', 'a&amp;b']);
  return `<mxCell id="${id}" value="${value}" style="${style}" parent="${parent}"${edge}>${geo}</mxCell>`;
}
function model(r: Rng): string {
  let cells = '<mxCell id="0"/><mxCell id="1" parent="0"/>';
  for (let i = 2; i < 2 + r.int(25); i++) cells += cell(r, i);
  return `<mxGraphModel dx="${r.pick(NUM)}"><root>${cells}</root></mxGraphModel>`;
}
function drawio(r: Rng): string {
  const pages = 1 + r.int(3); let s = '<mxfile host="x">';
  for (let p = 0; p < pages; p++) {
    const m = model(r);
    if (r.chance(0.4)) { const packed = btoa(String.fromCharCode(...deflateSync(strToU8(encodeURIComponent(m))))); s += `<diagram name="P${p}">${r.chance(0.2) ? packed.slice(0, r.int(packed.length)) : packed}</diagram>`; }
    else s += `<diagram name="P${p}">${m}</diagram>`;
  }
  return `${s}</mxfile>`;
}

function checkPages(pages: DiagramPage[]) {
  expect(Array.isArray(pages)).toBe(true);
  for (const pg of pages) {
    expect(Number.isFinite(pg.w) && Number.isFinite(pg.h), `page size ${pg.w} x ${pg.h}`).toBe(true);
    for (const b of pg.page.boxes as unknown as Record<string, unknown>[]) for (const k of ['x', 'y', 'w', 'h']) if (k in b) expect(Number.isFinite(b[k] as number), `box ${k}=${b[k]}`).toBe(true);
    for (const t of pg.page.texts) expect(Number.isFinite(t.x) && Number.isFinite(t.y), `text at ${t.x},${t.y}`).toBe(true);
    for (const k of pg.page.ink) for (const [x, y] of k.pts) expect(Number.isFinite(x) && Number.isFinite(y), `ink at ${x},${y}`).toBe(true);
  }
}
function check(f: () => DiagramPage[], what: string) {
  const res = timed(f);
  expect(res.ms, what).toBeLessThan(SLOW);
  if (res.error !== undefined) { expect(res.error, what).toBeInstanceOf(Error); return; }
  checkPages(res.value!);
}

describe('fuzz: draw.io', () => {
  it('random diagrams (plain and packed, cut and damaged) read or fail with an Error', () => {
    const r = rng(0xd1a6);
    for (let i = 0; i < RUNS; i++) {
      let x = drawio(r);
      if (r.chance(0.4)) x = new TextDecoder().decode(mutate(r, strToU8(x)));
      check(() => readDrawio(x), x.slice(0, 300));
    }
  });
  it('an entity anywhere, even inside a packed page or written as markup in the text, is refused', () => {
    const r = rng(0xd1a7);
    for (let i = 0; i < 60; i++) {
      const bomb = '<!DOCTYPE a [<!ENTITY e "x">]>' + model(r);
      const forms = [bomb, `<mxfile><diagram>${bomb.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</diagram></mxfile>`,
        `<mxfile><diagram>${btoa(String.fromCharCode(...deflateSync(strToU8(encodeURIComponent(bomb)))))}</diagram></mxfile>`];
      /* (a page that is not packed as draw.io packs, the escaped one, is refused as damaged before it is parsed) */
      for (const f of forms) expect(() => readDrawio(f)).toThrow(/entities|damaged/);
      expect(() => readDrawio(forms[0])).toThrow(/entities/);
    }
  });
  it('mxfileOf: random PNG chunks, SVG and text give a string, null or an Error', () => {
    const r = rng(0xd1a8);
    const png = (chunks: Uint8Array[]) => { const parts = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), ...chunks]; const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
    const chunk = (type: string, data: Uint8Array, len = data.length) => { const c = new Uint8Array(12 + data.length); new DataView(c.buffer).setUint32(0, len >>> 0); c.set(strToU8(type), 4); c.set(data, 8); return c; };
    for (let i = 0; i < RUNS; i++) {
      const m = encodeURIComponent(drawio(r)), kind = r.int(4);
      let b: Uint8Array;
      if (kind === 0) b = png([chunk('tEXt', strToU8(`mxfile\0${m}`))]);
      else if (kind === 1) b = png([chunk('zTXt', new Uint8Array([...strToU8('mxfile\0\0'), ...zlibSync(strToU8(m))]), r.pick([undefined, 0xffffffff, 3]))]);
      else if (kind === 2) b = strToU8(`<svg xmlns="http://www.w3.org/2000/svg" content="${drawio(r).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"></svg>`);
      else b = r.bytes(r.int(500));
      if (r.chance(0.5)) b = mutate(r, b);
      const res = timed(() => mxfileOf(b));
      expect(res.ms).toBeLessThan(SLOW);
      if (res.error !== undefined) expect(res.error).toBeInstanceOf(Error);
      else expect(res.value === null || typeof res.value === 'string').toBe(true);
    }
  });
});

const SVG_BITS = ['<rect x="1" y="2" width="3" height="4"/>', '<circle cx="5" cy="5" r="1e308"/>', '<ellipse rx="NaN"/>', '<line x1="0" x2="Infinity"/>',
  '<polygon points="1,2 3"/>', '<polyline points="a b c"/>', '<path d="M0 0 L 10 10 Z"/>', '<path d="M0 0 C 1e308 1e308 -1e308 0 1 1 A 1 1 0 1 1 1e-320 1"/>',
  '<path d="M 0 0 a"/>', '<g transform="matrix(1e308 0 0 1e308 0 0)">', '<g transform="rotate(NaN) scale(-1e308) skewX(90)">', '<g transform="translate(">', '</g>',
  '<use href="#a"/>', '<use xlink:href="#u" id="u"/>', '<g id="a"><use href="#a"/></g>', '<symbol id="s"><use href="#s"/></symbol>', '<text x="1" y="1">hi</text>',
  '<text font-size="1e308">big</text>', '<image href="https://e.test/x.png" width="10" height="10"/>', '<image href="data:image/png;base64,AAAA"/>',
  '<style>rect{fill:url(https://e.test/x)}.a{stroke-width:1e308}</style>', '<rect class="a" style="fill:red;opacity:-5"/>', '<script>alert(1)</script>',
  '<foreignObject><iframe src=x></iframe></foreignObject>', '<svg x="0" y="0" width="1e9" height="1e9" viewBox="0 0 0 0">', '</svg>', '<clipPath id="c"><rect/></clipPath>'];

describe('fuzz: SVG shapes', () => {
  it('random pictures read or fail with an Error, quickly, with finite sizes', () => {
    const r = rng(0x5e6);
    for (let i = 0; i < RUNS; i++) {
      let body = ''; for (let k = r.int(30); k--;) body += r.pick(SVG_BITS);
      let s = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${r.pick(['0 0 100 100', '0 0 0 0', 'a b c d', '0 0 1e308 1e308', ''])}">${body}</svg>`;
      if (r.chance(0.3)) s = new TextDecoder().decode(mutate(r, strToU8(s)));
      check(() => readSvgShapes(s), s.slice(0, 300));
    }
  });
  it('refuses a picture that declares an entity', () => {
    const r = rng(0x5e7);
    for (let i = 0; i < 50; i++) expect(() => readSvgShapes(`<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY ${r.chars(3, 'abc')} "${r.chars(5, 'xyz')}">]><svg xmlns="http://www.w3.org/2000/svg">${r.pick(SVG_BITS)}</svg>`)).toThrow(/entities/);
  });
  /* (a number missing from the data reads as NaN here; fit() places such a point at 0, checked by checkPages) */
  it('pathPoints on random path data: at most 20,000 points or an Error, quickly', () => {
    const r = rng(0x5e8);
    for (let i = 0; i < RUNS * 2; i++) {
      const d = r.chars(r.int(200), 'MmLlHhVvCcSsQqTtAaZz0123456789.,-+e ');
      const res = timed(() => pathPoints(d));
      expect(res.ms).toBeLessThan(SLOW);
      if (res.error !== undefined) { expect(res.error).toBeInstanceOf(Error); continue; }
      expect(res.value!.length).toBeLessThanOrEqual(20000);
    }
  });
});

describe('fuzz: page sizes', () => {
  it('a drawing from -1e308 to 1e308 gives a finite page (was NaN wide: fixed in fit())', () => {
    const cellAt = (id: number, x: string) => `<mxCell id="${id}" vertex="1" parent="1"><mxGeometry x="${x}" y="0" width="10" height="10" as="geometry"/></mxCell>`;
    checkPages(readDrawio(`<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cellAt(2, '1e308')}${cellAt(3, '-1e308')}</root></mxGraphModel>`));
    checkPages(readSvgShapes('<svg xmlns="http://www.w3.org/2000/svg"><rect x="-1e308" width="10" height="10"/><rect x="1e308" width="10" height="10"/><path d="M -1e308 0 L 1e308 1e308"/></svg>'));
    checkPages(readExcalidraw(JSON.stringify({ elements: [{ id: 'a', type: 'rectangle', x: -1e308, y: 0, width: 1, height: 1 }, { id: 'b', type: 'rectangle', x: 1e308, y: 0, width: 1, height: 1 }] })));
  });
});

describe('fuzz: Excalidraw', () => {
  it('random scenes (wrong types, nulls, huge numbers) read or fail with an Error', () => {
    const r = rng(0xe8ca);
    const val = (): unknown => r.pick([null, undefined, 0, -1, 1e308, NaN, 'x', [], {}, [[0, 0], [1e308, NaN]], true, '__proto__']);
    for (let i = 0; i < RUNS; i++) {
      const els: unknown[] = [];
      for (let k = r.int(20); k--;) {
        const e: Record<string, unknown> = { id: `e${r.int(10)}`, type: r.pick(['rectangle', 'ellipse', 'diamond', 'arrow', 'line', 'text', 'freedraw', 'image', 'frame', 'bogus', val()]) };
        for (const f of ['x', 'y', 'width', 'height', 'opacity', 'fontSize', 'points', 'text', 'strokeColor', 'backgroundColor', 'containerId', 'startBinding', 'endBinding', 'boundElements', 'isDeleted']) if (r.chance(0.6)) e[f] = r.chance(0.6) ? (f === 'points' ? [[0, 0], [r.int(100), r.int(100)]] : typeof val() === 'number' ? r.int(500) : 'e1') : val();
        els.push(r.chance(0.1) ? val() : e);
      }
      let json = JSON.stringify({ type: 'excalidraw', elements: r.chance(0.1) ? val() : els });
      if (r.chance(0.2)) json = new TextDecoder().decode(mutate(r, strToU8(json)));
      check(() => readExcalidraw(json), json.slice(0, 300));
    }
  });
});
