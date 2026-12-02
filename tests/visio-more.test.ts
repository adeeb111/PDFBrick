// @vitest-environment happy-dom
// Visio import, 0.7.1 test findings: turned and mirrored shapes and groups, master groups, connectors, flowchart
// masters, colour indexes, page part names, layers, text-only shapes, background pages, scaled drawings, geometry.
import { describe, it, expect } from 'vitest';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { readVsdx, visioNotes } from '../src/draw/visio';

interface VPage { name: string; shapes: string; connects?: string; w?: number; h?: number; bg?: boolean; back?: string; id?: string; rels?: Record<string, string>; sheet?: string }
function vsdx(pages: VPage[], masters: { id: string; name: string; shape: string }[] = [], media: Record<string, Uint8Array> = {}): Uint8Array {
  const z: Record<string, Uint8Array> = {};
  const NS = 'xmlns="http://schemas.microsoft.com/office/visio/2012/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const RNS = 'xmlns="http://schemas.openxmlformats.org/package/2006/relationships"';
  z['visio/document.xml'] = strToU8(`<?xml version="1.0"?><VisioDocument ${NS}/>`);
  z['visio/pages/pages.xml'] = strToU8(`<?xml version="1.0"?><Pages ${NS}>${pages.map((p, i) => `<Page ID="${p.id ?? i}" NameU="${p.name}"${p.bg ? ' Background="1"' : ''}${p.back ? ` BackPage="${p.back}"` : ''}><PageSheet>${p.w ? C('PageWidth', p.w) : ''}${p.h ? C('PageHeight', p.h) : ''}${p.sheet ?? ''}</PageSheet><Rel r:id="rId${i + 1}"/></Page>`).join('')}</Pages>`);
  z['visio/pages/_rels/pages.xml.rels'] = strToU8(`<?xml version="1.0"?><Relationships ${RNS}>${pages.map((_p, i) => `<Relationship Id="rId${i + 1}" Type="x" Target="page${i + 1}.xml"/>`).join('')}</Relationships>`);
  pages.forEach((p, i) => {
    z[`visio/pages/page${i + 1}.xml`] = strToU8(`<?xml version="1.0"?><PageContents ${NS}><Shapes>${p.shapes}</Shapes>${p.connects ? `<Connects>${p.connects}</Connects>` : ''}</PageContents>`);
    if (p.rels) z[`visio/pages/_rels/page${i + 1}.xml.rels`] = strToU8(`<?xml version="1.0"?><Relationships ${RNS}>${Object.entries(p.rels).map(([id, t]) => `<Relationship Id="${id}" Type="x" Target="${t}"/>`).join('')}</Relationships>`);
  });
  if (masters.length) {
    z['visio/masters/masters.xml'] = strToU8(`<?xml version="1.0"?><Masters ${NS}>${masters.map((m, i) => `<Master ID="${m.id}" NameU="${m.name}"><Rel r:id="rId${i + 1}"/></Master>`).join('')}</Masters>`);
    z['visio/masters/_rels/masters.xml.rels'] = strToU8(`<?xml version="1.0"?><Relationships ${RNS}>${masters.map((_m, i) => `<Relationship Id="rId${i + 1}" Type="x" Target="master${i + 1}.xml"/>`).join('')}</Relationships>`);
    masters.forEach((m, i) => { z[`visio/masters/master${i + 1}.xml`] = strToU8(`<?xml version="1.0"?><MasterContents ${NS}><Shapes>${m.shape}</Shapes></MasterContents>`); });
  }
  Object.assign(z, media);
  return zipSync(z);
}
const C = (n: string, v: string | number) => `<Cell N="${n}" V="${v}"/>`;
const shape = (id: number, x: number, y: number, w: number, h: number, extra = '') =>
  `<Shape ID="${id}" Type="Shape">${C('PinX', x)}${C('PinY', y)}${C('Width', w)}${C('Height', h)}${C('LocPinX', w / 2)}${C('LocPinY', h / 2)}${extra}</Shape>`;
const fill = (c: string | number) => C('FillForegnd', c) + C('FillPattern', 1);
const withText = (s: string, t: string) => s.replace(/<\/Shape>$/, `<Text>${t}</Text></Shape>`);
const row = (t: string, ix: number, x: number, y: number) => `<Row T="${t}" IX="${ix}">${C('X', x)}${C('Y', y)}</Row>`;
const one = (shapes: string, more: Partial<VPage> = {}, masters: { id: string; name: string; shape: string }[] = []) => readVsdx(vsdx([{ name: 'P', w: 11, h: 8.5, shapes, ...more }], masters))[0];

describe('Visio: turned and mirrored', () => {
  it('a shape turned a quarter comes in standing (PT-109)', () => {
    const b = one(withText(shape(1, 4, 4, 3, 1, fill('#00FF00') + C('Angle', Math.PI / 2)), 'Tall')).page.boxes[0];
    expect([b.x, b.y, b.w, b.h].map(Math.round)).toEqual([288, 324, 72, 216]);
  });
  it('a group mirrored or turned moves its shapes with it (PT-110)', () => {
    const kidsXml = withText(shape(11, 0.5, 1, 0.8, 0.8, fill('#FF0000')), 'Left') + withText(shape(12, 3.5, 1, 0.8, 0.8, fill('#0000FF')), 'Right');
    const grp = (extra: string) => `<Shape ID="1" Type="Group">${C('PinX', 5)}${C('PinY', 4)}${C('Width', 4)}${C('Height', 2)}${C('LocPinX', 2)}${C('LocPinY', 1)}${extra}<Shapes>${kidsXml}</Shapes></Shape>`;
    const at = (extra: string) => Object.fromEntries(one(grp(extra)).page.boxes.map(b => [b.text, [Math.round(b.x), Math.round(b.y)]]));
    expect(at('')).toEqual({ Left: [252, 324], Right: [468, 324] });
    expect(at(C('FlipX', 1))).toEqual({ Left: [468, 324], Right: [252, 324] });
    expect(at(C('Angle', Math.PI))).toEqual({ Left: [468, 324], Right: [252, 324] });
    expect(at(C('Angle', Math.PI / 2))).toEqual({ Left: [360, 432], Right: [360, 216] });
  });
  it('another angle is said', () => {
    one(shape(1, 4, 4, 3, 1, fill('#00FF00') + C('Angle', 0.3)));
    expect(visioNotes.join(' ')).toMatch(/turned/);
  });
});

it('Visio: a master group\'s shapes take their own master shape\'s cells (PT-111)', () => {
  const mshape = `<Shape ID="1" Type="Group">${C('PinX', 1)}${C('PinY', 1.5)}${C('Width', 2)}${C('Height', 3)}${C('LocPinX', 1)}${C('LocPinY', 1.5)}<Text>Rack title</Text><Shapes>` +
    shape(2, 1, 2.75, 2, 0.5, fill('#333333')) + shape(3, 1, 1, 1.5, 1.5, fill('#CCCCCC')) + '</Shapes></Shape>';
  const inst = `<Shape ID="5" Type="Group" Master="7">${C('PinX', 4)}${C('PinY', 4)}${C('Width', 2)}${C('Height', 3)}${C('LocPinX', 1)}${C('LocPinY', 1.5)}<Shapes><Shape ID="6" MasterShape="2"/><Shape ID="8" MasterShape="3"/></Shapes></Shape>`;
  const pg = one(inst, {}, [{ id: '7', name: 'Rack', shape: mshape }]);
  expect(pg.page.boxes.map(b => [b.w, b.h, b.fill, Math.round(b.y), b.text])).toEqual([[144, 36, '#333333', 234, ''], [108, 108, '#CCCCCC', 360, '']]);
});

describe('Visio: connectors', () => {
  const box = (id: number, x: number, y: number, t: string) => withText(shape(id, x, y, 1, 0.6, fill('#FFFFFF')), t);
  const conn = (id: number, bx: number, by: number, ex: number, ey: number, extra = '') => `<Shape ID="${id}" Type="Shape">${C('BeginX', bx)}${C('BeginY', by)}${C('EndX', ex)}${C('EndY', ey)}${C('PinX', (bx + ex) / 2)}${C('PinY', (by + ey) / 2)}${C('Width', Math.hypot(ex - bx, ey - by))}${C('Height', 0)}${extra}</Shape>`;
  const geo = `<Section N="Geometry" IX="0">${row('MoveTo', 1, 0, 0)}${row('LineTo', 2, 3.5, 0)}${row('LineTo', 3, 3.5, -2.7)}</Section>`;
  const pg = one(box(1, 2, 6, 'A') + box(2, 6, 3, 'B') + box(3, 9, 6, 'C') +
    conn(10, 2.5, 6, 6, 3.3, C('EndArrow', 4) + geo) + conn(11, 2.5, 6.2, 8.5, 6.2, C('EndArrow', 4)) +
    conn(12, 6, 2.7, 9, 5.7, C('LinePattern', 0)) + conn(13, 1, 1, 4, 1, C('LinePattern', 2) + C('LineColor', '#FF0000')), {
    connects: '<Connect FromSheet="10" FromCell="BeginX" ToSheet="1"/><Connect FromSheet="10" FromCell="EndX" ToSheet="2"/><Connect FromSheet="11" FromCell="BeginX" ToSheet="1"/>' +
      '<Connect FromSheet="12" FromCell="BeginX" ToSheet="2"/><Connect FromSheet="12" FromCell="EndX" ToSheet="3"/>',
  });
  const nm = (id: string) => pg.page.boxes.find(b => b.id === id)?.text;
  it('one with bends comes in as a right-angle line (PT-112)', () => {
    expect(pg.page.links.find(l => nm(l.a) === 'A' && nm(l.b) === 'B')?.curve).toBe('elbow');
  });
  it('one with no line is not drawn (PT-113)', () => {
    expect(pg.page.links.some(l => nm(l.a) === 'B')).toBe(false);
  });
  it('a free dashed line stays dashed; one glued at one end joins the box its other end is on (PT-114)', () => {
    expect(pg.page.ink).toHaveLength(1);
    expect(pg.page.ink[0]).toMatchObject({ col: '#FF0000', dash: 'dash' });
    expect(pg.page.links.some(l => nm(l.a) === 'A' && nm(l.b) === 'C')).toBe(true);
  });
});

it('Visio: flowchart masters keep their shapes (PT-115)', () => {
  const m = (id: string, name: string) => ({ id, name, shape: shape(1, 0.75, 0.5, 1.5, 1) });
  const inst = (id: number, master: string, x: number, t: string) => `<Shape ID="${id}" Type="Shape" Master="${master}">${C('PinX', x)}${C('PinY', 4)}<Text>${t}</Text></Shape>`;
  const pg = one(inst(1, '1', 2, 'Is it on?') + inst(2, '2', 5, 'Read input') + inst(3, '3', 8, 'Start'), {}, [m('1', 'Decision'), m('2', 'Data'), m('3', 'Start/End')]);
  expect(pg.page.boxes.map(b => b.shape)).toEqual(['diamond', 'slant', 'circle']);
});

it('Visio: colours given as palette indexes (PT-116)', () => {
  const pg = one(shape(1, 2, 4, 1, 1, fill(2) + C('LineColor', 4)) + shape(2, 5, 4, 1, 1, fill(0) + C('LineColor', 1)));
  expect(pg.page.boxes.map(b => [b.fill, b.color])).toEqual([['#FF0000', '#0000FF'], ['#000000', '#FFFFFF']]);
});

it('Visio: a page part with another name keeps its pictures (PT-117)', () => {
  const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='), c => c.charCodeAt(0));
  const base = vsdx([{ name: 'P', w: 11, h: 8.5, shapes: `<Shape ID="1" Type="Foreign">${C('PinX', 2)}${C('PinY', 4)}${C('Width', 1)}${C('Height', 1)}${C('LocPinX', 0.5)}${C('LocPinY', 0.5)}<ForeignData ForeignType="Bitmap"><Rel r:id="r1"/></ForeignData></Shape>`, rels: { r1: '../media/image1.png' } }], [], { 'visio/media/image1.png': png });
  const out: Record<string, Uint8Array> = {};
  for (const [k, v] of Object.entries(unzipSync(base))) {
    if (k === 'visio/pages/page1.xml') out['visio/pages/network.xml'] = v;
    else if (k === 'visio/pages/_rels/page1.xml.rels') out['visio/pages/_rels/network.xml.rels'] = v;
    else if (k === 'visio/pages/_rels/pages.xml.rels') out[k] = strToU8(strFromU8(v).replace('page1.xml', 'network.xml'));
    else out[k] = v;
  }
  const pg = readVsdx(zipSync(out))[0];
  expect([pg.page.pics.length, pg.skipped]).toEqual([1, 0]);
});

it('Visio: shapes only on a hidden layer are left out (PT-118)', () => {
  const pg = one(withText(shape(1, 2, 4, 1, 1, fill('#FFFFFF') + C('LayerMember', '0')), 'Hidden') + withText(shape(2, 5, 4, 1, 1, fill('#FFFFFF') + C('LayerMember', '1')), 'Shown'),
    { sheet: `<Section N="Layer"><Row IX="0">${C('Name', 'Draft')}${C('Visible', 0)}${C('Print', 0)}</Row><Row IX="1">${C('Name', 'Main')}${C('Visible', 1)}${C('Print', 1)}</Row></Section>` });
  expect(pg.page.boxes.map(b => b.text)).toEqual(['Shown']);
  expect(visioNotes.join(' ')).toMatch(/hidden layer/);
});

it('Visio: words on their own are centred in their shape (PT-119)', () => {
  const t = one(withText(shape(1, 5, 4, 4, 1, C('LinePattern', 0) + C('FillPattern', 0) + `<Section N="Character"><Row IX="0">${C('Size', 0.1666667)}</Row></Section>`), 'Title')).page.texts[0];
  expect(t.x).toBeGreaterThan(330);
  expect(t.x).toBeLessThan(360);
  expect(t.y).toBeCloseTo(324 + 12 * 0.35, 0);   /* the shape's middle is 324 pt down; the baseline a little under it */
});

it('Visio: a background lines up by the bottom of a taller page (PT-126)', () => {
  const pages = readVsdx(vsdx([
    { id: '7', name: 'Back', bg: true, w: 11, h: 8.5, shapes: withText(shape(1, 4, 1, 3, 0.5, fill('#DDDDDD')), 'Title block') },
    { id: '8', name: 'Front', back: '7', w: 8.5, h: 11, shapes: withText(shape(2, 4, 6, 1, 1, fill('#FFFFFF')), 'Content') },
  ]));
  const fr = pages.find(p => p.name === 'Front')!;
  expect(Object.fromEntries(fr.page.boxes.map(b => [b.text, Math.round(b.y)]))).toEqual({ 'Title block': 720, Content: 360 });
});

it('Visio: a scaled drawing comes in at its paper size (PT-127)', () => {
  const pg = one(withText(shape(1, 660, 510, 240, 120, fill('#EEEEEE')), 'Room'), { w: 1320, h: 1020, sheet: C('PageScale', 1) + C('DrawingScale', 120) });
  const b = pg.page.boxes[0];
  expect([pg.w, pg.h, b.x, b.y, b.w, b.h].map(Math.round)).toEqual([792, 612, 396, 306, 144, 72]);
});

it('Visio: geometry that is not a rectangle comes in as its outline (PT-132)', () => {
  const bracket = shape(1, 2, 4, 0.5, 2, C('LineColor', '#000000') + `<Section N="Geometry" IX="0">${C('NoFill', 1)}${row('MoveTo', 1, 0.5, 0)}${row('LineTo', 2, 0, 0)}${row('LineTo', 3, 0, 2)}${row('LineTo', 4, 0.5, 2)}</Section>`);
  const tri = shape(2, 6, 4, 2, 2, fill('#FF0000') + `<Section N="Geometry" IX="0">${row('MoveTo', 1, 0, 0)}${row('LineTo', 2, 2, 0)}${row('LineTo', 3, 1, 2)}${row('LineTo', 4, 0, 0)}</Section>`);
  const rect = shape(3, 9, 4, 1, 1, fill('#00FF00') + `<Section N="Geometry" IX="0">${row('MoveTo', 1, 0, 0)}${row('LineTo', 2, 1, 0)}${row('LineTo', 3, 1, 1)}${row('LineTo', 4, 0, 1)}${row('LineTo', 5, 0, 0)}</Section>`);
  const pg = one(bracket + tri + rect);
  expect(pg.page.boxes.map(b => b.fill)).toEqual(['#00FF00']);
  expect(pg.page.ink.map(k => [k.pts.length, k.fill])).toEqual([[4, undefined], [4, '#FF0000']]);
  expect(pg.page.ink[0].pts.map(q => [Math.round(q[0]), Math.round(q[1])])).toEqual([[162, 396], [126, 396], [126, 252], [162, 252]]);
});

describe('Visio: what is changed or left out is said', () => {
  it('a tiny shape with no fill and no words is left out, and that is said', () => {
    const pg = one(shape(1, 2, 2, 0.1, 0.1) + withText(shape(2, 5, 5, 2, 1, fill('#00FF00')), 'Kept'));
    expect(pg.page.boxes.map(b => b.text)).toEqual(['Kept']);
    expect(visioNotes.join(' ')).toMatch(/1 tiny shape with no fill and no words, left out/);
  });
  it('text over 48 pt is shown at 48 pt, and that is said', () => {
    const size = (pt: number) => `<Section N="Character"><Row IX="0">${C('Size', pt / 72)}</Row></Section>`;
    const pg = one(withText(shape(1, 3, 3, 3, 1, fill('#00FF00') + size(96)), 'Huge') + withText(shape(2, 7, 3, 3, 1, fill('#00FF00') + size(24)), 'Fine'));
    expect(pg.page.boxes.map(b => b.fs)).toEqual([48, 24]);
    expect(visioNotes.join(' ')).toMatch(/1 text larger than 48 pt, shown at 48 pt/);
    one(withText(shape(1, 3, 3, 3, 1, fill('#00FF00') + size(24)), 'Fine'));
    expect(visioNotes.join(' ')).not.toMatch(/48 pt|tiny/);
  });
});

describe('Visio: sizes measured as they print (review)', () => {
  const size = (pt: number) => `<Section N="Character"><Row IX="0">${C('Size', pt / 72)}</Row></Section>`;
  const line = (id: number, extra = '') => `<Shape ID="${id}" Type="Shape">${C('BeginX', 1)}${C('BeginY', 1)}${C('EndX', 5)}${C('EndY', 1)}${C('PinX', 3)}${C('PinY', 1)}${C('Width', 4)}${C('Height', 0)}${extra}</Shape>`;
  it('on a scaled drawing a shape is tiny by its size on the paper, not in drawing units', () => {
    /* 1 in = 10 ft: 0.1 ft square is 0.01 in on paper (tiny); 1 ft square is 0.1 in (still tiny); 24 ft is 2.4 in */
    const pg = one(shape(1, 50, 50, 1, 1) + withText(shape(2, 200, 200, 24, 12, fill('#00FF00')), 'Kept'), { w: 1320, h: 1020, sheet: C('PageScale', 1) + C('DrawingScale', 120) });
    expect(pg.page.boxes.map(b => b.text)).toEqual(['Kept']);
    expect(visioNotes.join(' ')).toMatch(/1 tiny shape/);
  });
  it('a free line keeps the size of its words, and words over 48 pt on it are said', () => {
    const pg = one(withText(line(1, size(20)), 'Uplink') + withText(line(2, size(96)), 'Huge'));
    expect(pg.page.texts.map(x => [x.text, x.size])).toEqual([['Uplink', 20], ['Huge', 48]]);
    expect(visioNotes.join(' ')).toMatch(/1 text larger than 48 pt, shown at 48 pt/);
  });
});
