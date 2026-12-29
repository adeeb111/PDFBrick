// @vitest-environment happy-dom
// H5-3: closing Form Studio (Cancel or Escape) with changes asks Save, Don't save or Cancel. H5-19: a removed field
// comes back with one Undo (or Ctrl+Z). H5-23: the list's heading says it is this page's fields.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PDFDocument } from 'pdf-lib';

const h = vi.hoisted(() => ({
  bytes: new Uint8Array() as Uint8Array<ArrayBufferLike>, applied: 0,
  answer: null as 'save' | 'discard' | null, asked: [] as string[], saved: [] as string[],
  toasts: [] as { m: string; action?: { label: string; run: () => void } }[],
}));
vi.mock('../src/app/state', () => ({
  state: { activeDoc: 'a', currentPage: 0, prefs: {} },
  controller: { current: () => ({ bytes: h.bytes, id: 'r1' }), get: () => ({ name: 'a.pdf' }), apply: async () => { h.applied++; } },
  renderer: { sync: async () => ({ doc: { pages: [{ size: { width: 612 } }, { size: { width: 612 } }] } }), page: async () => 'data:,' },
}));
vi.mock('../src/app/form', () => ({ askUnsaved: async (q: string) => { h.asked.push(q); return h.answer; } }));
vi.mock('../src/app/dom', () => ({
  esc: (s: string) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'),
  toast: (m: string, _k?: string, action?: { label: string; run: () => void }) => { h.toasts.push({ m, action }); },
  download: (n: string) => { h.saved.push(n); },
}));
const { openFormStudio } = await import('../src/forms/studio');

async function pdf() {
  const d = await PDFDocument.create(), form = d.getForm();
  for (const [n, pg] of [['Name', 0], ['City', 0], ['Back', 1]] as const) { const p = d.getPages()[pg] ?? d.addPage([612, 792]); form.createTextField(n).addToPage(p, { x: 50, y: 700, width: 120, height: 20 }); }
  return d.save();
}
const dlg = () => document.querySelector<HTMLElement>('.formdlg');
const key = (k: string, o: KeyboardEventInit = {}) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...o }));
const pick = (n: string) => document.querySelector<HTMLElement>(`[data-pick="${n}"]`)!.click();
const listed = () => [...document.querySelectorAll<HTMLElement>('.flist [data-pick]')].map(b => b.dataset.pick);
const tick = () => new Promise(r => setTimeout(r, 0));

beforeEach(async () => {
  document.body.innerHTML = ''; h.bytes = await pdf(); h.applied = 0; h.answer = null; h.asked = []; h.toasts = []; h.saved = [];
  await openFormStudio();
});

describe('Form Studio', () => {
  it('names the list as this page\'s fields', () => {
    expect(document.querySelector('.flist h3')!.textContent).toBe('Fields on this page');
    expect(listed()).toEqual(['Name', 'City']);
  });
  it('saves no answers from a file whose author does not allow copying', async () => {
    const { setRights, forgetRights, FULL } = await import('../src/core/rights'), id = (await import('../src/app/state')).state.activeDoc!, save = async () => { document.querySelector<HTMLElement>('[data-exp="csv"]')!.click(); await new Promise(r => setTimeout(r, 50)); };
    setRights(id, { ...FULL, copy: false, source: 'pdf' });
    try { await save(); await vi.waitFor(() => expect(h.toasts.length).toBe(1)); expect(h.saved).toEqual([]); expect(h.toasts.at(-1)?.m).toBe('The author of this PDF does not allow copying its text or pictures.'); } finally { forgetRights(id); }
    await save(); await vi.waitFor(() => expect(h.saved).toEqual(['a answers.csv']), { timeout: 5000 });
  });
  it('closes at once with nothing changed', async () => {
    document.querySelector<HTMLElement>('[data-x]')!.click(); await tick();
    expect(h.asked).toEqual([]);
    expect(dlg()).toBeNull();
  });
  it('asks before closing with a field removed; Cancel keeps it open, Don\'t save closes', async () => {
    pick('City'); document.querySelector<HTMLElement>('[data-del]')!.click();
    key('Escape'); await tick();
    expect(h.asked).toEqual(['Save the changes to this form?']);
    expect(dlg()).not.toBeNull();
    h.answer = 'discard'; document.querySelector<HTMLElement>('[data-x]')!.click(); await tick();
    expect(dlg()).toBeNull();
    expect(h.applied).toBe(0);
  });
  it('asks when only a rule changed, and Save saves', async () => {
    pick('Name');
    const req = document.querySelector<HTMLInputElement>('.fprops [data-k="required"]')!;
    req.checked = true; req.dispatchEvent(new Event('change', { bubbles: true }));
    h.answer = 'save'; key('Escape'); key('Escape'); await tick(); await tick();
    expect(h.asked.length).toBe(1);
    expect(h.applied).toBe(1);
    expect(dlg()).toBeNull();
  });
  it('puts a removed field back with Undo, and with Ctrl+Z', async () => {
    pick('City'); key('Delete');
    expect(listed()).toEqual(['Name']);
    const last = h.toasts.at(-1)!;
    expect(last.m).toBe('City deleted.');
    last.action!.run();
    expect(listed()).toEqual(['Name', 'City']);
    pick('Name'); key('Delete'); key('z', { ctrlKey: true });
    expect(listed()).toEqual(['City', 'Name']);
    /* nothing left to lose: closes without asking */
    document.querySelector<HTMLElement>('[data-x]')!.click(); await tick();
    expect(h.asked).toEqual([]);
  });
});

/* H5-11: the Answers menu answers the keys like every other menu, and Esc there does not close the studio */
describe('Form Studio: the Answers menu', () => {
  it('goes through its items with the arrows; Esc closes the menu only, back to its button; a click elsewhere closes it', async () => {
    const btn = document.querySelector<HTMLElement>('[data-data]')!, menu = document.querySelector<HTMLElement>('.fdmenu')!;
    btn.focus(); btn.click();
    expect(menu.hidden).toBe(false);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(menu.querySelector('[data-imp]'));
    key('ArrowDown'); expect((document.activeElement as HTMLElement).dataset.exp).toBe('json');
    key('End'); expect((document.activeElement as HTMLElement).dataset.exp).toBe('fdf');
    key('Home'); expect(document.activeElement).toBe(menu.querySelector('[data-imp]'));
    key('Escape'); await tick();
    expect(menu.hidden).toBe(true);
    expect(dlg()).not.toBeNull();
    expect(h.asked).toEqual([]);
    expect(document.activeElement).toBe(btn);
    /* the next Esc is the studio's again */
    btn.click(); expect(menu.hidden).toBe(false);
    document.querySelector('.flist')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(menu.hidden).toBe(true);
    key('Escape'); await tick();
    expect(dlg()).toBeNull();
  });
});

/* H3-14: a field shown on two pages has a box on each, and each is moved on its own */
describe('Form Studio: a field with a box on two pages', () => {
  it('lists the field on both pages and shows its box there', async () => {
    document.querySelector<HTMLElement>('[data-x]')!.click(); await tick();
    const d = await PDFDocument.create(), form = d.getForm(), p1 = d.addPage([612, 792]), p2 = d.addPage([612, 792]);
    const f = form.createTextField('Name');
    f.addToPage(p1, { x: 50, y: 700, width: 120, height: 20 }); f.addToPage(p2, { x: 300, y: 100, width: 150, height: 24 });
    h.bytes = await d.save();
    await openFormStudio();
    expect(listed()).toEqual(['Name']);
    document.querySelector<HTMLElement>('[data-p="next"]')!.click(); await tick();
    expect(listed()).toEqual(['Name']);
    const boxes = [...document.querySelectorAll<HTMLElement>('.ffield[data-n="Name"]')];
    expect(boxes.map(b => b.dataset.w)).toEqual(['1']);
    expect(document.querySelector('.fpages')!.textContent).toContain('p2');
  });
});
