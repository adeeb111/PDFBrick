// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { readMesh, render, bounds, DEFAULT_VIEW } from '../src/formats/mesh';
import { readDxf } from '../src/formats/dxf';
import { readDicom, dicomPixels } from '../src/formats/dicom';
import { notebookToHtml } from '../src/formats/notebook';
import { readMessage, splitMbox, mailHtml, mailRows } from '../src/formats/mail';
import { readParquet } from '../src/formats/parquet';

const F = (n: string) => new Uint8Array(fs.readFileSync(`tests/fixtures/medium/${n}`));

describe('3D models', () => {
  it('reads ASCII and binary STL, OBJ and GLB to the same kind of mesh', () => {
    for (const n of ['cube.stl', 'cube-bin.stl', 'cube.glb']) {
      const m = readMesh(n, F(n));
      expect(m.tri.length / 3).toBe(12);
      expect(bounds(m).size).toEqual([1, 1, 1]);
    }
    const t = readMesh('tetra.obj', F('tetra.obj'));
    expect(t.tri.length / 3).toBe(4);
    expect(() => readMesh('x.obj', new TextEncoder().encode('v 0 0 0\nf 1 2 3\n'))).toThrow(/vertex that is not there/);
  });
  it('draws the model into pixels, centred, with shading', () => {
    const px = render(readMesh('cube.stl', F('cube.stl')), 80, 80, DEFAULT_VIEW);
    let filled = 0; const shades = new Set<number>();
    for (let i = 0; i < 80 * 80; i++) if (px[i * 4 + 3]) { filled++; shades.add(px[i * 4 + 2]); }
    expect(filled).toBeGreaterThan(80 * 80 * 0.15);
    expect(px[(40 * 80 + 40) * 4 + 3]).toBe(255);          // the middle is the cube
    expect(px[3]).toBe(0);                                 // the corner is not
    expect(shades.size).toBeGreaterThanOrEqual(3);         // three faces seen, three shades
  });
});

describe('DXF', () => {
  it('turns lines, a closed polyline, circle, arc and texts into a fitted page', () => {
    const d = readDxf(new TextDecoder().decode(F('plan.dxf')));
    expect(d.counts).toMatchObject({ LINE: 1, LWPOLYLINE: 1, CIRCLE: 1, ARC: 1, TEXT: 1, MTEXT: 1 });
    expect(d.page.ink).toHaveLength(4);
    expect(d.page.ink.every(k => k.straight)).toBe(true);
    const rect = d.page.ink[1].pts; expect(rect).toHaveLength(5); expect(rect[0].slice(0, 2)).toEqual(rect[4].slice(0, 2));
    expect(d.page.texts.map(t => t.text)).toEqual(['Meeting room', 'Scale 1:50\nDrawn by A. Planner']);
    for (const k of d.page.ink) for (const [x, y] of k.pts) { expect(x).toBeGreaterThanOrEqual(35); expect(x).toBeLessThanOrEqual(842 - 35); expect(y).toBeGreaterThanOrEqual(35); expect(y).toBeLessThanOrEqual(595 - 35); }
    // y goes up in DXF: the text near the top of the plan sits near the top of the page
    expect(d.page.texts[0].y).toBeLessThan(d.page.texts[1].y);
    expect(d.layers).toEqual(['DOORS', 'FIXTURES', 'TEXT', 'WALLS']);
    expect(() => readDxf('AC1032 binary')).toThrow();
  });
});

describe('DICOM', () => {
  it('reads the fields, marks the patient ones, and windows the picture', () => {
    const d = readDicom(F('gradient.dcm'));
    const tag = (name: string) => d.tags.find(t => t.name === name);
    expect(tag('Modality')?.value).toBe('OT');
    expect(tag('Rows')?.value).toBe('48');
    expect(tag('Patient name')?.patient).toBe(true);
    expect(tag('Study description')?.patient).toBe(false);
    expect(d.image).toMatchObject({ w: 64, h: 48, bits: 16, center: 2048, width: 4096 });
    const px = dicomPixels(d.image!);
    expect(px[0]).toBe(0);                                         // top left is 0 of 4096: black
    const last = (48 * 64 - 1) * 4; expect(px[last]).toBeGreaterThan(200);  // bottom right is bright
    expect(() => readDicom(new Uint8Array(200))).toThrow(/not a DICOM/);
  });
});

describe('Jupyter', () => {
  it('lays out text, code, printed output, a picture and an error', async () => {
    const nb = await notebookToHtml(new TextDecoder().decode(F('latency.ipynb')), 'latency');
    expect(nb.title).toBe('Link latency');
    expect(nb).toMatchObject({ cells: 4, code: 3, pictures: 1, lang: 'python' });
    expect(nb.html).toContain('data-code="python"');
    expect(nb.html).toContain('12.433333333333332');
    expect(nb.html).toContain('src="data:image/png;base64,');
    expect(nb.html).toContain('ZeroDivisionError');
    expect(nb.html).not.toContain('\u001b');
  });
});

describe('Mail', () => {
  it('reads a message with HTML and an attachment, without its script', async () => {
    const m = await readMessage(F('note.eml'));
    expect(m.subject).toBe('Lab résumé and plan');
    expect(m.from).toBe('Alex Example <alex@example.com>');
    expect(m.attachments).toEqual([{ name: 'plan.txt', type: 'text/plain', size: 13 }]);
    const html = await mailHtml([m]);
    expect(html).toContain('<b>plan</b>');
    expect(html).not.toMatch(/script|alert/);
    expect(html).toContain('plan.txt (13 B)');
  });
  it('splits a mailbox, unescapes >From lines, and decodes quoted-printable', async () => {
    const { messages, total } = splitMbox(F('inbox.mbox'));
    expect(total).toBe(2);
    const list = await Promise.all(messages.map(readMessage));
    expect(list.map(m => m.subject)).toEqual(['First', 'Re: First']);
    expect(list[0].text).toContain('\nFrom the archive');
    expect(list[1].text).toContain('café');
    expect(mailRows(list)[1]).toEqual(['2026-11-02 14:30', 'Alex Example <alex@example.com>', 'Sam Sample <sam@example.org>', 'First', '']);
  });
});

describe('Parquet', () => {
  it('reads snappy and gzip files to the same rows', async () => {
    for (const n of ['routers.parquet', 'routers-gzip.parquet']) {
      const p = await readParquet(F(n));
      expect(p.total).toBe(4);
      expect(p.rows[0]).toEqual(['router', 'cpu', 'up', 'seen']);
      expect(p.rows[1]).toEqual(['PE1', '12.5', 'true', '2026-11-01']);
      expect(p.rows[4][0]).toBe('SAR-A');
    }
    await expect(readParquet(new Uint8Array(40))).rejects.toThrow(/not a Parquet/);
  });
});
