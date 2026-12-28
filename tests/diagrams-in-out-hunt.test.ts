// @vitest-environment happy-dom
// Diagrams coming in and going out: what Draw has a place for comes along, what it has none for is told in a few words,
// and long pages of Visual Notes are laid out in time.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { readDrawio, readMermaid, readSvgShapes } from '../src/formats/diagrams';
import { exportDrawio, exportSvg } from '../src/draw/features';
import { mermaidDrawing } from '../src/draw/mermaid';
import { emptyPage, type DBox } from '../src/draw/model';
import { readVsdx, visioNotes } from '../src/draw/visio';
import { drawDiagram, readDiagram } from '../src/draw/picture';
import { helvetica, textWidth } from '../src/draw/measure';
import { makeKit } from '../kit/src/client';
import type { DrawInput, DrawOptions } from '../kit/src/types';
import { parseNotes } from '../src/vnotes/parse';
import { marksFrom, pagesFrom, sheetsOf } from '../src/vnotes/blocks';
import { DEFAULT_STYLE, drawNotes } from '../src/vnotes/render';

const all = { notes: true, drawing: true }, told = (s: string) => mermaidDrawing(s, 0, 0).told;
const kit = makeKit(), draw = async (i: string | DrawInput, o?: DrawOptions) => { const r = await kit.draw(i, o); if (!r.ok) throw new Error(r.error.message); return r; };
const box = (o: Partial<DBox> = {}): DBox => ({ id: 'DB:1', text: 'R1', shape: 'box', x: 100, y: 100, w: 120, h: 60, ...o });

describe('Mermaid', () => {
  it('what is not drawn is told once, in the app and in the kit (H5-6, T5-4)', async () => {
    const s = '%%{init: {"theme":"dark"}}%%\ngraph TD\n accTitle: Way home\n accDescr: words\n A:::nope-->B\n linkStyle 0 stroke:#f00\n click A "https://example.com" "open"\n style Z fill:#f00';
    expect(told(s)).toBe('Not kept: the theme, the description (accDescr), link styles and line widths, web links, colours for what is not in it: nope Z.');
    const d = await draw(s); expect(d.notes).toEqual([told(s)]); expect(d.svg).toContain('<title>Way home</title>');
    expect((await readMermaid(s))[0].told).toBe(told(s));
    expect(told('%%{init: {"theme": "default"}}%%\ngraph TD\n A-->B')).toBe(''); expect(told('graph TD\n classDef hot fill:#f96\n A:::hot e1@-->B\n class e1 x')).not.toMatch(/e1/);
  });
  it('a sequence keeps its grounds and databases, and says the rest (T13-1)', async () => {
    const s = 'sequenceDiagram\n box rgb(200,220,255) Team\n actor U\n participant D@{ "type": "database" }\n end\n U->>D: first\n create participant C\n U->>C: hello\n rect rgba(255,0,0,.5)\n U->>D: red\n end\n rect blurple\n U->>D: x\n end';
    const p = mermaidDrawing(s, 0, 0).page, back = p.boxes.filter(b => b.back);
    expect(back.map(b => b.fill)).toEqual(['#C8DCFF', expect.stringMatching(/^#FF[89A-D]/)]); expect(p.boxes.find(b => b.text === 'D')?.shape).toBe('server');
    expect(told(s)).toMatch(/taking part \(actor\).*comes or goes.*unknown colours: blurple/);
    for (const theme of ['light', 'dark'] as const) { const d = await draw(s, { theme }); expect(d.notes).toEqual([told(s)]); expect(d.svg).toMatch(theme === 'light' ? /fill="#C8DCFF"/ : /<rect/); }
    expect(told('sequenceDiagram\n A->>B: x')).toBe('');
  });
  it('a kind that is not drawn is named as it was written, and both kinds that are drawn too (T13-2)', () => {
    expect(() => mermaidDrawing('stateDiagram-v2\n a --> b', 0, 0)).toThrow(/"stateDiagram-v2".*flowcharts.*sequence diagrams/);
  });
});

describe('the kit', () => {
  it('names what means nothing to it (H2-15)', async () => {
    const d = await draw({ boxes: [{ id: 'a', label: 'A', shape: 'star' }, { id: 'b', label: 'B', guess: 'yes' }], links: [{ from: 'a', to: 'b', arrow: 'sideways' }] } as unknown as DrawInput, { widht: 100 } as unknown as DrawOptions);
    expect(d.notes).toEqual(['Not known, so not used: widht, shape: star, guess: yes, arrow: sideways']);
    expect((await draw({ boxes: [{ id: 'a', label: 'A' }], links: 'x' } as unknown as DrawInput)).notes.join()).toMatch(/links: x/);
    expect((await draw({ boxes: [{ id: 'a', label: 'A', mine: 1 }] } as unknown as DrawInput, { font: { family: 'Inter, "Noto Sans"' }, theme: 'dark' })).notes).toEqual([]);
  });
  it('a group is known by its id, and the pieces of someone in a sequence apart (T1-5)', async () => {
    const parts = async (i: string | DrawInput) => (await draw(i)).parts.filter(p => p.kind !== 'link').map(p => `${p.kind} ${p.of ?? ''} ${p.piece ?? ''}`.trim());
    expect(await parts('graph TD\n subgraph g1 [My Group]\n a\n end')).toEqual(['group g1', 'label g1', 'box a']);
    expect(await parts({ boxes: [{ id: 'a', label: 'A', group: 'My Group' }] })).toEqual(['group My Group', 'label My Group', 'box a']);
    expect(await parts('graph TD\n subgraph some words\n a\n end')).toEqual(['group', 'label', 'box a']);
    expect(await parts('sequenceDiagram\n participant P\n activate P')).toEqual(['box P line', 'box P busy', 'box P']);
  });
  it('two drawings do not get the same ids, nor two long prefixes (T1-6)', async () => {
    const id = async (i: string, o?: DrawOptions) => (await draw(i, o)).parts[0].id;
    expect(await id('graph TD\n A[Box]-->B[Other 900249]')).not.toBe(await id('graph TD\n A[Box]-->B[Other 1032044]'));
    expect(await id('graph TD\n A', { idPrefix: `${'a'.repeat(70)}X` })).not.toBe(await id('graph TD\n A', { idPrefix: `${'a'.repeat(70)}Y` })); expect(await id('graph TD\n A', { idPrefix: 'mine' })).toBe('mine_box_A');
  });
  it('so many links that some run through boxes are told (T1-4)', () => {
    const boxes = Array.from({ length: 45 }, (_, i) => ({ id: `n${i}`, label: `${i}` })), links = boxes.flatMap(a => boxes.filter(b => b !== a).map(b => ({ from: a.id, to: b.id }))).slice(0, 1600);
    expect(drawDiagram(readDiagram({ boxes, links }, {}), {}).notes.join()).toMatch(/so many links/); expect(drawDiagram(readDiagram({ boxes, links: links.slice(0, 20) }, {}), {}).notes).toEqual([]);
  });
  it('the notes come in the words given, in any language there is (T5-5, T18-2)', async () => {
    const table = { 'Only the first {n} of {total} boxes are drawn.': 'Seules {n} sur {total}.' };
    for (const lang of ['fr', 'fr-CA', 'zh-Hans']) expect((await draw('graph TD\n A-->B', { maxBoxes: 1, words: { lang, table } })).notes).toEqual(['Seules 1 sur 2.']);
    expect((await kit.draw('graph TD\n A', { words: { lang: 'f r', table: {} } })).ok).toBe(false);
    for (const lang of ['ar', 'he', 'fa-IR']) { const r = await kit.draw('graph TD\n ???', { words: { lang, table: {} } }); expect(r.ok ? '' : r.error.message, lang).toMatch(/^\u2066.*\u2069$/); }
  });
  it('marks on a letter and joined emoji take no room, rare Chinese letters a whole one (T6-4)', () => {
    const w = (s: string) => helvetica(s, 10, true); expect(w('e\u0301'.repeat(20))).toBeCloseTo(w('e'.repeat(20))); expect(w('กิ')).toBeCloseTo(w('ก')); expect(w('בְּ')).toBeCloseTo(w('ב'));
    expect(w('👨‍👩‍👧')).toBeCloseTo(w('👨')); expect(w('\u{20000}')).toBe(10); expect(w('漢')).toBe(10);
    const size = (s: string) => mermaidDrawing(`graph TD\n A[${s}]`, 0, 0).page.boxes[0]; expect(size('e\u0301'.repeat(20)).w).toBe(size('é'.repeat(20)).w); expect(size('e\u0301'.repeat(20)).h).toBe(size('é'.repeat(20)).h);
  });
});

describe('draw.io', () => {
  const file = (cells: string) => `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel>`, geo = '<mxGeometry x="10" y="10" width="100" height="50" as="geometry"/>';
  it('object fields, italics and fading go out and come back (T5-3)', () => {
    const p = { ...emptyPage(), boxes: [box({ props: { IP: '10.0.0.1', 'Part no': '3HE' }, op: 0.4, i: true, b: false, tc: '#A6321F' })] }, xml = exportDrawio(p, all);
    expect(xml).toContain('IP="10.0.0.1"'); expect(xml).toContain('Part_no="3HE"'); expect(xml).toContain('fontStyle=2;'); expect(xml).toContain('fillOpacity=40;');
    const [d] = readDrawio(xml); expect(d.page.boxes[0]).toMatchObject({ text: 'R1', props: { IP: '10.0.0.1', 'Part no': '3HE' }, op: 0.4, i: true, b: false }); expect(d.told).toBeUndefined();
    expect(readDrawio(exportDrawio({ ...p, boxes: [box({ text: '', props: { IP: '1' } })] }, all))[0].page.boxes[0].text).toBe('');
  });
  it('control codes stay out of the file (T5-2)', () => {
    const xml = exportDrawio({ ...emptyPage(), boxes: [box({ text: 'A\u0001B\ud800' })], texts: [{ id: 'DT:1', text: 'note\u0002x 😀', x: 1, y: 20 }] }, all); expect(/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(xml)).toBe(false); expect(xml).toContain('"AB"'); expect(xml).toContain('notex 😀');
  });
  it('what Draw has no place for is named, the rest comes in (T13-4)', () => {
    const [d] = readDrawio(file(`<mxCell id="a" value="A" style="rotation=45;fillColor=#ff0000;gradientColor=#0000ff;shadow=1;dashed=1;strokeWidth=5" vertex="1" parent="1">${geo}</mxCell><mxCell id="b" value="B" style="flipH=1" vertex="1" parent="1">${geo}</mxCell>`
      + `<object id="c" label="Linked" link="https://example.com" tooltip="tip" Owner="Team A"><mxCell vertex="1" parent="1">${geo}</mxCell></object><mxCell id="e" edge="1" parent="1" source="a" target="b" style="strokeWidth=3;dashed=1;dashPattern=1 3"><mxGeometry relative="1" as="geometry"><Array as="points"><mxPoint x="1" y="2"/></Array></mxGeometry></mxCell>`));
    expect(d.told).toBe('Not kept: shadows and effects, gradients and patterns, turned or mirrored shapes (2), dashed outlines of boxes, line widths of boxes, web links, tooltips, the bends of joined lines.');
    expect(d.page.boxes[2].props).toEqual({ Owner: 'Team A' }); expect(d.page.links[0]).toMatchObject({ width: 3, dash: 'dot' });
    expect(readDrawio(file(`<mxCell id="a" value="A" style="rounded=1" vertex="1" parent="1">${geo}</mxCell>`))[0].told).toBeUndefined();
  });
});

describe('SVG', () => {
  const svg = (s: string) => readSvgShapes(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">${s}</svg>`)[0];
  it('words stand round their place, or up to it, as the file says (T13-5)', () => {
    const d = svg('<rect x="0" y="0" width="10" height="10"/><text x="200" y="20">Words</text><g text-anchor="middle"><text x="200" y="40">Words</text></g><text x="200" y="60" style="text-anchor:end">Words</text>'), [a, b, c] = d.page.texts, w = textWidth('Words', 12, false);
    expect(a.x - b.x).toBeCloseTo(w / 2); expect(a.x - c.x).toBeCloseTo(w); expect(d.told).toBeUndefined();
  });
  it('dashes, arrow heads and the colour of a gradient come in; the rest is named (T13-6)', () => {
    const d = svg('<defs><linearGradient id="g"><stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#fff"/></linearGradient><linearGradient id="h" href="#g"/><pattern id="p"/><marker id="m"><path d="M0 0L9 5L0 9z"/></marker><marker id="o"><circle r="3"/></marker><clipPath id="c"/><path id="w" d="M50 60L90 60"/></defs>'
      + '<rect width="200" height="100" fill="url(#h)" clip-path="url(#c)"/><rect width="9" height="9" fill="url(#p) #ff0000" stroke="red" stroke-dasharray="4"/><g fill="white"><line x1="0" y1="0" x2="100" y2="0" stroke="black" stroke-width="2" stroke-dasharray="6 4" marker-end="url(#m)"/></g><path d="M0 0L50 50" fill="none" stroke="black" marker-start="url(#m)"/><path d="M0 0L50 50" fill="none" stroke="black" marker-end="url(#o)"/><text><textPath href="#w">round</textPath></text>');
    expect(d.page.boxes.map(b => b.fill)).toEqual(['#808080', '#FF0000']);
    const [x, y, z] = d.page.ink; expect(x).toMatchObject({ kind: 'arrow', dash: 'dash' }); expect(y.kind).toBe('arrow'); expect(y.pts[0][0]).toBeGreaterThan(y.pts[1][0]); expect(z.kind).toBe('pen');
    expect(d.page.texts[0].x - d.page.boxes[0].x + 100).toBeCloseTo(50); expect(d.told).toBe('Not kept: clipping, gradients and patterns (2), dashed outlines of boxes, line ends that are no arrows, words along a curve.');
  });
});

describe('Visio', () => {
  const NS = 'xmlns="http://schemas.microsoft.com/office/visio/2012/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', cell = (o: Record<string, string | number>) => Object.entries(o).map(([k, v]) => `<Cell N="${k}" V="${v}"/>`).join('');
  const file = (shapes: string) => zipSync({ 'visio/pages/pages.xml': strToU8(`<Pages ${NS}><Page ID="0" NameU="P"><PageSheet>${cell({ PageWidth: 8, PageHeight: 8 })}</PageSheet><Rel r:id="rId1"/></Page></Pages>`), 'visio/pages/_rels/pages.xml.rels': strToU8('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="page1.xml"/></Relationships>'), 'visio/pages/page1.xml': strToU8(`<PageContents ${NS}><Shapes>${shapes}</Shapes></PageContents>`) });
  const at = { PinX: 2, PinY: 2, Width: 2, Height: 1 };
  it('see-through colours, bold, italic and shape data come in; the rest is named (T13-7)', () => {
    const [p] = readVsdx(file(`<Shape ID="1">${cell({ ...at, FillPattern: 25, FillForegnd: '#FF0000', FillForegndTrans: 0.5, ShdwPattern: 1 })}<Section N="Character"><Row IX="0">${cell({ Style: 2 })}</Row></Section><Section N="Hyperlink"><Row N="Row_1">${cell({ Address: 'https://example.com' })}</Row></Section><Section N="Property"><Row N="Row_1">${cell({ Label: 'Owner', Value: 'Team A' })}</Row><Row N="Row_2">${cell({ Label: 'Empty', Value: '' })}</Row></Section>`
      + `<Section N="Geometry" IX="0"><Row T="MoveTo" IX="1">${cell({ X: 0, Y: 0 })}</Row><Row T="ArcTo" IX="2">${cell({ X: 2, Y: 1, A: 0.3 })}</Row></Section><Text>R1</Text></Shape><Shape ID="2">${cell(at)}<Text>Plain</Text></Shape>`));
    expect(p.page.boxes[0]).toMatchObject({ op: 0.5, b: false, i: true, props: { Owner: 'Team A' } }); expect(p.page.boxes[1]).not.toHaveProperty('b'); expect(p.page.boxes[1]).not.toHaveProperty('op');
    expect(visioNotes).toEqual(['web links, shadows and effects, gradients and patterns, curved outlines']);
    readVsdx(file(`<Shape ID="2">${cell(at)}<Text>Plain</Text></Shape>`)); expect(visioNotes).toEqual([]);
  });
});

describe('Visual Notes', () => {
  const m = (s: string, z: number) => s.length * z * 0.5, words = { remember: 'R', tip: 'T', takeaway: 'A', warning: 'W', definition: 'D', page: '{n}/{all}' }, pages = (s: string) => drawNotes(parseNotes(s), DEFAULT_STYLE, words, m), flow = (s: string) => pages(`# T\n\n## S\n\`\`\`mermaid\n${s}\n\`\`\``);
  it('a list of thousands is laid out in time with its length (T13-8)', () => {
    const list = (n: number) => `# T\n\n## S\n${Array.from({ length: n }, (_, i) => `- item ${i}`).join('\n')}`, time = (n: number) => { const s = list(n), at = performance.now(); pages(s); return performance.now() - at; };
    time(500); expect(time(8000) / Math.max(1, time(1000))).toBeLessThan(24);
    const said = pages(list(2000)).map(p => p.svg).join(''); for (const i of [0, 999, 1999]) expect(said).toContain(`>${i}</text>`);
  });
  it('steps that start at 5 go on from there, also through the editor (T13-9)', () => {
    const s = '# T\n\n## S\n5. five\n6. six\n10. ten', no = (x: string) => [...x.matchAll(/>(\d+)\.<\/text>/g)].map(q => q[1]);
    expect(no(pages(s)[0].svg)).toEqual(['5', '6', '7']); const sheets = sheetsOf(parseNotes(s)); expect(marksFrom(sheets)).toContain('5. five\n6. six'); expect(no(drawNotes(pagesFrom(sheets).pages, DEFAULT_STYLE, words, m)[0].svg)).toEqual(['5', '6', '7']);
    expect(no(pages('# T\n\n1. a\n2. b')[0].svg)).toEqual(['1', '2']);
  });
  it('a diagram too tall for a page is whole on it, and that is said (T5-6)', () => {
    const [p] = flow(`sequenceDiagram\n${Array.from({ length: 800 }, (_, i) => `A->>B: message ${i}`).join('\n')}`), g = /translate\(([-\d.]+) ([-\d.]+)\) scale\(([\d.]+)\) translate\(([-\d.]+) ([-\d.]+)\)/.exec(p.svg)!, y = Math.max(...[...p.svg.matchAll(/<text x="[-\d.]+" y="([-\d.]+)"/g)].map(q => Number(q[1])));
    expect((y + Number(g[5])) * Number(g[3]) + Number(g[2])).toBeLessThan(p.h); expect(p.told?.join()).toMatch(/too tall/); expect(flow('graph TD\n A-->B')[0].told).toBeUndefined();
  });
  it('what is not drawn of a Mermaid text, or a kind that is not drawn, is said (H5-6, T13-2)', () => {
    expect(flow('graph TD\n A-->B\n linkStyle 0 stroke:#f00')[0].told).toEqual(['Not kept: link styles and line widths.']); expect(flow('graph TD\n A-->B\n linkStyle 0 stroke:#f00')[0].told).toHaveLength(1);
    expect(flow('classDiagram\n A <|-- B')[0].told?.join()).toMatch(/"classDiagram"/); expect(pages('# T\n\n## S\n```flow\npie --> cake\n```')[0].told).toBeUndefined();
  });
});

it('a page with nothing to see is said before anything is exported, whatever the kind (H5-9)', () => {
  expect(exportSvg(emptyPage(), all)).toBeNull(); const s = readFileSync('src/workspaces/draw.ts', 'utf8'), f = s.slice(s.indexOf('async function exportAs')); expect(f.indexOf('Nothing visible to export')).toBeLessThan(f.indexOf('exportDrawio('));
});
