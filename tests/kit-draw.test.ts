// kit.draw: a diagram as one SVG file. The same input gives the same file, every part has its id, what is typed in never
// becomes part of the file's code, words can be read, and bad or huge input is told or cut, never a crash.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseFragment, type DefaultTreeAdapterTypes as P5 } from 'parse5';
import { makeKit } from '../kit/src/client';
import type { DrawInput, DrawOptions, Drawn } from '../kit/src/types';
import { contrast } from '../src/draw/picture';
import { readableXml } from '../src/tools/convert/xml-strict';
import { mermaidDrawing } from '../src/draw/mermaid';
import { toPrims } from '../src/draw/display';
import { helvetica, textWidth } from '../src/draw/measure';
import { namedLetter } from '../src/text/entities';
import { t } from '../src/i18n/say';

const strictXml = (svg: string) => { expect(readableXml(svg, true), svg.slice(0, 300)).toBe(true); expect(/[\x00-\x08\ud800-\udfff]/.test(svg.replace(/[\ud800-\udbff][\udc00-\udfff]/g, ''))).toBe(false); };
const kit = makeKit(), ok = async (i: string | DrawInput, o?: DrawOptions): Promise<Drawn> => { const r = await kit.draw(i, o); if (!r.ok) throw new Error(r.error.message); return r; };
const why = async (i: unknown, o?: DrawOptions) => { const r = await kit.draw(i as string, o); return r.ok ? null : r.error; };
const boxes = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `n${i}`, label: `Box ${i}` })), chain = (n: number) => Array.from({ length: n - 1 }, (_, i) => ({ from: `n${i}`, to: `n${i + 1}` }));
const FLOW = 'flowchart LR\n subgraph office [The office]\n a[Desk]-->b{Is it signed?}\n end\n b--yes-->c((Send))\n b-.no.->a\n c-->c', SEQ = 'sequenceDiagram\n title Paying\n A->>+S: Buy\n loop daily\n S-->>-A: Tickets\n end\n A->>A: Print\n Note over A,S: Kept for ten minutes';
const texts = (svg: string) => [...svg.matchAll(/<text [^>]*font-size="([\d.]+)" fill="(#[0-9A-F]{6})"[^>]*>([^<]*)<\/text>/gi)].map(m => ({ size: Number(m[1]), fill: m[2], s: m[3] }));
const scale = (d: Drawn) => d.width / Number(/viewBox="[-\d.]+ [-\d.]+ ([\d.]+)/.exec(d.svg)![1]);

describe('the file', () => {
  it('is the same for the same input, with one safe id for each part, all listed', async () => {
    for (const i of [FLOW, SEQ, { boxes: [...boxes(4), { id: 'ключ "1"', label: 'x', group: 'G' }, { id: 'ключ 2', label: 'y', group: 'G' }], links: [...chain(4), ...chain(4), { id: 'own', from: 'n0', to: 'ключ 2' }], title: 'T' }]) {
      const a = await ok(i), b = await ok(i), ids = [...a.svg.matchAll(/ id="([^"]*)"/g)].map(m => m[1]);
      expect(b).toEqual(a); expect(new Set(ids).size).toBe(ids.length); expect(ids.every(x => /^[A-Za-z][A-Za-z0-9-]*$/.test(x))).toBe(true); expect(ids.sort()).toEqual(a.parts.map(p => p.id).sort());
      const d = await ok(i, { theme: 'dark' }); expect(d.parts).toEqual(a.parts); strictXml(a.svg); strictXml(d.svg);
    }
    expect((await ok(FLOW)).parts[0].id).not.toBe((await ok(`${FLOW}\n c-->d`)).parts[0].id);
  });
  it('names its parts: boxes and links by their ids in the input, links by the boxes they join', async () => {
    const d = await ok({ boxes: [{ id: 'a', label: 'One' }, { id: 'b', label: 'Two' }], links: [{ id: 'l1', from: 'a', to: 'b', label: 'then' }] }), of = (x: string) => d.parts.find(p => p.of === x)!;
    expect(of('l1')).toMatchObject({ kind: 'link', name: 'then', from: of('a').id, to: of('b').id }); expect(of('a')).toMatchObject({ kind: 'box', name: 'One' });
    const s = await ok(SEQ), say = s.parts.find(p => p.kind === 'link' && p.name === 'Buy')!; expect(s.parts.find(p => p.id === say.from)).toMatchObject({ kind: 'box', of: 'A' }); expect(s.svg).toMatch(/<title>Paying<\/title>/);
  });
  it('nothing typed in becomes code: no script, handler, address, outside file or HTML', async () => {
    const bad = ['<script>alert(1)</script>', '"onload="alert(1)', "'onclick='x", 'javascript:alert(1)', '&#60;script&#62;', '&lt;img src=x onerror=1&gt;', ']]><x/>', '</text></g></svg><script>', '#lt;script#gt;', '\u0000\ud800a\u202e'];
    for (const x of bad) for (const i of [{ title: x, boxes: [{ id: x, label: x, group: x, color: x }, { id: 'b', label: x, shape: x as 'box' }], links: [{ id: x, from: x, to: 'b', label: x }] }, `graph TD\n a["${x.replace(/"/g, '')}"] -->|"${x.replace(/["|]/g, '')}"| b`, `sequenceDiagram\n A->>B: ${x.replace(/;/g, '')}`]) {
      const d = await ok(i, { font: { family: x } }); strictXml(d.svg);
      expect(new Set([...d.svg.matchAll(/<([a-zA-Z]+)/g)].map(m => m[1]).filter(n => !['svg', 'title', 'g', 'rect', 'text', 'path', 'ellipse'].includes(n)))).toEqual(new Set());
      expect([...d.svg.replace(/>[^<]*</g, '><').matchAll(/ ([\w:-]+)="([^"]*)"/g)].filter(([, k, v]) => /^on|href|^style$/i.test(k) && !/white-space/.test(v) || /javascript:|url\(/i.test(v))).toEqual([]);
    }
  });
});

describe('how it looks', () => {
  it('words stand out from what is behind them in both themes, whatever colour a box was given', async () => {
    for (const theme of ['light', 'dark'] as const) for (const color of ['yellow', '#111', 'navy', '#FFFFFF']) {
      const d = await ok({ boxes: [{ id: 'a', label: 'A', color }, { id: 'b', label: 'B', group: 'G' }], links: [{ from: 'a', to: 'b', label: 'w' }] }, { theme }), ground = /<rect [^>]*fill="(#\w{6})"/.exec(d.svg)![1];
      const fills = [...d.svg.matchAll(/<rect [^>]*fill="(#\w{6})"/g)].map(m => m[1]); for (const x of texts(d.svg)) expect(Math.min(...[ground, fills[1] ?? ground].map(f => contrast(x.fill, f)))).toBeGreaterThanOrEqual(4.5);
      for (const m of d.svg.matchAll(/<path [^>]*stroke="(#\w{6})"/g)) expect(contrast(m[1], ground)).toBeGreaterThanOrEqual(3);
    }
  });
  it('no word is smaller than asked for: it is enlarged, turned, or larger than the space, and then says so', async () => {
    const least = (d: Drawn) => Math.min(...texts(d.svg).map(x => x.size)) * scale(d), long = { boxes: boxes(12), links: chain(12).map(l => ({ ...l, label: 'then' })) };
    for (const [i, o] of [[long, {}], [long, { minText: 16 }], [long, { width: 300 }], [long, { width: 300, height: 200 }], [FLOW, { width: 200 }], [SEQ, { height: 100, minText: 20 }]] as [DrawInput, DrawOptions][]) expect(least(await ok(i, o))).toBeGreaterThanOrEqual((o.minText ?? 12) - 0.15);
    const wide = await ok(long, { width: 2500, height: 200 }); expect(wide.width).toBeGreaterThan(wide.height); expect(wide.width).toBeLessThanOrEqual(2500); expect(wide.height).toBeLessThanOrEqual(200); expect(wide.notes).toEqual([]);
    const over = await ok(long, { width: 300, height: 200 }); expect(over.height).toBeGreaterThan(200); expect(over.notes.join()).toMatch(/does not fit/);
    const down = await ok({ ...long, direction: 'right' }, { width: 400 }); expect(down.width).toBeGreaterThan(400);
  });
  it('guesses are dashed, box and link; nothing else is', async () => {
    const of = (d: Drawn, x: string) => new RegExp(`<g id="${d.parts.find(p => p.of === x)!.id}"[^>]*>(.*?)</g>`).exec(d.svg)![1];
    for (const shape of ['box', 'round', 'circle', 'diamond', 'slant', 'database'] as const) { const d = await ok({ boxes: [{ id: 'a', label: 'A', shape, guess: true }, { id: 'b', label: 'B', shape }], links: [{ id: 'l', from: 'a', to: 'b', guess: true }, { id: 'm', from: 'b', to: 'a' }] }); expect(['a', 'b', 'l', 'm'].map(x => of(d, x).includes('stroke-dasharray')), shape).toEqual([true, false, true, false]); }
  });
  it('is drawn as the app draws it: the same words in the same places', async () => {
    const p = toPrims(mermaidDrawing('graph TD\n a[One two] --> b{Three}\n b -->|yes| c[(Four)]', 0, 0).page).flatMap(q => (q.t === 'text' ? [`${q.x.toFixed(1)} ${q.y.toFixed(1)} ${q.s}`] : []));
    const d = await ok('graph TD\n a[One two] --> b{Three}\n b -->|yes| c[(Four)]'); expect([...d.svg.matchAll(/<text [^>]*x="([^"]*)" y="([^"]*)"[^>]*>([^<]*)</g)].map(m => `${m[1]} ${m[2]} ${m[3]}`)).toEqual(p);
  });
  it('the host may give its font\'s widths and its own words, for that call only', async () => {
    const i = { boxes: [{ id: 'a', label: 'wide words here in a box that wraps when they are wide' }] }, lines = (d: Drawn) => texts(d.svg).length, table = { 'The flowchart has no boxes.': 'Rien à dessiner.' };
    expect(lines(await ok(i, { font: { family: 'Big', widths: Object.fromEntries([...'abcdefghijklmnopqrstuvwxyz '].map(c => [c, 1.2])) } }))).toBeGreaterThan(lines(await ok(i))); expect(textWidth('abc', 10)).toBe(helvetica('abc', 10, true));
    expect((await why('flowchart TD', { words: { lang: 'fr', table } }))?.message).toBe('Rien à dessiner.'); expect(t('The flowchart has no boxes.')).toBe('The flowchart has no boxes.');
  });
});

describe('odd and bad input', () => {
  it('says what is wrong, with the line of a Mermaid text', async () => {
    expect(await why('graph TD\n A-->B\n B ??? C')).toMatchObject({ code: 'bad-input', message: expect.stringContaining('B ??? C') }); expect(await why('sequenceDiagram\n A->>B: hi\n what now')).toMatchObject({ code: 'bad-input', message: expect.stringContaining('what now') });
    for (const i of ['', '  ', 'pie\n "a": 1', 'graph TD', { boxes: [] }, { boxes: 'x' }, {}, null, 7, { boxes: [null] }, { boxes: [{ label: 'no id' }] }, { boxes: boxes(1), links: [{ from: 'n0' }] }]) expect(await why(i), JSON.stringify(i)).toMatchObject({ code: 'bad-input' });
    for (const o of [{ width: 0 }, { width: NaN }, { minText: -1 }, { maxBoxes: 0 }, { theme: 'pink' }, { words: { lang: 'x', table: {} } }]) expect(await why('graph TD\n A', o as DrawOptions), JSON.stringify(o)).toMatchObject({ code: 'bad-input' });
    expect(await why(`graph TD\n${' A\n'.repeat(400_000)}`)).toMatchObject({ code: 'too-large' });
  });
  it('unknown ends and ids used twice are left out, and told', async () => {
    const d = await ok({ boxes: [...boxes(2), { id: 'n1', label: 'Again' }], links: [...chain(2), { from: 'n0', to: 'gone' }] }); expect(d.parts.map(p => p.kind)).toEqual(['box', 'box', 'link']); expect(d.notes).toHaveLength(2); expect(d.notes.join()).toMatch(/n1.*gone/);
  });
  it('circles, self-links, one box, long words, other scripts and 5,000 boxes all come out', async () => {
    const d = await ok({ boxes: [{ id: '__proto__', label: 'مرحبا بالعالم' }, { id: 'constructor', label: '日本語のとても長いラベルが折り返されて表示される' }, { id: 'c', label: 'w'.repeat(50_000), shape: 'circle' }], links: [{ from: '__proto__', to: 'constructor' }, { from: 'constructor', to: 'c' }, { from: 'c', to: '__proto__' }, { from: 'c', to: 'c' }] }); strictXml(d.svg);
    expect(d.parts.filter(p => p.kind === 'link')).toHaveLength(4); expect(d.width).toBeLessThan(1500); expect(d.notes.join()).toMatch(/cut short/);
    const many = { boxes: boxes(5000), links: chain(5000) }, few = await ok(many, { maxBoxes: 40 }); expect(few.parts.filter(p => p.kind === 'box')).toHaveLength(40); expect(few.notes.join()).toMatch(/40 of 5000/); expect((await ok(many)).notes.join()).toMatch(/500 of 5000/); expect((await ok(many, { maxBoxes: 5000 })).parts.filter(p => p.kind === 'box')).toHaveLength(5000);
    expect((await ok(`sequenceDiagram\n${Array.from({ length: 30 }, (_, i) => `P${i}->>P${i + 1}: hi`).join('\n')}`, { maxBoxes: 5 })).parts.filter(p => p.kind === 'box' && !/-line-/.test(p.id))).toHaveLength(5);
    const loose = await ok({ boxes: boxes(40) }); expect(loose.width / loose.height).toBeLessThan(3);
  });
  it('a text made to keep the reader busy is refused or read in a moment', async () => {
    const at = performance.now(); for (const i of [`%%{${'%%{'.repeat(50_000)}`, `graph TD\nA${' --> B'.repeat(20_000)}`, `sequenceDiagram\nA${' '.repeat(4900)}B`, `sequenceDiagram\n${`participant ${'@{'.repeat(2400)}\n`.repeat(20)}`, `graph TD\nA -- ${'x '.repeat(2400)}!`]) await kit.draw(i); expect(performance.now() - at).toBeLessThan(5000);
  });
});

describe('in the app', () => {
  let SAYS: readonly string[], mermaidPicture: (s: string) => Promise<string>, mermaidBlocks: (l: string[]) => Promise<Map<number, string>>;
  /* (only here is there a window: all above runs without one) */
  beforeAll(async () => { const { Window } = await import('happy-dom'), w = new Window(); for (const k of ['window', 'document', 'localStorage'] as const) vi.stubGlobal(k, k === 'window' ? w : w[k]); ({ SAYS, mermaidPicture, mermaidBlocks } = await import('../src/draw/picture-ui')); });
  it('Mermaid text is shown as a picture, or why not; blocks of a Markdown file each at their end', async () => {
    const html = await mermaidPicture(FLOW); expect(html).toMatch(/^<img class="dgpic" src="data:image\/svg\+xml,%3Csvg[^"]*" width="\d+" height="\d+"/); expect(html.match(/</g)).toHaveLength(1); expect(await mermaidPicture('graph TD\n A ?<b>')).toContain('A ?&lt;b'); expect(await mermaidPicture(' ')).toBe('');
    const b = await mermaidBlocks('# T\n```mermaid\ngraph TD\nA-->B\n```\ntext\n```js\ngraph TD\n```\n~~~mermaid\nnot one\n~~~\n```mermaid\nopen'.split('\n')); expect([...b.keys()].sort((x, y) => x - y)).toEqual([4, 11]); expect(b.get(4)).toContain('<img'); expect(b.get(11)).toContain('dgwhy');
  });
  it('every sentence the drawing can say is handed over in the app\'s language', () => {
    const said = ['src/draw/picture.ts', 'src/draw/mermaid.ts', 'src/draw/sequence.ts'].flatMap(f => { const s = readFileSync(f, 'utf8'); return [...[...s.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map(m => m[1]), ...[...s.matchAll(/\btn\([^,]+, '([^']*)', '([^']*)'/g)].map(m => `${m[1]}|${m[2]}`)]; });
    expect([...new Set(said)].filter(s => !SAYS.includes(s))).toEqual([]); expect(SAYS.filter(s => !said.includes(s))).toEqual([]);
  });
  it('named letters are read as a browser reads them', () => {
    const read = (n: string) => { const all = (x: P5.ChildNode): string => ('value' in x ? x.value : 'childNodes' in x ? x.childNodes.map(all).join('') : ''), v = parseFragment(`<p>&${n};</p>`).childNodes.map(all).join(''); return v === `&${n};` ? null : v; };
    for (const n of ['copy', 'hellip', 'Omega', 'rarr', 'NotEqualTilde', 'fjlig', 'copyright', 'notit', 'notin', 'nope', 'AMP', 'ampx', 'Afr', 'nbsp', 'lang', 'constructor', 'ThickSpace']) expect(namedLetter(n), n).toBe(read(n));
  });
});
