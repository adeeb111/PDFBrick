import { describe, it, expect } from 'vitest';
import { packetBoxes, boxName } from '../src/packets/boxes';

describe('packet boxes', () => {
  it('names each header briefly', () => {
    expect(boxName('MPLS 16001 tc0 ttl255 / 524289 tc0 ttl64')).toBe('MPLS 16001/524289');
    expect(boxName('TCP 51000 → 179 [SYN] seq 1 win 64240')).toBe('TCP 51000 → 179');
    expect(boxName('VLAN 100 p5')).toBe('VLAN 100');
    expect(boxName('ARP request: who has 10.0.0.2? tell 10.0.0.1')).toBe('ARP');
    expect(boxName('(cut short)')).toBe('cut short');
  });
  it('draws the stack as lined-up boxes with the details below', () => {
    expect(packetBoxes(['Eth 02:00:00:00:00:01 → 02:00:00:00:00:02', 'VLAN 100', 'IPv4 10.0.0.1 → 10.0.0.2 ttl 64 len 40', 'TCP 51000 → 179 [SYN] seq 1 win 64240'])).toBe([
      '+-----+----------+------+------------------+',
      '| Eth | VLAN 100 | IPv4 | TCP 51000 -> 179 |',
      '+-----+----------+------+------------------+',
      '',
      'Eth               Eth 02:00:00:00:00:01 -> 02:00:00:00:00:02',
      'IPv4              IPv4 10.0.0.1 -> 10.0.0.2 ttl 64 len 40',
      'TCP 51000 -> 179  TCP 51000 -> 179 [SYN] seq 1 win 64240',
    ].join('\n'));
  });
  it('wraps long stacks onto more rows', () => {
    const t = packetBoxes(Array.from({ length: 12 }, () => 'GTP-U TEID 0x00000abc G-PDU'), 60);
    expect(t.split('\n').filter(l => l.startsWith('|')).length).toBeGreaterThan(1);
    expect(Math.max(...t.split('\n').filter(l => l.startsWith('+')).map(l => l.length))).toBeLessThanOrEqual(60);
  });
});
