// @vitest-environment happy-dom
// A page picture dragged to a new place in Organize once also opened as a picture in a new tab: the web view hands an
// inside drag over with "Files" in it, and the window's drop handler opened them. Inside drags must open nothing.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { insideDrag, watchInsideDrags } from '../src/ui/drop';

describe('a drag that starts inside the window is not a file drop', () => {
  watchInsideDrags(document);
  const thumb = document.createElement('button');
  document.body.append(thumb);
  const fire = (type: string) => thumb.dispatchEvent(new Event(type, { bubbles: true }));

  it('counts from its start until a second after it is let go', () => {
    expect(insideDrag()).toBe(false);
    fire('dragstart');
    expect(insideDrag()).toBe(true);
    fire('drop');
    const now = Date.now();
    expect(insideDrag(now + 500)).toBe(true);
    expect(insideDrag(now + 1500)).toBe(false);
    fire('dragend');
    expect(insideDrag(now + 1500)).toBe(false);
  });

  it('a drag whose end never shows stops counting after a minute', () => {
    fire('dragstart');
    expect(insideDrag(Date.now() + 30_000)).toBe(true);
    expect(insideDrag(Date.now() + 61_000)).toBe(false);
    fire('dragend');
  });

  it("the window's drop handlers (the page's and the desktop app's) ask before opening anything", () => {
    const src = readFileSync('src/app/shell.ts', 'utf8');
    expect(src).toMatch(/watchInsideDrags\(\)/);
    const page = src.slice(src.indexOf("app.addEventListener('drop'"));
    expect(page.indexOf('insideDrag()')).toBeLessThan(page.indexOf('openFiles('));
    const desk = src.slice(src.indexOf('onDragDropEvent('));
    expect(desk.indexOf('insideDrag()')).toBeLessThan(desk.indexOf('openFiles('));
  });
});
