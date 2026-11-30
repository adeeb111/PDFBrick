import { describe, it, expect } from 'vitest';
import { DrawStore } from '../src/draw/store';

describe('drawing undo by page', () => {
  it('undoes and redoes changes on different pages, and old whole-drawing steps still work', () => {
    const s = new DrawStore();
    s.change('d', 0, p => { p.texts.push({ id: 'a', text: 'one', x: 0, y: 0 }); });
    s.change('d', 2, p => { p.texts.push({ id: 'b', text: 'two', x: 0, y: 0 }); });
    s.change('d', 0, p => { p.texts[0].text = 'ONE'; });
    expect(s.history('d').undo[0].startsWith('{')).toBe(true);
    s.undo('d'); expect(s.page('d', 0).texts[0].text).toBe('one');
    s.undo('d'); expect(s.page('d', 2).texts).toHaveLength(0);
    s.redo('d'); expect(s.page('d', 2).texts[0].text).toBe('two');
    s.redo('d'); expect(s.page('d', 0).texts[0].text).toBe('ONE');
    // a file saved by an older PDFBrick keeps whole-drawing steps
    s.load('d', new Map(), { undo: [JSON.stringify([[1, { ...s.page('d', 0) }]])], redo: [] });
    s.undo('d'); expect(s.page('d', 1).texts[0].text).toBe('ONE');
  });
});
