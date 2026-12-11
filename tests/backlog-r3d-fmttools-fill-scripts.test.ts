// Round-3 backlog, approved decision T20-11: a form whose fields are worked out by its own scripts (/AA /C) is
// reported, so Fill in a form can say those totals are not updated (src/core/pages-tools.ts fillForm).
import { describe, it, expect } from 'vitest';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { fillForm } from '../src/core/pages-tools';

async function form(withScript: boolean) {
  const d = await PDFDocument.create(), p = d.addPage(), f = d.getForm();
  f.createTextField('Qty').addToPage(p, { x: 50, y: 700, width: 100, height: 20 });
  const total = f.createTextField('Total');
  total.addToPage(p, { x: 50, y: 650, width: 100, height: 20 });
  total.enableReadOnly();
  if (withScript) {
    const js = d.context.obj({ S: 'JavaScript', JS: PDFString.of('event.value = this.getField("Qty").value * 2;') });
    total.acroField.dict.set(PDFName.of('AA'), d.context.obj({ C: js }));
  }
  return d.save();
}

describe('Fill in a form and the form\'s own calculations (T20-11)', () => {
  it('says when a field is worked out by the form\'s own script', async () => {
    const r = await fillForm(await form(true), { Qty: '3' });
    expect(r.changed).toBe(1);
    expect(r.scripted).toBe(true);
  });
  it('does not say it for a form with no such script', async () => {
    const r = await fillForm(await form(false), { Qty: '3' });
    expect(r.scripted).toBe(false);
  });
});
