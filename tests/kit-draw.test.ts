// kit.draw: a diagram as one SVG file. The same input gives the same file, every part has its id, what is typed in never
// becomes part of the file's code, words can be read, and bad or huge input is told or cut, never a crash.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseFragment, type DefaultTreeAdapterTypes as P5 } from 'parse5';
import { makeKit } from '../kit/src/client';
import { work } from '../kit/src/work';
import type { DrawInput, DrawOptions, Drawn } from '../kit/src/types';
import { contrast } from '../src/draw/base';
import { readableXml } from '../src/tools/convert/xml-strict';
import { mermaidDrawing } from '../src/draw/mermaid';
import { toPrims } from '../src/draw/display';
import { runsThrough, type Rect } from '../src/draw/neat';
import type { Pt } from '../src/draw/geometry';
import { hexOf } from '../src/formats/colour-names';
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
      expect(b).toEqual(a); expect(new Set(ids).size).toBe(ids.length); expect(ids.every(x => /^[A-Za-z][A-Za-z0-9_-]*$/.test(x))).toBe(true); expect(ids.sort()).toEqual(a.parts.map(p => p.id).sort());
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
  it('is laid out as the app does it: the words of its boxes in the same places', async () => {
    const p = toPrims(mermaidDrawing('graph TD\n a[One two] --> b[Three]\n b -->|yes| c[(Four)]', 0, 0).page).flatMap(q => (q.t === 'text' && q.s !== 'yes' ? [`${q.x.toFixed(1)} ${q.y.toFixed(1)} ${q.s}`] : []));
    const d = await ok('graph TD\n a[One two] --> b[Three]\n b -->|yes| c[(Four)]'); expect([...d.svg.matchAll(/<text [^>]*x="([^"]*)" y="([^"]*)"[^>]*>([^<]*)</g)].map(m => `${m[1]} ${m[2]} ${m[3]}`).filter(x => !x.endsWith(' yes'))).toEqual(p);
  });
  it('the host may give its font\'s widths and its own words, for that call only', async () => {
    const i = { boxes: [{ id: 'a', label: 'wide words here in a box that wraps when they are wide' }] }, lines = (d: Drawn) => texts(d.svg).length, table = { 'The flowchart has no boxes.': 'Rien à dessiner.' };
    expect(lines(await ok(i, { font: { family: 'Big', widths: Object.fromEntries([...'abcdefghijklmnopqrstuvwxyz '].map(c => [c, 1.2])) } }))).toBeGreaterThan(lines(await ok(i))); expect(textWidth('abc', 10)).toBe(helvetica('abc', 10, true));
    expect((await why('flowchart TD', { words: { lang: 'fr', table } }))?.message).toBe('Rien à dessiner.'); expect(t('The flowchart has no boxes.')).toBe('The flowchart has no boxes.');
  });
});

/** Where things are in a finished picture: boxes, the lines of links, and words. */
function placed(d: Drawn) {
  const boxes: { id: string; r: Rect; slope?: Pt[] }[] = [], lines: { id: string; from?: string; to?: string; pts: Pt[] }[] = [], said: { id: string; s: string; r: Rect }[] = [], num = (s: string, k: string) => Number(new RegExp(` ${k}="([^"]+)"`).exec(s)?.[1]);
  for (const [, id, body] of d.svg.matchAll(/<g id="([^"]*)"[^>]*>(.*?)<\/g>/g)) {
    const p = d.parts.find(x => x.id === id)!, pts = [...(/ d="([^"]*)"/.exec(body)?.[1] ?? '').matchAll(/([-\d.]+) ([-\d.]+)/g)].map(m => ({ x: Number(m[1]), y: Number(m[2]) })), X = pts.map(q => q.x), Y = pts.map(q => q.y);
    if (p.kind === 'link') lines.push({ id, from: p.from, to: p.to, pts });
    if (p.kind === 'box') boxes.push(body.startsWith('<rect') ? { id, r: { left: num(body, 'x'), top: num(body, 'y'), right: num(body, 'x') + num(body, 'width'), bottom: num(body, 'y') + num(body, 'height') } } : body.startsWith('<ell') ? { id, r: { left: num(body, 'cx') - num(body, 'rx'), right: num(body, 'cx') + num(body, 'rx'), top: num(body, 'cy') - num(body, 'ry'), bottom: num(body, 'cy') + num(body, 'ry') } } : { id, slope: pts, r: { left: Math.min(...X), right: Math.max(...X), top: Math.min(...Y), bottom: Math.max(...Y) } });
    for (const m of body.matchAll(/<text x="([^"]*)" y="([^"]*)" font-size="([^"]*)"[^>]*text-anchor="(\w+)"([^>]*)>([^<]*)</g)) { const w = textWidth(m[6], Number(m[3]), /600/.test(m[5])), x = Number(m[1]) - (m[4] === 'middle' ? w / 2 : 0), y = Number(m[2]); said.push({ id, s: m[6], r: { left: x, right: x + w, top: y - Number(m[3]) * 0.72, bottom: y + 1 } }); }
  }
  const meet = (a: Rect, b: Rect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top, beside = said.filter(x => !boxes.some(b => b.id === x.id));
  return { boxes, lines, said, through: lines.filter(l => boxes.some(b => b.id !== l.from && b.id !== l.to && runsThrough(l.pts, b.r))).length, hidden: beside.filter(x => boxes.some(b => meet(b.r, x.r))).map(x => x.s), struck: beside.filter(x => lines.some(l => runsThrough(l.pts, x.r))).map(x => x.s), onOther: beside.filter((x, i) => beside.some((y, j) => j < i && y.id !== x.id && meet(x.r, y.r))).map(x => x.s) };
}
const CLEAR = { through: 0, hidden: [], struck: [], onOther: [] };
describe('nothing in the way', () => {
  it('the way back in a loop goes round the box between, with its words in sight', async () => { for (const dir of ['TD', 'LR', 'BT', 'RL']) expect(placed(await ok(`graph ${dir}\n A[First]-->|one|B[Second]-->|two|C[Third]-->|back again|A`)), dir).toMatchObject(CLEAR); });
  it('no link runs through the title of a group', async () => { for (const dir of ['TD', 'LR']) expect(placed(await ok(`graph ${dir}\n s-->a\n s-->|quick|c\n subgraph g1 [Behind the scenes]\n a-->b\n end\n subgraph g2 [A long name for one box]\n c\n end\n b-->c-->a`)), dir).toMatchObject(CLEAR); });
  it('words in a diamond keep clear of its sides', async () => {
    const d = await ok('graph TD\n a{Yes}-->b{Is it signed?}-->c{Did the customer pay for it?}-->e{WWWWWWWW}'), { boxes, said } = placed(d); expect(boxes.filter(b => b.slope)).toHaveLength(4);
    for (const b of boxes) for (const x of said.filter(q => q.id === b.id)) expect(runsThrough(b.slope!, { left: x.r.left - 2, right: x.r.right + 2, top: x.r.top - 1, bottom: x.r.bottom }), x.s).toBe(false);
    expect(d.parts.filter(p => p.kind === 'box').map(p => p.name)).toContain('Did the customer pay for it?');
  });
  it('links between the same boxes, and loops of one box, each have a way of their own', async () => {
    const r = placed(await ok('graph TD\n A-->B-->C\n A-->|first way|C\n A-->|second way|C\n C-->|and back|A\n B-->|x|B\n B-->|y|B')); expect(r).toMatchObject(CLEAR);
    for (const [i, a] of r.lines.entries()) for (const b of r.lines.slice(0, i)) { const m = a.pts[a.pts.length >> 1]; expect(Math.min(...b.pts.map(q => Math.hypot(q.x - m.x, q.y - m.y))), `${a.id} ${b.id}`).toBeGreaterThan(5); }
  });
  it('sixty boxes with groups and labels: no link through a box, no words on others', async () => {
    let r = 7; const rnd = (n: number) => { r = (Math.imul(r, 1103515245) + 12345) & 0x7fffffff; return (r >> 8) % n; };
    const n = 60, d = await ok({ boxes: Array.from({ length: n }, (_, i) => ({ id: `n${i}`, label: `Step number ${i}`, shape: (['box', 'diamond', 'circle', 'slant'] as const)[rnd(4)], ...(i % 3 ? { group: `Part ${Math.floor(i / 20)}` } : {}) })), links: Array.from({ length: 72 }, (_, i) => ({ from: `n${i < n - 1 ? rnd(i + 1) : rnd(n)}`, to: `n${i < n - 1 ? i + 1 : rnd(n)}`, ...(i % 3 ? {} : { label: 'after two days' }) })) });
    expect(placed(d)).toMatchObject({ through: 0, hidden: [], onOther: [] });
  });
});
describe('Mermaid styles', () => {
  const body = (d: Drawn, of: string) => new RegExp(`<g id="${d.parts.find(p => p.of === of)!.id}"[^>]*>(.*?)</g>`).exec(d.svg)![1];
  it('fill, stroke and color of style, classDef, class and ::: are drawn, and words stay readable', async () => {
    for (const theme of ['light', 'dark'] as const) {
      const d = await ok('graph LR\n classDef hot fill:#f96,stroke:#333\n classDef cold fill:rgb(20, 40, 120),color:white\n a:::hot-->b\n class b cold\n style c fill:hsl(60,100%,80%),color:#ffff00\n subgraph g [Group]\n c-->e\n end\n style g fill:navy,color:#ff0', { theme }); expect(d.notes).toEqual([]);
      expect(body(d, 'a')).toContain('fill="#FF9966"'); expect(body(d, 'b')).toContain('fill="#142878"'); expect(body(d, 'b')).toMatch(/<text [^>]*fill="#FFFFFF"/); expect(body(d, 'c')).toContain('fill="#FFFF99"'); expect(body(d, 'e')).not.toContain('#FF9966');
      for (const x of ['a', 'b', 'c', 'e']) { const s = body(d, x); expect(contrast(/<text [^>]*fill="(#\w{6})"/.exec(s)![1], /<rect [^>]*fill="(#\w{6})"/.exec(s)![1]), `${theme} ${x}`).toBeGreaterThanOrEqual(4.5); }
      const group = /_group_g"[^>]*><rect [^>]*fill="(#\w{6})"/.exec(d.svg)![1]; for (const m of d.svg.matchAll(/<path [^>]*stroke="(#\w{6})"/g)) expect(contrast(m[1], group)).toBeGreaterThanOrEqual(3);
      expect(d.svg.indexOf('_group_g"')).toBeLessThan(d.svg.indexOf('_link_'));
    }
  });
  it('what is not drawn of a style, and an unknown colour, are told; nothing of it gets into the file', async () => {
    const d = await ok('graph LR\n a-->b\n style a fill:url(javascript:x),stroke-width:9px\n style b stroke:blurple'); strictXml(d.svg); expect(d.svg).not.toMatch(/url|blurple/); expect(d.notes.join()).toMatch(/not known: url.*blurple/); expect(d.notes.join()).toMatch(/link styles and line widths/);
    expect((await ok({ boxes: [{ id: 'a', label: 'A', color: 'rgb(200, 0, 0)' }] })).svg).toContain('#C80000'); expect(['rgba(255,0,0,.5)', 'rgb(100%,0%,0%)', '#f008', 'hsl(120,100%,25%)', 'transparent', 'rgb(1,2)', 'red;x', 'constructor'].map(hexOf)).toEqual(['#FF8080', '#FF0000', '#FF7777', '#008000', 'none', null, null, null]);
  });
});
describe('ids that stay', () => {
  it('with a prefix of the host\'s own, a part keeps its id when others are added; without one two drawings never clash', async () => {
    const one = { boxes: [{ id: 'a', label: 'A', group: 'G' }, { id: 'b-c', label: 'B' }], links: [{ from: 'a', to: 'b-c' }, { id: 'L 1', from: 'b-c', to: 'a' }] }, two = { boxes: [{ id: 'new', label: 'N', group: 'Before' }, ...one.boxes], links: [{ from: 'new', to: 'a' }, ...one.links] };
    const a = (await ok(one, { idPrefix: 'mine' })).parts.map(p => p.id), b = (await ok(two, { idPrefix: 'mine' })).parts.map(p => p.id); expect(a).toEqual(expect.arrayContaining(['mine_box_a', 'mine_box_b-c', 'mine_link_a_b-c', 'mine_group_G'])); expect(b).toEqual(expect.arrayContaining(a));
    const m = 'graph TD\n a-->b', c = (await ok(m, { idPrefix: 'x' })).parts.map(p => p.id); expect((await ok(`${m}\n z-->a`, { idPrefix: 'x' })).parts.map(p => p.id)).toEqual(expect.arrayContaining(c));
    const e = (await ok(one)).parts.map(p => p.id), f = (await ok(two)).parts.map(p => p.id); expect(e.filter(x => f.includes(x))).toEqual([]);
    const odd = await ok(one, { idPrefix: '9 "><script>' }); strictXml(odd.svg); expect(odd.parts.every(p => /^[A-Za-z][A-Za-z0-9_-]*$/.test(p.id))).toBe(true);
    const clash = (await ok({ boxes: [{ id: 'a', label: '' }, { id: 'a-b', label: '' }, { id: 'b-c', label: '' }, { id: 'c', label: '' }], links: [{ from: 'a-b', to: 'c' }, { from: 'a', to: 'b-c' }] }, { idPrefix: 'p' })).parts.map(p => p.id); expect(clash).toEqual(expect.arrayContaining(['p_link_a-b_c', 'p_link_a_b-c']));
  });
});

describe('odd and bad input', () => {
  it('says what is wrong, with the line of a Mermaid text', async () => {
    expect(await why('graph TD\n A-->B\n B ??? C')).toMatchObject({ code: 'bad-input', message: expect.stringContaining('B ??? C') }); expect(await why('sequenceDiagram\n A->>B: hi\n what now')).toMatchObject({ code: 'bad-input', message: expect.stringContaining('what now') });
    for (const i of ['', '  ', 'pie\n "a": 1', 'graph TD', { boxes: [] }, { boxes: 'x' }, {}, null, 7, { boxes: [null] }, { boxes: [{ label: 'no id' }] }, { boxes: boxes(1), links: [{ from: 'n0' }] }]) expect(await why(i), JSON.stringify(i)).toMatchObject({ code: 'bad-input' });
    for (const o of [{ width: 0 }, { width: NaN }, { minText: -1 }, { maxBoxes: 0 }, { theme: 'pink' }, { words: { lang: 'x', table: {} } }]) expect(await why('graph TD\n A', o as DrawOptions), JSON.stringify(o)).toMatchObject({ code: 'bad-input' });
    for (const options of [null, 5, 'x', [], () => 1, { width: '5' }, { idPrefix: 5 }, { idPrefix: ' ' }, { font: 5 }, { font: null }, { font: { family: 5 } }, { font: { family: 'a', widths: 3 } }, { words: null }, { words: { lang: 'fr' } }]) expect(await work('draw', { input: 'graph TD\n A', options } as never), String(options)).toMatchObject({ ok: false, error: { code: 'bad-input' } });
    expect(await why({ boxes: boxes(1), direction: 'up' })).toMatchObject({ code: 'bad-input' });
    expect(await why(`graph TD\n${' A\n'.repeat(400_000)}`)).toMatchObject({ code: 'too-large' });
  });
  it('unknown ends and ids used twice are left out, and told', async () => {
    const d = await ok({ boxes: [...boxes(2), { id: 'n1', label: 'Again' }], links: [...chain(2), { from: 'n0', to: 'gone' }] }); expect(d.parts.map(p => p.kind)).toEqual(['box', 'box', 'link']); expect(d.notes).toHaveLength(2); expect(d.notes.join()).toMatch(/n1.*gone/);
  });
  it('circles, self-links, one box, long words, other scripts and 5,000 boxes all come out', async () => {
    const d = await ok({ boxes: [{ id: '__proto__', label: 'مرحبا بالعالم' }, { id: 'constructor', label: '日本語のとても長いラベルが折り返されて表示される' }, { id: 'c', label: 'w'.repeat(50_000), shape: 'circle' }], links: [{ from: '__proto__', to: 'constructor' }, { from: 'constructor', to: 'c' }, { from: 'c', to: '__proto__' }, { from: 'c', to: 'c' }] }); strictXml(d.svg);
    expect(d.parts.filter(p => p.kind === 'link')).toHaveLength(4); expect(d.width).toBeLessThan(1500); expect(d.notes.join()).toMatch(/cut short/);
    const many = { boxes: boxes(5000), links: chain(5000) }, few = await ok(many, { maxBoxes: 40 }); expect(few.parts.filter(p => p.kind === 'box')).toHaveLength(40); expect(few.notes.join()).toMatch(/40 of 5000/); expect((await ok(many)).notes.join()).toMatch(/500 of 5000/); const all = await ok(many, { maxBoxes: 5000 }); expect(all.parts.filter(p => p.kind === 'box')).toHaveLength(5000); expect(all.notes.join()).toMatch(/very large, \d+ × \d{6}/); expect(few.notes.join()).not.toMatch(/very large/);
    expect((await ok(`sequenceDiagram\n${Array.from({ length: 30 }, (_, i) => `P${i}->>P${i + 1}: hi`).join('\n')}`, { maxBoxes: 5 })).parts.filter(p => p.kind === 'box' && !/_line_/.test(p.id))).toHaveLength(5);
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
    const said = ['src/draw/picture.ts', 'src/draw/mermaid.ts', 'src/draw/sequence.ts', 'src/draw/left.ts'].flatMap(f => { const s = readFileSync(f, 'utf8'); return [...[...s.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map(m => m[1]), ...[...s.matchAll(/\btn\([^,]+, '([^']*)', '([^']*)'/g)].map(m => `${m[1]}|${m[2]}`)]; });
    expect([...new Set(said)].filter(s => !SAYS.includes(s))).toEqual([]); expect(SAYS.filter(s => !said.includes(s))).toEqual([]);
  });
  it('named letters are read as a browser reads them', () => {
    const read = (n: string) => { const all = (x: P5.ChildNode): string => ('value' in x ? x.value : 'childNodes' in x ? x.childNodes.map(all).join('') : ''), v = parseFragment(`<p>&${n};</p>`).childNodes.map(all).join(''); return v === `&${n};` ? null : v; };
    for (const n of ['copy', 'hellip', 'Omega', 'rarr', 'NotEqualTilde', 'fjlig', 'copyright', 'notit', 'notin', 'nope', 'AMP', 'ampx', 'Afr', 'nbsp', 'lang', 'constructor', 'ThickSpace']) expect(namedLetter(n), n).toBe(read(n));
  });
});
