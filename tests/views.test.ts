// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { DEFAULT_PREFS, type Prefs } from '../src/ui/settings';
import { switchView, resetView, changed, ordered, viewOf } from '../src/ui/views';

describe('Views', () => {
  it('turns on a view\'s packs and keeps each view\'s own changes', () => {
    let p = { ...DEFAULT_PREFS };
    p = switchView(p, 'engineer');
    expect([p.packNetwork, p.packDev, p.packOffice]).toEqual(['on', 'on', 'off']);
    p = { ...p, packMaps: 'on' };                     /* a change of the user's in this view */
    expect(changed(p)).toBe(true);
    p = switchView(p, 'office');
    expect([p.packNetwork, p.packOffice, p.packFinance, p.packMaps]).toEqual(['off', 'on', 'on', 'off']);
    p = switchView(p, 'engineer');
    expect(p.packMaps).toBe('on');                    /* as it was left */
    p = resetView(p);
    expect(p.packMaps).toBe('off');
    expect(changed(p)).toBe(false);
  });
  it('keeps the packs someone had before views, in Everyday', () => {
    let p: Prefs = { ...DEFAULT_PREFS, packMedia: 'on' };
    p = switchView(p, 'developer');
    p = switchView(p, 'everyday');
    expect(p.packMedia).toBe('on');
  });
  it('orders tiles by the view and keeps any it does not name', () => {
    const items = ['pdf', 'write', 'draw', 'new'].map(id => ({ id }));
    expect(ordered(items, viewOf('engineer').tiles).map(x => x.id)).toEqual(['draw', 'pdf', 'write', 'new']);
    expect(viewOf('nope').id).toBe('everyday');
  });
});
