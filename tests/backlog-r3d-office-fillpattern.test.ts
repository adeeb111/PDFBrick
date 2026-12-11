// H3-23: an answer whose pattern cannot be read (a back-reference, a look-ahead) is filled in, not refused, and the
// fill says it was not checked.
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFHexString } from 'pdf-lib';
import { run } from '../src/tools/edit/fill-form';
import { unchecked, check } from '../src/forms/model';
import type { ToolContext } from '../src/tools/types';
import type { Field } from '../src/app/form';

async function form(pattern: string): Promise<Uint8Array> {
  const d = await PDFDocument.create(), p = d.addPage([612, 792]), f = d.getForm().createTextField('Code');
  f.addToPage(p, { x: 10, y: 700, width: 120, height: 20 });
  d.catalog.set(PDFName.of('PDFBrickForm'), PDFHexString.fromText(JSON.stringify({ Code: { accept: 'pattern', pattern } })));
  return d.save();
}
async function fill(bytes: Uint8Array, answer: string) {
  const toasts: [string, string | undefined][] = [];
  const ctx = {
    docId: 'a', toast: (m: string, k?: string) => { toasts.push([m, k]); },
    controller: { current: () => ({ bytes }), apply: async (_id: string, op: { run: (b: Uint8Array) => Promise<Uint8Array> }) => { bytes = await op.run(bytes); } },
    form: async (_t: string, ui: Field[]) => Object.fromEntries(ui.filter(f => 'id' in f).map(f => [(f as { id: string }).id, answer])),
  } as unknown as ToolContext;
  await run(ctx);
  return { bytes, toasts };
}

describe('a pattern that cannot be read', () => {
  it('is not checked, and says so', () => {
    expect(unchecked({ accept: 'pattern', pattern: '(a)\\1' }, 'zz')).toBe(true);
    expect(check({ accept: 'pattern', pattern: '(a)\\1' }, 'zz')).toBeNull();
    expect(unchecked({ accept: 'pattern', pattern: '[a-z]+' }, 'zz')).toBe(false);
    expect(unchecked({ accept: 'pattern', pattern: '(a)\\1' }, '')).toBe(false);
  });
  it('fills the answer in with a warning', async () => {
    const { bytes, toasts } = await fill(await form('(?=x)x+'), 'abc');
    expect((await PDFDocument.load(bytes)).getForm().getTextField('Code').getText()).toBe('abc');
    expect(toasts.at(-1)![0]).toContain('Not checked against their pattern: Code.');
    expect(toasts.at(-1)![1]).toBe('bad');
  });
  it('says nothing when the pattern was checked', async () => {
    const { toasts } = await fill(await form('[a-z]+'), 'abc');
    expect(toasts.at(-1)![0]).not.toContain('pattern');
  });
});
