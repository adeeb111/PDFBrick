import { describe, it, expect } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { run } from '../src/tools/edit/fill-form';
import type { ToolContext } from '../src/tools/types';
import type { Field } from '../src/app/form';

describe('Fill in a form', () => {
  it('reaches a required field past the first 150 (T48-2)', async () => {
    const d = await PDFDocument.create();
    const p = d.addPage([612, 792]), form = d.getForm();
    for (let k = 0; k < 160; k++) { const f = form.createTextField(`q${k}`); f.addToPage(p, { x: 10 + (k % 10) * 55, y: 10 + Math.floor(k / 10) * 45, width: 50, height: 20 }); if (k === 159) f.enableRequired(); }
    let bytes = await d.save();
    const labels: string[][] = [];
    const ctx = {
      docId: 'a', toast: () => undefined,
      controller: { current: () => ({ bytes }), apply: async (_id: string, op: { run: (b: Uint8Array) => Promise<Uint8Array> }) => { bytes = await op.run(bytes); } },
      form: async (_t: string, ui: Field[]) => { labels.push(ui.map(f => ('label' in f ? String(f.label) : ''))); return Object.fromEntries(ui.filter(f => 'id' in f).map(f => [(f as { id: string }).id, 'x'])); },
    } as unknown as ToolContext;
    await run(ctx);
    expect(labels.flat()).toContain('q159 *');
    expect((await PDFDocument.load(bytes)).getForm().getTextField('q159').getText()).toBe('x');
  });
});
