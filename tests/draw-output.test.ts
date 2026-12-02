// @vitest-environment happy-dom
// Draw's output, 0.7.1 test findings: cropped pages, pen strokes in the PDF, box text measured in the PDF's font, line
// labels kept clear, a page of 5,000 shapes, and .svg files that open.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFArray, PDFRef, PDFRawStream, PDFName, decodePDFRawStream } from 'pdf-lib';
import { displayMatrix, saveDrawingsOp } from '../src/draw/pdf';
import { toPrims, textWidth } from '../src/draw/display';
import { emptyPage, type DPage } from '../src/draw/model';
import { exportSvg, pasteClip } from '../src/draw/features';
import { NET_KIT } from '../src/draw/netkit-data';
import { kitClip } from '../src/draw/netkit';

const box = (id: string, x: number, y: number, text = id, w = 80) => ({ id, text, shape: 'box' as const, x, y, w, h: 40 });

async function contents(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes), c = doc.getPage(0).node.get(PDFName.of('Contents'));
  const refs = c instanceof PDFArray ? c.asArray() : [c];
  return refs.map(r => { const s = doc.context.lookup(r as PDFRef); return s instanceof PDFRawStream ? new TextDecoder('latin1').decode(decodePDFRawStream(s).decode()) : ''; }).join('\n');
}

describe('a drawing on a cropped page (PT-108)', () => {
  it('lands where it was drawn: displayed space starts at the crop box', async () => {
    const d = await PDFDocument.create(), p = d.addPage([612, 792]);
    p.setCropBox(100, 100, 300, 400);
    expect(displayMatrix(p)).toEqual([1, 0, 0, -1, 100, 500]);
    p.setRotation({ type: 'degrees', angle: 90 } as never);
    expect(displayMatrix(p)).toEqual([0, 1, 1, 0, 100, 100]);
  });
});

it('a pen stroke is drawn in the PDF with the curves the screen shows (PT-124)', async () => {
  const p: DPage = { ...emptyPage(), ink: [{ id: 'K', col: '#FF0000', kind: 'pen', pts: [[10, 10, 3], [50, 60, 3], [90, 20, 3], [130, 70, 3], [170, 10, 3]] }] };
  const d = await PDFDocument.create(); d.addPage([200, 100]);
  const ops = await contents(await saveDrawingsOp(new Map([[0, p]]), 'flatten').run(await d.save()));
  expect(ops.match(/ c\n/g)?.length).toBe(3);
});

describe('words in a box (PT-125)', () => {
  const lines = (b: ReturnType<typeof box>) => toPrims({ ...emptyPage(), boxes: [{ ...b, h: 200 }] }).filter(p => p.t === 'text').map(p => (p as { s: string }).s);
  it('wrap by the width of the PDF font, inside the outline', () => {
    const ls = lines(box('A', 100, 100, 'WWW MMM WWW MMM', 90));
    for (const l of ls) expect(textWidth(l, 11, true)).toBeLessThanOrEqual(80);
  });
  it('a word longer than the box is broken', () => {
    const ls = lines(box('A', 100, 100, 'GigabitEthernet0/0/0/1', 100));
    expect(ls.length).toBeGreaterThan(1);
    expect(ls.join('')).toBe('GigabitEthernet0/0/0/1');
    for (const l of ls) expect(textWidth(l, 11, true)).toBeLessThanOrEqual(90);
  });
});

it('network kit line labels stay clear of the devices and of each other (PT-357)', () => {
  for (const [W, H] of [[612, 792], [792, 612]]) for (const id of ['Teleprotection', 'E1/T1 over MPLS']) {
    const piece = NET_KIT.find(k => k.id === id)!, p = emptyPage();
    pasteClip(p, kitClip(piece, W / 2, H * 0.42, W - 40, H * 0.7), 0, 0);
    const labels = toPrims(p).filter(q => q.t === 'text' && p.links.some(l => l.id === q.id)) as { s: string; x: number; y: number; anchor: string }[];
    const rects = labels.map(t => { const w = textWidth(t.s, 10, false), x1 = t.anchor === 'middle' ? t.x - w / 2 : t.x; return { x1, x2: x1 + w, y1: t.y - 8, y2: t.y + 2 }; });
    for (const r of rects) for (const b of p.boxes) {
      const ox = Math.min(r.x2, b.x + b.w / 2) - Math.max(r.x1, b.x - b.w / 2), oy = Math.min(r.y2, b.y + b.h / 2) - Math.max(r.y1, b.y - b.h / 2);
      expect(ox > 1 && oy > 1, `${id} ${W}x${H}: a label over ${b.text}`).toBe(false);
    }
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i], b = rects[j];
      expect(Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1) > 1 && Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1) > 1).toBe(false);
    }
  }
});

it('a page of 5,000 shapes is drawn and exported quickly (PT-336)', () => {
  const p: DPage = emptyPage();
  for (let i = 0; i < 5000; i++) p.boxes.push({ ...box(`B${i}`, 60 + (i % 100) * 100, 60 + Math.floor(i / 100) * 70), text: `Router ${i}` });
  for (let i = 1; i < 5000; i++) p.links.push({ id: `L${i}`, a: `B${i - 1}`, b: `B${i}`, curve: i % 2 ? 'elbow' : '' });
  let t = performance.now(); toPrims(p); const draw = performance.now() - t;
  t = performance.now(); exportSvg(p, { notes: true, drawing: true }); const svg = performance.now() - t;
  expect(draw).toBeLessThan(3000);
  expect(svg).toBeLessThan(6000);
});

it('a page with text boxes is saved as an .svg that is well-formed XML (PT-149)', () => {
  const p: DPage = { ...emptyPage(), boxes: [box('A', 100, 100, 'Alpha\u0001 & <Beta>')],
    frames: [{ id: 'F', x: 50, y: 200, w: 200, h: 60, html: '<p style="font-size:12px">First line<br>second&nbsp;line</p><p><br></p>' }] };
  const svg = exportSvg(p, { notes: true, drawing: true })!;
  expect(svg).not.toMatch(/<br>|&nbsp;|\u0001/);
  expect(svg).toMatch(/<br\s*\/>/);
  expect(svg).toContain('First line');
});

it('Save as PNG: text boxes can be given as words, so no HTML is in the picture (PT-150)', () => {
  const p: DPage = { ...emptyPage(), frames: [{ id: 'F', x: 50, y: 200, w: 200, h: 60, html: '<p>First line</p>' }] };
  const svg = exportSvg(p, { notes: true, drawing: true }, new Map([['F', [{ t: 'run', id: 'F', x: 50, y: 212, s: 'First', size: 12, color: '#16181D', font: 'Noto Sans|400' }]]]))!;
  expect(svg).not.toContain('foreignObject');
  expect(svg).toContain('>First</text>');
});
