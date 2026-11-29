import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { records, headers, ip6 } from '../src/packets/capread';

// expected.json comes from topogram's Python reader on the same synthetic files (make.py). PDFBrick's lines add a few
// fields (MACs, TTL, DSCP, length, hop limit); those are taken out before comparing.
type Row = { k?: string; why?: string; t?: number | null; line?: string; src?: string; dst?: string; proto?: string; bad?: string };
const exp = JSON.parse(readFileSync('tests/fixtures/pcap/expected.json', 'utf8')) as Record<string, Row[]>;
const plain = (s: string) => s.replace(/Eth [0-9a-f:]{17} → [0-9a-f:]{17}/g, 'Eth').replace(/ ttl \d+( dscp \d+)? len \d+/g, '').replace(/ hop \d+/g, '');

function read(name: string): Row[] {
  const out: Row[] = [];
  for (const r of records(new Uint8Array(readFileSync(`tests/fixtures/pcap/${name}`)))) {
    if (r.k === 'pkt') { const h = headers(r.p.fr, r.p.link, r.p.meta.fcs); out.push({ t: r.p.t, line: plain(h.line), src: h.src, dst: h.dst, proto: h.proto, bad: r.p.meta.bad }); }
    else if (r.k === 'damaged' || r.k === 'note') out.push({ k: r.k, why: r.why });
  }
  return out;
}

describe('capture reader (topogram port)', () => {
  for (const name of ['syn.pcap', 'syn.pcapng', 'cut.pcap']) {
    it(`reads ${name} exactly as topogram does`, () => {
      const got = read(name), want = exp[name];
      expect(got.length).toBe(want.length);
      got.forEach((g, i) => {
        const w = want[i];
        if (w.t != null) expect(g.t).toBeCloseTo(w.t, 6);
        expect({ ...g, t: undefined }).toEqual({ ...w, t: undefined });
      });
    });
  }
  it('writes IPv6 the short way', () => {
    const b = (s: string) => Uint8Array.from(s.match(/../g)!.map(x => parseInt(x, 16)));
    expect(ip6(b('20010db8000000000000000000000001'), 0)).toBe('2001:db8::1');
    expect(ip6(b('20010db8000100000000000100000001'), 0)).toBe('2001:db8:1::1:0:1');
    expect(ip6(b('00000000000000000000000000000000'), 0)).toBe('::');
    expect(ip6(b('20010db8000000010001000100010001'), 0)).toBe('2001:db8:0:1:1:1:1:1');
  });
  it('says what is wrong with a file that is not a capture', () => {
    expect([...records(new TextEncoder().encode('hello world'))]).toEqual([{ k: 'damaged', why: 'not a pcap / pcapng file' }]);
    expect([...records(new Uint8Array())]).toEqual([{ k: 'damaged', why: 'the file is empty' }]);
  });
});
