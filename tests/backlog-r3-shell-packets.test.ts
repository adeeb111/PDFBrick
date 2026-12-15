// Round-3 backlog, shell group: the Packets reader (capread.ts), its filters (dfilter.ts) and the 4G / 5G core decoders
// (mobile.ts, core5g.ts). Small frames written byte by byte, documentation addresses only.
import { describe, it, expect } from 'vitest';
import { headers } from '../src/packets/capread';
import { compileFilter, fieldsOf, looksLikeFilter, readColourRules } from '../src/packets/dfilter';
import { pfcpLine, SbiConn } from '../src/packets/core5g';
import { nasEps, gtpv2, gtpLine, signalLines } from '../src/packets/mobile';

const B = (...parts: (number[] | Uint8Array)[]) => { const o = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; };
const u16 = (v: number) => [(v >> 8) & 255, v & 255];
const u32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const ip = (s: string) => s.split('.').map(Number);
const str = (s: string) => [...new TextEncoder().encode(s)];
const eth = (et: number, p: Uint8Array | number[]) => B([2, 0, 0, 0, 0, 2], [2, 0, 0, 0, 0, 1], u16(et), p);
const ipv4 = (src: string, dst: string, proto: number, p: Uint8Array | number[]) => B([0x45, 0], u16(20 + p.length), u16(1), u16(0), [64, proto, 0, 0], ip(src), ip(dst), p);
const pkt = (layers: string[]) => ({ n: 1, t: 0, orig: 60, len: 60, proto: '', layers });
const test = (f: string) => { const c = compileFilter(f); if ('error' in c) throw new Error(c.error); return c; };

describe('capture reader', () => {
  it('H9-13: an IPv4 packet that is only its header has no payload, not "cut short"', () => {
    const h = headers(eth(0x0800, ipv4('192.0.2.1', '192.0.2.2', 17, [])), 1, 0, true);
    expect(h.line).toContain('no payload within its total length (20)');
    expect(h.line).not.toContain('cut short');
  });
});

describe('display filters', () => {
  /* a guard, not a fix: tc0 and ttl64 are glued to their names, so \b\d+\b never took them (T1-3 does not hold) */
  it('T1-3: mpls.label is the label, not the tc or ttl', () => {
    const f = fieldsOf(pkt(['MPLS 100 tc0 ttl64 / 200 (router alert) tc0 ttl63']));
    expect(f.get('mpls.label')).toEqual([100, 200]);
    expect(test('mpls.label == 64')(f)).toBe(false);
    expect(test('mpls.label == 0')(f)).toBe(false);
    expect(test('mpls.label == 200')(f)).toBe(true);
  });
  it('T1-8: a line that is not a rule is listed with the skipped ones', () => {
    const r = readColourRules('# a note\n\n@Good@tcp@[0,0,0][65535,65535,65535]\n@Broken@udp@[0,0,0][65535,65535\n');
    expect(r.rules.map(x => x.name)).toEqual(['Good']);
    expect(r.skipped).toEqual(['@Broken@udp@[0,0,0][65535,65535']);
  });
  it('T1-9: a host name whose first part is a protocol is words to look for', () => {
    expect(looksLikeFilter('dns.google')).toBe(false);
    expect(looksLikeFilter('tcp.example.com')).toBe(false);
    expect(looksLikeFilter('ip.src')).toBe(true);
    expect(looksLikeFilter('tcp.analysis.flags')).toBe(true);
    expect(looksLikeFilter('vlan.id')).toBe(true);
  });
  it('T1-10: an IPv6 address with :: twice is refused', () => {
    expect('error' in compileFilter('ipv6.addr == 1::2::3')).toBe(true);
    expect('error' in compileFilter('ipv6.addr == 1::2')).toBe(false);
  });
  it('T1-11: a protocol compared to a value is refused, not silently empty', () => {
    expect('error' in compileFilter('tcp == 80')).toBe(true);
    expect('error' in compileFilter('tcp != 80')).toBe(true);
    expect('error' in compileFilter('udp in {53}')).toBe(true);
    expect('error' in compileFilter('tcp')).toBe(false);
    expect('error' in compileFilter('tcp contains "x"')).toBe(false);
    expect('error' in compileFilter('tcp.port == 80')).toBe(false);
  });
});

describe('4G / 5G core decoders', () => {
  it('T1-14: a PFCP message with more than 200 IEs says the rest were not read', () => {
    const ies = Array.from({ length: 210 }, () => [...u16(96), ...u16(4), 0, 0, 0, 0]).flat();
    const body = [0, 0, 0, 0, 0, 0, 0x11, 0x22, ...u32(5 << 8), ...ies];
    expect(pfcpLine(new Uint8Array([0x21, 5, ...u16(body.length), ...body]))).toContain('more IEs not read');
  });
  it('T1-15: an NGAP message with more than 64 IEs says how many were not read', () => {
    const ies = Array.from({ length: 70 }, () => [...u16(999), 0, 1, 0]).flat();
    const body = [0, ...u16(70), ...ies];
    const pdu = new Uint8Array([0, 15, 0x40, 0x80 | (body.length >> 8), body.length & 255, ...body]);
    expect(signalLines('ngap', pdu)[0]).toContain('6 more IEs not read');
  });
  it('T1-16: an EMM Attach Request cut inside its identity is cut short, with no phantom inner message', () => {
    const d = nasEps(new Uint8Array([0x07, 0x41, 0x01, 0x08, 0x09, 0x10]));
    expect(d.cut).toBe(true);
    expect(d.inner).toEqual([]);
  });
  it('T1-17: a GTPv2-C F-TEID with only an IPv6 address shows the address', () => {
    const v6 = [0x20, 0x01, 0x0d, 0xb8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1];
    const ie = [87, ...u16(21), 0, 0x40 | 10, ...u32(0x1234), ...v6];
    const body = [...u32(0), 0, 0, 1, 0, ...ie];
    const g = gtpv2(new Uint8Array([0x48, 32, ...u16(body.length), ...body]));
    expect(gtpLine(g[0])).toContain('2001:db8::1');
  });
  it('T98-1: a header block cut after a literal\'s first byte is not read, and adds nothing to the table', () => {
    const frame = (type: number, flags: number, sid: number, p: number[]) => [...u32(p.length).slice(1), type, flags, ...u32(sid), ...p];
    const c = new SbiConn();
    c.lines(new Uint8Array([...str('PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n'), ...frame(4, 0, 0, [])]));
    expect(c.lines(new Uint8Array(frame(1, 4, 1, [0x40])))[0]).toMatch(/headers not readable/);
  });
  it('T116-1: a long SBI connection does not keep every request path', () => {
    const frame = (type: number, flags: number, sid: number, p: number[]) => [...u32(p.length).slice(1), type, flags, ...u32(sid), ...p];
    const hInt = (v: number, prefix: number, first: number) => { const m = (1 << prefix) - 1; if (v < m) return [first | v]; const o = [first | m]; v -= m; while (v >= 128) { o.push((v & 127) | 128); v >>= 7; } o.push(v); return o; };
    const lit = (idx: number, v: string) => [...hInt(idx, 4, 0), ...hInt(v.length, 7, 0), ...str(v)];
    const c = new SbiConn(), s = new SbiConn(c); c.peer = s;
    c.lines(new Uint8Array([...str('PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n'), ...frame(4, 0, 0, [])]));
    s.lines(new Uint8Array(frame(4, 0, 0, [])));
    for (let k = 0; k < 5000; k++) c.lines(new Uint8Array(frame(1, 4, 2 * k + 1, [0x82, 0x86, ...lit(4, `/nudm-sdm/v2/x${k}`)])));
    const paths = (c as unknown as { paths: Map<number, string> }).paths;
    expect(paths.size).toBeLessThanOrEqual(4096);
    expect(s.lines(new Uint8Array(frame(1, 4, 9999, [0x88])))[0]).toBe('SBI 200 to /nudm-sdm/v2/x4999 · stream 9999');
    expect(paths.has(9999)).toBe(false);
  });
});
