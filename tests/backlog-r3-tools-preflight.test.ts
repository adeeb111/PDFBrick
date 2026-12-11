import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName } from 'pdf-lib';
import { drawnOf } from '../src/inspect/preflight';

describe('Preflight colours', () => {
  it('a form drawn twice under different colour spaces is looked at for each (T1-19)', async () => {
    const d = await PDFDocument.create();
    const p = d.addPage([200, 200]);
    const form = d.context.register(d.context.stream('0.2 0.3 0.4 0.1 sc 0 0 10 10 re f', { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 20, 20] }));
    p.node.set(PDFName.of('Resources'), d.context.obj({ XObject: { F0: form } }));
    p.node.set(PDFName.of('Contents'), d.context.register(d.context.stream('/DeviceGray cs /F0 Do /DeviceCMYK cs /F0 Do')));
    const drawn = await drawnOf(await PDFDocument.load(await d.save()));
    expect([...drawn.cmyk]).toEqual([1]);
  });
});
