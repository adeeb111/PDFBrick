import { describe, it, expect } from 'vitest';
import { captureMap } from '../src/packets/netmap';

let k = 0;
const uid = (p: string) => `${p}${++k}`;
const row = (n: number, src: string, dst: string, proto: string) => ({ n, t: n, len: 60, orig: 60, src, dst, proto, layers: [proto], bad: '', dir: '', ifn: 0 });

describe('capture as a network map', () => {
  it('draws each address once, one link per pair that talked, labelled with what they spoke', () => {
    const rows = [row(1, '10.0.0.1', '10.0.0.2', 'BGP'), row(2, '10.0.0.2', '10.0.0.1', 'BGP'), row(3, '10.0.0.1', '10.0.0.3', 'OSPF'), row(4, '10.0.0.1', '10.0.0.3', 'BFD'), row(5, '10.0.0.1', '10.0.0.3', 'BFD'), row(6, 'aa:bb', 'aa:bb', 'LLDP')];
    const m = captureMap(rows, 'core.pcap', uid);
    expect(m.hosts).toBe(3);
    expect(m.links).toBe(2);
    expect(m.page.boxes[0]).toMatchObject({ text: '10.0.0.1', x: 0, y: 0 });                        /* the busiest in the middle */
    const labels = m.page.links.map(l => l.label).sort();
    expect(labels).toEqual(['BFD, OSPF · 3', 'BGP · 2']);
  });
  it('keeps the 24 busiest addresses and says how many were left out', () => {
    const rows = Array.from({ length: 40 }, (_, i) => row(i, '10.0.0.1', `10.0.1.${i}`, 'ICMP'));
    const m = captureMap(rows, 'scan.pcap', uid);
    expect(m.hosts).toBe(24);
    expect(m.left).toBe(17);
    expect(new Set(m.page.boxes.map(b => `${b.x},${b.y}`)).size).toBe(24);                          /* no two boxes on one spot */
  });
});

describe('link names', () => {
  it('plain TCP and UDP are named by their service port', () => {
    const r = (n: number, src: string, dst: string, proto: string, layer: string) => ({ n, t: n, len: 60, orig: 60, src, dst, proto, layers: ['IPv4', layer], bad: '', dir: '', ifn: 0 });
    const m = captureMap([r(1, 'a', 'b', 'TCP', 'TCP 40001 → 179 [PSH ACK]'), r(2, 'a', 'c', 'UDP', 'UDP 3784 → 3784'), r(3, 'a', 'd', 'TCP', 'TCP 51000 → 8443 [SYN]'), r(4, 'a', 'e', 'OSPF', 'OSPF Hello')], 'x', uid);
    expect(m.page.links.map(l => l.label).sort()).toEqual(['BFD · 1', 'BGP · 1', 'OSPF · 1', 'TCP 8443 · 1']);
  });
});
