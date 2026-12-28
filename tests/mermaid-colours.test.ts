// The colours a Mermaid text gives its boxes, on a page in Draw and in what is exported from it; and Visual Notes' diagrams,
// laid out by the same code as every other drawing.
import { describe, it, expect } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { mermaidDrawing } from '../src/draw/mermaid';
import { toPrims } from '../src/draw/display';
import { sanitizePage, type DPage } from '../src/draw/model';
import { exportDrawio } from '../src/draw/features';
import { writeVsdx } from '../src/draw/visio-out';
import { parseNotes } from '../src/vnotes/parse';
import { drawNotes, DEFAULT_STYLE } from '../src/vnotes/render';

const TEXT = 'flowchart TD\nsubgraph G [Office]\nA[Laptop] --> B[Printer]\nend\nB --> C[Stop]\nclassDef bad fill:#8b0000,stroke:#400000,color:#ffffff\nclass C bad\nstyle A fill:navy\nstyle B color:#fefefe\nstyle G fill:#fff3e0,stroke:#ef6c00';
const page = () => mermaidDrawing(TEXT, 300, 300).page, box = (p: DPage, s: string) => p.boxes.find(b => b.text === s)!;
const inkOf = (p: DPage, s: string) => toPrims(p).flatMap(q => (q.t === 'text' && q.s === s ? [q.color] : []))[0];

describe('Mermaid colours on a page in Draw', () => {
  it('boxes have their fill, outline and words, and words that could not be read are not used', () => {
    const p = page();
    expect(box(p, 'Stop')).toMatchObject({ fill: '#8B0000', color: '#400000', tc: '#FFFFFF' });
    expect([box(p, 'Laptop').fill, inkOf(p, 'Laptop')]).toEqual(['#000080', '#FFFFFF']);
    expect(inkOf(p, 'Printer')).toBe('#16181D');
  });
  it('a filled group lies under its links, and stays so when the page is saved and read again', () => {
    const p = sanitizePage(JSON.parse(JSON.stringify(page())))!, l = toPrims(p), group = p.boxes.find(b => b.back)!;
    expect(group.fill).toBe('#FFF3E0'); expect(l.findIndex(q => q.id === group.id)).toBeLessThan(l.findIndex(q => q.t === 'poly')); expect(box(p, 'Stop').tc).toBe('#FFFFFF');
  });
  it('words go back to dark when the fill is made light by hand', () => { const p = page(); box(p, 'Stop').fill = '#FFFFFF'; expect(inkOf(p, 'Stop')).toBe('#16181D'); });
  it('a drawing without styles is as it was', () => { const p = mermaidDrawing('graph TD\nA --> B', 0, 0, '#123456').page; for (const b of p.boxes) { expect([b.color, b.fill, b.tc, b.back]).toEqual(['#123456', undefined, undefined, undefined]); } });
  it('draw.io and Visio files have the colours too', async () => {
    const o = { notes: true, drawing: true }; expect(exportDrawio(page(), o)).toContain('fontColor=#FFFFFF');
    const z = unzipSync(await writeVsdx(page(), o, { w: 600, h: 600 }, 'x')); expect(strFromU8(z['visio/pages/page1.xml'])).toMatch(/#8B0000[\s\S]*#FFFFFF/i);
  });
});

describe('Diagrams in Visual Notes', () => {
  const m = (s: string, z: number) => s.length * z * 0.47, words = { remember: '', tip: '', takeaway: '', warning: '', definition: '', page: '{n}/{all}' };
  const svg = (kind: string, src: string) => drawNotes(parseNotes(`# T\n## S\n\`\`\`${kind}\n${src}\n\`\`\``), DEFAULT_STYLE, words, m).map(d => d.svg).join('');
  it('simple arrows, Mermaid with colours and shapes, and a sequence are all drawn', () => {
    const a = svg('flow', 'Sign in --> Check the name\nCheck the name -- yes --> Home'); for (const s of ['Sign in', 'Check the name', 'yes', 'Home']) expect(a).toContain(`>${s}</text>`);
    expect(svg('mermaid', 'flowchart LR\na[One] --> b{Two}\nstyle a fill:#2e7d32')).toContain('fill="#2E7D32"');
    const s = svg('mermaid', 'sequenceDiagram\nPhone->>PC: Here is a photo\nPC-->>Phone: Got it'); for (const w of ['Phone', 'PC', 'Here is a photo', 'Got it']) expect(s).toContain(`>${w}</text>`);
  });
  it('the same notes give the same picture, and nothing to draw is no fault', () => { const t = 'A --> B --> C'; expect(svg('flow', t)).toBe(svg('flow', t)); expect(svg('flow', '')).not.toContain('NaN'); expect(svg('mermaid', 'pie\n"a": 1')).not.toContain('NaN'); });
});
