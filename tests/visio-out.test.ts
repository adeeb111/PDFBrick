// @vitest-environment happy-dom
/* A drawing saved for Visio says the same when it is read back: shapes, words, colours, and what is joined to what. */
import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';
import { writeVsdx } from '../src/draw/visio-out';
import { readVsdx } from '../src/draw/visio';
import { mermaidDrawing } from '../src/draw/mermaid';
import { emptyPage, uid } from '../src/draw/model';
import { LOGIN } from './mermaid-sequence.test';

const all = { notes: true, drawing: true }, out = process.env.VSDX_OUT;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
describe('a drawing as a Visio file', () => {
  it('a flowchart comes back with its shapes, words and links', async () => {
    const p = mermaidDrawing('graph TD\nA[Start & go] --> B{Is it "ready"?}\nB -->|yes| C[Done]\nB -.->|no| A', 300, 300).page, f = await writeVsdx(p, all, { w: 600, h: 600 }, 'Flow'); if (out) writeFileSync(`${out}/flow.vsdx`, f);
    const [r] = readVsdx(f); expect([Math.round(r.w), Math.round(r.h), r.skipped]).toEqual([600, 600, 0]);
    expect(r.page.boxes.map(b => b.text).sort()).toEqual(p.boxes.map(b => b.text).sort()); expect(r.page.boxes.find(b => /ready/.test(b.text))!.shape).toBe('diamond');
    for (const b of p.boxes) { const q = r.page.boxes.find(x => x.text === b.text)!; expect(Math.abs(q.x - b.x) + Math.abs(q.y - b.y) + Math.abs(q.w - b.w) + Math.abs(q.h - b.h)).toBeLessThan(0.1); expect(q.color).toBe(b.color); }
    const say = (g: typeof p) => g.links.map(l => `${g.boxes.find(b => b.id === l.a)!.text}>${g.boxes.find(b => b.id === l.b)!.text}:${l.label ?? ''}:${l.arrow}`).sort(); expect(say(r.page)).toEqual(say(p));
  });
  it('icons, tables, notes, pen lines, pictures and text go too', async () => {
    const p = emptyPage();
    p.boxes.push({ id: 'DB:1', text: 'Edge', shape: 'box', icon: 'server', x: 100, y: 100, w: 48, h: 48, color: '#1F5FD6' }, { id: 'DB:2', text: 'Core', shape: 'router', x: 300, y: 100, w: 90, h: 50, fill: '#EEF1F5' }, { id: 'DB:3', text: 'Cloud', shape: 'cloud', x: 300, y: 260, w: 120, h: 70 });
    p.links.push({ id: 'DL:1', a: 'DB:1', b: 'DB:2', label: '10G', arrow: 'both' }, { id: 'DL:2', a: 'DB:2', b: 'DB:3', curve: 'elbow', dash: 'dash' });
    p.tables.push({ id: 'TB:1', x: 60, y: 340, cols: [80, 80], rows: [['Port', 'Speed'], ['1/1', '10G']], header: true }); p.notes.push({ id: uid('DN:'), text: 'Check the SFP', x: 420, y: 60 }); p.texts.push({ id: 'DT:1', text: 'Lab <1>', x: 60, y: 40, size: 16, b: true });
    p.ink.push({ id: 'K:1', col: '#A6321F', kind: 'arrow', straight: true, pts: [[60, 460, 2], [160, 460, 2], [160, 480, 2]] }); p.pics.push({ id: 'DP:1', x: 420, y: 300, w: 60, h: 60, src: PNG }); p.frames.push({ id: 'TF:1', x: 300, y: 400, w: 200, h: 60, html: '<h2>Head</h2><ul><li>One</li></ul>' });
    const f = await writeVsdx(p, all, { w: 640, h: 520 }, 'Lab & more'); if (out) writeFileSync(`${out}/lab.vsdx`, f); const [r] = readVsdx(f), words = JSON.stringify(r.page);
    for (const s of ['Edge', 'Core', 'Cloud', 'Port', '1/1', 'Check the SFP', 'Lab <1>', 'Head']) expect(words, s).toContain(s);
    expect(r.page.pics).toHaveLength(1); /* (an icon comes back here as its lines, so its link is a line; Visio keeps it joined) */ expect(r.page.links).toHaveLength(1);
  });
  it('a sequence diagram keeps its messages', async () => { const p = mermaidDrawing(LOGIN, 450, 450).page, f = await writeVsdx(p, all, { w: 1000, h: 900 }, 'Sign in'); if (out) writeFileSync(`${out}/seq.vsdx`, f); expect(readVsdx(f)[0].page.links).toHaveLength(9); });
  it('each line is glued to a point of its own on the shapes it joins, where it is drawn', async () => {
    const p = mermaidDrawing(LOGIN, 450, 450).page, x = strFromU8(unzipSync(await writeVsdx(p, all, { w: 1000, h: 900 }, 'S'))['visio/pages/page1.xml']), d = new DOMParser().parseFromString(x, 'text/xml'), by = new Map([...d.querySelectorAll('Shape')].map(e => [e.getAttribute('ID'), e]));
    const V = (e: Element, k: string) => Number([...e.children].find(c => c.getAttribute('N') === k)!.getAttribute('V')), l = [...d.querySelectorAll('Connect')]; expect(l).toHaveLength(18); expect(new Set(l.map(c => `${c.getAttribute('ToSheet')} ${c.getAttribute('ToCell')}`)).size).toBe(18);
    for (const c of l) {
      const to = by.get(c.getAttribute('ToSheet'))!, i = Number(/^Connections\.X(\d+)$/.exec(c.getAttribute('ToCell')!)![1]), row = [...to.querySelectorAll('Section[N="Connection"] > Row')][i - 1], end = c.getAttribute('FromCell') === 'BeginX' ? 'Begin' : 'End', from = by.get(c.getAttribute('FromSheet'))!;
      expect(c.getAttribute('ToPart')).toBe(String(99 + i)); expect(V(to, 'PinX') - V(to, 'LocPinX') + V(row, 'X')).toBeCloseTo(V(from, `${end}X`), 4); expect(V(to, 'PinY') - V(to, 'LocPinY') + V(row, 'Y')).toBeCloseTo(V(from, `${end}Y`), 4);
    }
  });
  it('a name or a word cut in the middle of an emoji leaves a file that opens', async () => {
    const p = emptyPage(); p.boxes.push({ id: 'DB:1', text: 'a\ud83d b', shape: 'box', x: 50, y: 50, w: 60, h: 30, i: true }); const z = unzipSync(await writeVsdx(p, all, { w: 100, h: 100 }, `${'n'.repeat(30)}\u{1F600} & more`));
    for (const f of ['visio/pages/pages.xml', 'visio/pages/page1.xml', 'docProps/core.xml']) expect(() => new TextDecoder('utf-8', { fatal: true }).decode(z[f]), f).not.toThrow(); expect(strFromU8(z['visio/pages/pages.xml'])).toContain('\u{1F600}"');
  });
  it('an empty page is refused', async () => { await expect(writeVsdx(emptyPage(), all, { w: 1, h: 1 }, '')).rejects.toThrow(); });
});
