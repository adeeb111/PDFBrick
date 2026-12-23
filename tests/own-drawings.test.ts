// @vitest-environment happy-dom
// Your drawings: what Save for reuse keeps (cut to the drawing, nothing behind it), as what, and what happens when it cannot.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { toSave, croppedSvg, ownSize } from '../src/draw/own';
import type { DPage } from '../src/draw/model';

const blank = () => ({ boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] }) as unknown as DPage;
const stroke = (id: string, x: number, y: number) => ({ id, col: '#16181D', pts: [[x, y, 2], [x + 100, y + 30, 2]] }) as unknown as DPage['ink'][number];

describe('Save for reuse', () => {
  const page = () => {
    const p = blank();
    p.ink.push(stroke('K:a', 300, 200), stroke('K:b', 600, 400));
    p.covers.push({ id: 'CV:bg', x: 0, y: 0, w: 842, h: 595, fill: '#ffffff' } as unknown as DPage['covers'][number]);
    p.frames.push({ id: 'TF:doc', x: 0, y: 0, w: 595, h: 800, html: '<p>The document</p>', flow: { margin: 72 } } as unknown as DPage['frames'][number]);
    return p;
  };
  it('takes the picked item only, cut to it, with nothing behind it', () => {
    const c = croppedSvg(toSave(page(), new Set(['K:a']))!)!;
    expect(c.w).toBeGreaterThan(99); expect(c.w).toBeLessThan(115);
    expect(c.h).toBeGreaterThan(29); expect(c.h).toBeLessThan(45);
    expect(c.svg).not.toMatch(/<rect|#fff/i);
  });
  it('takes the whole drawing when nothing is picked, without the page colour or the document\'s own text', () => {
    const clip = toSave(page(), new Set())!;
    expect(clip.page.ink).toHaveLength(2); expect(clip.page.covers).toEqual([]); expect(clip.page.frames).toEqual([]);
    expect(croppedSvg(clip)!.w).toBeLessThan(420);
  });
  it('has nothing to save on an empty page', () => { expect(toSave(blank(), new Set())).toBeNull(); });
  it('puts each kind in at a fitting size, never bigger than drawn', () => {
    expect(ownSize('signature', 600, 200, 500, 700)).toEqual({ w: 150, h: 50 });
    expect(ownSize('signature', 60, 20, 500, 700)).toEqual({ w: 60, h: 20 });
    expect(ownSize('banner', 800, 100, 500, 700)).toEqual({ w: 500, h: 62.5 });
    expect(ownSize('logo', 400, 100, 500, 700).w).toBe(160);
  });
});

describe('the store', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
  function fake(full = false) {
    const rows = new Map<string, { id: string }>();
    const open = () => {
      const r: Record<string, unknown> = {};
      queueMicrotask(() => {
        r.result = { transaction: () => {
          const work: Record<string, unknown> = {}, todo: (() => void)[] = [];
          const req = (fn: () => unknown, write = false) => { const q: Record<string, unknown> = {}; queueMicrotask(() => { if (!write || !full) q.result = fn(); (q.onsuccess as (() => void) | undefined)?.(); }); if (write) todo.push(() => undefined); return q; };
          work.objectStore = () => ({ getAll: () => req(() => [...rows.values()]), put: (b: { id: string }) => req(() => rows.set(b.id, structuredClone(b)), true), delete: (id: string) => req(() => rows.delete(id), true) });
          setTimeout(() => { if (full && todo.length) { work.error = Object.assign(new Error('full'), { name: 'QuotaExceededError' }); (work.onabort as () => void)?.(); } else (work.oncomplete as (() => void) | undefined)?.(); });
          return work;
        } };
        (r.onsuccess as () => void)();
      });
      return r;
    };
    vi.stubGlobal('indexedDB', { open });
  }
  const clip = { kind: 'pdfbrick-drawing' as const, page: { ...blank(), ink: [stroke('K:a', 0, 0)] } };
  it('keeps the kind and the name, renames, and clears signatures without the rest', async () => {
    fake(); vi.resetModules();
    const B = await import('../src/draw/bricks');
    const s = await B.saveBrick('Mine', clip, 'signature'); await B.saveBrick('Top', clip, 'banner');
    await B.renameBrick(s.id, 'My signature');
    expect((await B.loadBricks()).map(b => [b.name, b.kind]).sort()).toEqual([['My signature', 'signature'], ['Top', 'banner']]);
    await B.clearSignatures();
    expect((await B.loadBricks()).map(b => b.kind)).toEqual(['banner']);
  });
  it('says so when there is no room, also when the disk refuses it only at the end', async () => {
    fake(true); vi.resetModules();
    const B = await import('../src/draw/bricks');
    await expect(B.saveBrick('Mine', clip, 'logo')).rejects.toThrow(/no room left/);
  });
});
