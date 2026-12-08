// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { deflateSync, strToU8 } from 'fflate';
import { readDrawio, mxfileOf, readExcalidraw, readSvgShapes, pathPoints, isDrawio } from '../src/formats/diagrams';
import { textToHtml, rtfToHtml } from '../src/formats/documents';
import { isMore } from '../src/formats/open-more';

const model = `<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
  <mxCell id="a" value="Router &lt;b&gt;A&lt;/b&gt;" style="rounded=1;fillColor=#dae8fc;strokeColor=#6c8ebf;" vertex="1" parent="1"><mxGeometry x="100" y="100" width="120" height="60" as="geometry"/></mxCell>
  <mxCell id="b" value="Switch" style="ellipse;" vertex="1" parent="1"><mxGeometry x="400" y="100" width="80" height="80" as="geometry"/></mxCell>
  <mxCell id="g" value="Site" style="swimlane;" vertex="1" parent="1"><mxGeometry x="600" y="300" width="200" height="200" as="geometry"/></mxCell>
  <mxCell id="c" value="Inside" style="rhombus;" vertex="1" parent="g"><mxGeometry x="20" y="40" width="60" height="60" as="geometry"/></mxCell>
  <mxCell id="e1" style="edgeStyle=orthogonalEdgeStyle;dashed=1;endArrow=classic;" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>
  <mxCell id="l1" value="10G" style="edgeLabel;" vertex="1" connectable="0" parent="e1"><mxGeometry x="-0.1" relative="1" as="geometry"/></mxCell>
  <mxCell id="t" value="Note" style="text;html=1;" vertex="1" parent="1"><mxGeometry x="100" y="300" width="60" height="20" as="geometry"/></mxCell>
</root></mxGraphModel>`;
const packed = btoa(String.fromCharCode(...deflateSync(strToU8(encodeURIComponent(model)), { level: 9 })));

describe('draw.io', () => {
  it('reads a plain diagram: shapes, a container with a shape inside, a labelled elbow line, text', () => {
    const [pg] = readDrawio(`<mxfile><diagram name="Network">${model}</diagram></mxfile>`);
    expect(pg.name).toBe('Network');
    expect(pg.page.boxes.map(b => [b.text, b.shape])).toEqual([['Router A', 'box'], ['Switch', 'circle'], ['Site', 'box'], ['Inside', 'diamond']]);
    const inside = pg.page.boxes[3], site = pg.page.boxes[2];
    expect(inside.x - site.x).toBe(-50);
    expect(pg.page.boxes[0].fill).toBe('#DAE8FC');
    expect(pg.page.links).toHaveLength(1);
    expect(pg.page.links[0]).toMatchObject({ label: '10G', dash: 'dash', arrow: 'to', curve: 'elbow' });
    expect(pg.page.texts[0].text).toBe('Note');
    expect(Math.min(...pg.page.boxes.map(b => b.x - b.w / 2))).toBe(40);
  });
  it('reads a compressed diagram and finds it in a .drawio.svg and a plain .xml', () => {
    expect(readDrawio(`<mxfile><diagram name="P1">${packed}</diagram></mxfile>`)[0].page.boxes).toHaveLength(4);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" content="&lt;mxfile&gt;&lt;diagram name=&quot;S&quot;&gt;${packed}&lt;/diagram&gt;&lt;/mxfile&gt;"><rect/></svg>`;
    expect(readDrawio(mxfileOf(strToU8(svg))!)[0].name).toBe('S');
    expect(isDrawio('net.xml', strToU8('<mxfile><diagram/></mxfile>'))).toBe(true);
    expect(isMore('net.xml', strToU8('<mxfile></mxfile>'))).toBe(true);
    expect(isMore('data.xml', strToU8('<root/>'))).toBe(false);
  });
});

describe('Excalidraw and SVG', () => {
  it('reads an Excalidraw scene with a bound arrow and text in a box', () => {
    const els = [{ id: 'r', type: 'rectangle', x: 0, y: 0, width: 100, height: 50, strokeColor: '#1e1e1e', backgroundColor: 'transparent' }, { id: 'tx', type: 'text', x: 10, y: 10, width: 50, height: 20, text: 'Start', containerId: 'r' }, { id: 'e', type: 'ellipse', x: 300, y: 0, width: 80, height: 80 }, { id: 'ar', type: 'arrow', x: 100, y: 25, width: 200, height: 0, points: [[0, 0], [200, 0]], startBinding: { elementId: 'r' }, endBinding: { elementId: 'e' }, endArrowhead: 'arrow' }];
    const [pg] = readExcalidraw(JSON.stringify({ type: 'excalidraw', elements: els }));
    expect(pg.page.boxes.map(b => b.text)).toEqual(['Start', '']);
    expect(pg.page.links[0].arrow).toBe('to');
  });
  it('reads SVG shapes, a moved group and a path', () => {
    const [pg] = readSvgShapes('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect x="10" y="10" width="50" height="30" fill="#ff0000"/><g transform="translate(100,0)"><circle cx="20" cy="20" r="10"/></g><path d="M0 50 L50 50 Q75 25 100 50 Z" stroke="#000"/><text x="5" y="90">Hi</text><g transform="rotate(10)"><rect width="5" height="5"/></g></svg>');
    expect(pg.page.boxes.map(b => b.shape)).toEqual(['box', 'circle']);
    expect(pg.page.boxes[0].fill).toBe('#FF0000');
    /* the path, and the box turned by 10 degrees as an outline */
    expect(pg.page.ink).toHaveLength(2);
    expect(pg.page.texts[0].text).toBe('Hi');
    expect(pg.skipped).toBe(0);
    expect(pathPoints('M0 0 h10 v10 z')).toEqual([[0, 0], [10, 0], [10, 10], [0, 0]]);
  });
});

describe('text and RTF', () => {
  it('keeps a config file line for line', () => {
    const h = textToHtml('router bgp 65000\n  neighbor 10.0.0.1 <x>\n', 'r1.cfg');
    expect(h).toContain('<pre data-code="1"');
    expect(h).toContain('  neighbor 10.0.0.1 &lt;x&gt;');
  });
  it('reads RTF paragraphs, bold, italic and escapes', () => {
    const h = rtfToHtml('{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}\\f0 Hello \\b bold\\b0  and \\i it\\i0 .\\par Caf\\\'e9 \\u8364? done\\par}');
    expect(h).toBe('<p>Hello <b>bold</b> and <i>it</i>.</p><p>Café € done</p>');
  });
});
