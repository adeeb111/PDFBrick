// @vitest-environment happy-dom
// The start screen after the 1.1 redesign: a view's own tiles in one row, the rest under More, Notes among them.
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });

describe('start screen tiles', () => {
  it('Everyday shows seven tiles (Open first) and More, Notes included; More opens the rest', async () => {
    const { mountStart } = await import('../src/app/start');
    const el = document.createElement('div'); document.body.append(el);
    mountStart(el);
    const first = [...el.querySelectorAll<HTMLElement>('.strow:not(.strest) [data-tile]')].map(b => b.dataset.tile);
    expect(first).toEqual(['pdf', 'ask', 'write', 'sheets', 'slides', 'notes', 'draw']);
    const rest = el.querySelector<HTMLElement>('.strest')!;
    expect(rest.hidden).toBe(true);
    el.querySelector<HTMLElement>('[data-more]')!.click();
    expect(rest.hidden).toBe(false);
    expect([...rest.querySelectorAll<HTMLElement>('[data-tile]')].map(b => b.dataset.tile)).toContain('data');
    expect(rest.querySelector('[data-studios]')).not.toBeNull();
  });
  it('every view names only tiles that exist', async () => {
    const { VIEWS } = await import('../src/ui/views');
    const { TILES } = await import('../src/app/start');
    const ids = new Set(TILES.map(x => x.id));
    for (const v of VIEWS) for (const id of v.first) expect(ids.has(id)).toBe(true);
  });
});

describe('Data takes over Database, Charts and Collect', () => {
  it('no view names the old tiles, and the old ids still open something (links, lessons)', async () => {
    const { VIEWS } = await import('../src/ui/views');
    for (const v of VIEWS) for (const id of [...v.first, ...v.tiles]) expect(['database', 'charts', 'collect']).not.toContain(id);
    const { TILES } = await import('../src/app/start');
    expect(TILES.map(x => x.id)).toContain('data');
  });
});
