import { describe, it, expect } from 'vitest';
import { fieldsOf, compileFilter, looksLikeFilter, readColourRules } from '../src/packets/dfilter';

const row = (n: number, layers: string[], proto: string, orig = 60) => ({ n, t: n * 0.1, orig, len: orig, proto, layers });
const rows = [
  row(1, ['Eth 00:11:22:33:44:55 → 66:77:88:99:aa:bb', 'VLAN 100', 'IPv4 10.0.0.1 → 192.168.1.9 ttl 64 len 60', 'TCP 51000 → 179 [SYN] seq 0 win 64240 MSS 1460'], 'BGP'),
  row(2, ['Eth 66:77:88:99:aa:bb → 00:11:22:33:44:55', 'VLAN 100', 'IPv4 192.168.1.9 → 10.0.0.1 ttl 255 len 60', 'TCP 179 → 51000 [SYN ACK] seq 0 ack 1 win 65535'], 'BGP'),
  row(3, ['Eth 00:11:22:33:44:55 → ff:ff:ff:ff:ff:ff', 'IPv4 10.0.0.1 → 8.8.8.8 ttl 64 len 74', 'UDP 53111 → 53 › DNS query A example.com'], 'DNS', 74),
  row(4, ['Eth 00:11:22:33:44:55 → 66:77:88:99:aa:bb', 'MPLS 16001 / 24005', 'IPv6 2001:db8::1 → 2001:db8::2 hop 63', 'ICMPv6 echo request'], 'ICMPv6', 1400),
];
const run = (q: string) => { const t = compileFilter(q); if ('error' in t) throw new Error(t.error); return rows.filter(r => t(fieldsOf(r))).map(r => r.n); };

describe('Wireshark display filters', () => {
  it('protocols, addresses and subnets', () => {
    expect(run('bgp')).toEqual([1, 2]);
    expect(run('dns || icmpv6')).toEqual([3, 4]);
    expect(run('ip.addr == 10.0.0.1')).toEqual([1, 2, 3]);
    expect(run('ip.dst == 192.168.0.0/16')).toEqual([1]);
    expect(run('ip.addr != 8.8.8.8 && ip')).toEqual([1, 2]);
    expect(run('ipv6.addr == 2001:db8:0:0:0:0:0:2')).toEqual([4]);
    expect(run('eth.dst == ff:ff:ff:ff:ff:ff')).toEqual([3]);
  });
  it('ports, flags, tags and numbers', () => {
    expect(run('tcp.port == 179 and tcp.flags.syn == 1 and tcp.flags.ack == 0')).toEqual([1]);
    expect(run('udp.dstport eq 53')).toEqual([3]);
    expect(run('vlan.id == 100 && !(ip.ttl > 200)')).toEqual([1]);
    expect(run('mpls.label == 24005')).toEqual([4]);
    expect(run('frame.len >= 74')).toEqual([3, 4]);
    expect(run('frame.number in {1 3..4}')).toEqual([1, 3, 4]);
    expect(run('tcp.srcport in {179 443}')).toEqual([2]);
  });
  it('contains and matches', () => {
    expect(run('dns contains "example"')).toEqual([3]);
    expect(run('bgp contains "example"')).toEqual([]);
    expect(run('frame contains "MSS 1460"')).toEqual([1]);
    expect(run('ip.src matches "^10\\."')).toEqual([1, 3]);
  });
  it('says what is wrong', () => {
    expect(compileFilter('ip.addr ==')).toEqual({ error: 'a value is missing after the comparison' });
    expect(compileFilter('(tcp')).toEqual({ error: 'a ( is not closed' });
    expect(compileFilter('tcp.port > abc')).toEqual({ error: '> needs a number' });
  });
  it('tells filters from words', () => {
    expect(looksLikeFilter('ip.addr == 10.0.0.1')).toBe(true);
    expect(looksLikeFilter('tcp and udp')).toBe(true);
    expect(looksLikeFilter('10.0.0.1 bgp')).toBe(false);
    expect(looksLikeFilter('10.0.0.1')).toBe(false);
    expect(looksLikeFilter('vlan 100')).toBe(false);
  });
  it('reads Wireshark colouring rules', () => {
    const { rules, skipped } = readColourRules('# comment\n@Bad TCP@tcp.analysis.flags && !tcp.analysis.window_update@[4718,10030,11796][63479,34695,34695]\n@BGP@bgp@[65535,65535,0][0,0,0]\n@Broken@ip.addr ==@[0,0,0][0,0,0]\n!@Off@udp@[0,0,0][0,0,0]\n');
    /* tcp.analysis.* is not read by PDFBrick: that rule is listed with the skipped ones, not loaded to colour nothing */
    expect(rules.map(r => r.name)).toEqual(['BGP']);
    expect(skipped).toEqual(['Bad TCP', 'Broken', 'Off (off)']);
    expect(rules[0].bg).toBe('#ffff00');
    expect(rows.filter(r => rules.find(x => x.test(fieldsOf(r)))?.name === 'BGP').map(r => r.n)).toEqual([1, 2]);
  });

  it('review fixes: ranges, commas, IPv6 subnets, bad ranges', () => {
    const ssh = row(5, ['IPv4 10.0.0.5 → 10.0.0.6 ttl 64 len 40', 'TCP 22 → 443 [ACK] seq 1 ack 1 win 100'], 'SSH');
    const web = row(6, ['IPv4 10.0.0.5 → 10.0.0.7 ttl 64 len 40', 'TCP 50000 → 443 [ACK] seq 1 ack 1 win 100'], 'HTTPS');
    const t = (q: string) => { const c = compileFilter(q); if ('error' in c) throw new Error(c.error); return [ssh, web].filter(r => c(fieldsOf(r))).map(r => r.n); };
    expect(t('tcp.port in {80..90}')).toEqual([]);                 /* 22 and 443 are not in 80..90 */
    expect(t('tcp.port in {20..25}')).toEqual([5]);
    expect(t('tcp.srcport in {80, 443, 8080, 50000}')).toEqual([6]);
    expect(t('tcp.srcport in {80,443,8080,50000}')).toEqual([6]);
    expect(run('ipv6.addr == 2001:db8::/32')).toEqual([4]);
    expect(run('ipv6.addr == 2001:db9::/32')).toEqual([]);
    expect(run('ipv6.dst == 2001:db8::2/128')).toEqual([4]);
    expect(compileFilter('tcp.port in {banana..orange}')).toEqual({ error: 'banana..orange is not a range of numbers or addresses' });
    expect(compileFilter('tcp.port in {90..80}')).toEqual({ error: '90..80 runs backwards' });
    const { rules, skipped } = readColourRules('@Web@tcp.port in {80..90}@[0,0,0][0,0,0]\n@Bad@tcp.port in {a..b}@[0,0,0][0,0,0]\n');
    expect(skipped).toEqual(['Bad']);
    expect(rules[0].test(fieldsOf(ssh))).toBe(false);
  });
});
