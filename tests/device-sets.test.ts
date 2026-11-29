import { describe, it, expect } from 'vitest';
import { deviceGroups, deviceName, viewHasFewer } from '../src/draw/device-sets';
import { GLYPH } from '../src/draw/glyphs';

const office = { packNetwork: 'off', packDev: 'off' } as const, net = { packNetwork: 'on', packDev: 'off' } as const;
const dev = { packNetwork: 'off', packDev: 'on' } as const, all = { packNetwork: 'on', packDev: 'on' } as const;
const first = (p: typeof office | typeof net | typeof dev, n = 4) => deviceGroups(p)[0][1].slice(0, n).map(d => d[1]);

describe('Device icons by view', () => {
  it('puts each view\'s usual icons first', () => {
    expect(first(office)).toEqual(['PC', 'Laptop', 'Printer', 'Scanner']);
    expect(first(net, 3)).toEqual(['Switch', 'Firewall', 'Rack / DC']);
    expect(first(dev)).toEqual(['API', 'Container', 'Queue / topic', 'Database']);
  });
  it('names a placed icon as the picker showed it', () => {
    expect(deviceName('wifi', net)).toBe('Wireless');
    expect(deviceName('person', net)).toBe('Field engineer');
    expect(deviceName('wifi', office)).toBe('Wi-Fi');
    expect(deviceName('person', office)).toBe('Person');
  });
  it('needs the switch only when this view shows fewer icons', () => {
    expect(viewHasFewer(office)).toBe(true);
    expect(viewHasFewer(net)).toBe(true);
    expect(viewHasFewer(all)).toBe(false);
  });
  it('every icon has a drawing and appears once', () => {
    const ids = deviceGroups(all, true).flatMap(g => g[1].map(d => d[0]));
    expect(ids.filter(id => !GLYPH[id])).toEqual([]);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
