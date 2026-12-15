// @vitest-environment happy-dom
/* A Word file just opened, then Read: the tab said "Unsaved changes" ("Laid out the document") and closing asked to
   save. Edit puts the caret in the document as it opens; leaving it wrote the text back as the editor gives it (and the
   body's height), which counted as a change. */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/engine/pdfium', () => {
  class Renderer {
    loaded = new Map<string, unknown>();
    async sync(id: string, revId: number) { const l = { revId, doc: { pages: [{ index: 0, size: { width: 595, height: 842 } }] } }; this.loaded.set(id, l); return l; }
    get(id: string) { return this.loaded.get(id); }
    async page() { return 'data:,'; }
    async close() { /* nothing held */ }
    async textRuns() { return []; }
    async links() { return []; }
    async pageText() { return ''; }
  }
  return { Renderer, fitScale: (_w: number, _h: number, s: number) => s, MAX_RENDER_PIXELS: 16e6, MAX_VIEW_PIXELS: 64e6 };
});

describe('a Word file opened and left without typing', () => {
  it('stays saved when the caret leaves its text', async () => {
    const { controller, state } = await import('../src/app/state');
    const { drawings } = await import('../src/draw/store');
    const { blankDocument } = await import('../src/office/flow');
    const { mountEdit, unmountEdit } = await import('../src/workspaces/edit');
    /* written the way the reader writes it (the editor gives styles back its own way: "color: rgb(…)") */
    const b = blankDocument('a4', '<h1 data-style="h1" style="font-size:24px;color:#1F3864">Team meeting</h1><p data-style="normal" style="color:#000000">Agenda <span style="font-weight:700">bold</span></p>');
    const id = await controller.open('meeting.pdf', await b.pdf);
    drawings.load(id, new Map([[0, b.page]])); drawings.markSaved(id);
    Object.assign(state, { activeDoc: id, workspace: 'edit', atStart: false, currentPage: 0 });
    const el = document.createElement('div'); document.body.append(el);
    mountEdit(el);
    let ed: HTMLElement | null = null;
    for (let i = 0; i < 50 && !ed; i++) { await new Promise(r => setTimeout(r, 20)); ed = el.querySelector<HTMLElement>('.ork-frame'); }
    expect(ed).not.toBeNull();
    ed!.focus();
    ed!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(drawings.isDirty(id)).toBe(false);
    /* typing still counts */
    ed!.innerHTML += '<p data-style="normal">typed</p>';
    ed!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    expect(drawings.isDirty(id)).toBe(true);
    unmountEdit(); el.remove();
    /* (what leaving Edit loads, loaded before the test ends) */
    await import('../src/research/write-cite'); await new Promise(r => setTimeout(r, 50));
  });
});
