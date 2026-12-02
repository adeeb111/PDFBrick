// Capture reader fixes from the 0.7.1 production test (PT-061, PT-221..234, PT-363, PT-364, PT-467, PT-468, PT-470):
// small captures written byte by byte, documentation addresses only.
import { describe, it, expect } from 'vitest';
import { readCapture, wallClock } from '../src/packets/capture';
import { headers } from '../src/packets/capread';
import { compileFilter, fieldsOf, looksLikeFilter, readColourRules } from '../src/packets/dfilter';

const B = (...parts: (number[] | Uint8Array)[]) => { const o = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; };
const u16 = (v: number) => [(v >> 8) & 255, v & 255];
const u32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const le16 = (v: number) => [v & 255, (v >> 8) & 255];
const le32 = (v: number) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
const ip = (s: string) => s.split('.').map(Number);
const str = (s: string) => [...new TextEncoder().encode(s)];
const eth = (et: number, p: Uint8Array | number[]) => B([2, 0, 0, 0, 0, 2], [2, 0, 0, 0, 0, 1], u16(et), p);
const ipv4 = (src: string, dst: string, proto: number, p: Uint8Array | number[], o: { tot?: number; mf?: boolean } = {}) =>
  B([0x45, 0], u16(o.tot ?? 20 + p.length), u16(1), u16(o.mf ? 0x2000 : 0), [64, proto, 0, 0], ip(src), ip(dst), p);
const v6 = (last: number) => [0x20, 0x01, 0x0d, 0xb8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, last];
const tcp = (sp: number, dp: number, seq: number, flags: number, p: number[] | Uint8Array = []) => B(u16(sp), u16(dp), u32(seq), u32(1), [0x50, flags], u16(65535), [0, 0, 0, 0], p);
const udp = (sp: number, dp: number, p: number[] | Uint8Array, len?: number) => B(u16(sp), u16(dp), u16(len ?? 8 + p.length), [0, 0], p);
/** classic pcap, little-endian; nano: nanosecond times */
const pcap = (pk: { t?: number; frac?: number; data: Uint8Array; orig?: number }[], nano = false) =>
  B([...le32(nano ? 0xa1b23c4d : 0xa1b2c3d4), ...le16(2), ...le16(4), ...le32(0), ...le32(0), ...le32(65535), ...le32(1)],
    ...pk.map(p => B([...le32(p.t ?? 1), ...le32(p.frac ?? 0), ...le32(p.data.length), ...le32(p.orig ?? p.data.length)], p.data)));
const pad4 = (b: number[]) => { const o = [...b]; while (o.length % 4) o.push(0); return o; };
const opt = (code: number, v: number[]) => [...le16(code), ...le16(v.length), ...pad4(v)];
const block = (type: number, body: number[]) => { const len = 12 + body.length; return [...le32(type), ...le32(len), ...body, ...le32(len)]; };
const shb = () => block(0x0a0d0d0a, [...le32(0x1a2b3c4d), ...le16(1), ...le16(0), 255, 255, 255, 255, 255, 255, 255, 255]);
const idb = (link: number, opts: number[][] = [], snap = 0) => block(1, [...le16(link), 0, 0, ...le32(snap), ...(opts.length ? [...opts.flat(), 0, 0, 0, 0] : [])]);
const epb = (ifn: number, ts: number, data: Uint8Array, orig?: number) => block(6, [...le32(ifn), ...le32(0), ...le32(ts), ...le32(data.length), ...le32(orig ?? data.length), ...pad4([...data])]);
const isb = (ifn: number, drops: number) => block(5, [...le32(ifn), 0, 0, 0, 0, 0, 0, 0, 0, ...opt(5, [...le32(drops), 0, 0, 0, 0]), 0, 0, 0, 0]);
const ng = (...blocks: number[][]) => new Uint8Array(blocks.flat());

// HTTP/2 and HPACK
const hInt = (v: number, prefix: number, first: number) => { const m = (1 << prefix) - 1; if (v < m) return [first | v]; const o = [first | m]; v -= m; while (v >= 128) { o.push((v & 127) | 128); v >>= 7; } o.push(v); return o; };
const hStr = (s: string) => [...hInt(s.length, 7, 0), ...str(s)];
const litIncIdx = (idx: number, v: string) => [...hInt(idx, 6, 0x40), ...hStr(v)];
const indexed = (idx: number) => hInt(idx, 7, 0x80);
const frame = (type: number, flags: number, sid: number, p: number[]) => [...u32(p.length).slice(1), type, flags, ...u32(sid), ...p];
const PREFACE = str('PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n');
const SETTINGS = frame(4, 0, 0, []);
/** a request: GET (2) or POST (3), scheme http, a new path and authority (path at 62 after, authority at 62, path 63) */
const req = (sid: number, path: string, method = 3) => frame(1, 4, sid, [...indexed(method), ...indexed(7), ...litIncIdx(4, path), ...litIncIdx(1, 'nf.example:7777')]);
const rsp = (sid: number, status: string) => frame(1, 4, sid, litIncIdx(8, status));

function sbi() {
  let c = 1000, s = 5000;
  return {
    c2s: (p: number[], seq?: number) => { const q = seq ?? c; if (seq === undefined) c += p.length; return eth(0x0800, ipv4('192.0.2.10', '192.0.2.20', 6, tcp(40000, 7777, q, 0x18, p))); },
    s2c: (p: number[]) => { const q = s; s += p.length; return eth(0x0800, ipv4('192.0.2.20', '192.0.2.10', 6, tcp(7777, 40000, q, 0x18, p))); },
  };
}
const sbiLines = (pk: Uint8Array[]) => readCapture('x.pcap', pcap(pk.map((data, k) => ({ t: k + 1, data })))).rows.flatMap(r => r.layers.filter(l => /^(SBI|HTTP\/2)/.test(l)));

describe('pcapng files', () => {
  const frameUdp = eth(0x0800, ipv4('192.0.2.1', '192.0.2.2', 17, udp(1000, 2000, [1, 2, 3, 4])));
  it('a packet block claiming 2^31 captured bytes is said to be broken, and the packets before it are kept (PT-061)', () => {
    const bad = new Uint8Array(epb(0, 2, frameUdp));
    new DataView(bad.buffer).setUint32(8 + 12, 0x80000000, true);
    const c = readCapture('x.pcapng', B(ng(shb(), idb(1), epb(0, 1, frameUdp)), bad));
    expect(c.rows.length).toBe(2);
    expect(c.rows[0].bad).toBe('');
    expect(c.rows[1].bad).toBe('says 2147483648 bytes captured, the block holds 48');
  });
  it('names each packet by the interfaces of its own section (PT-227)', () => {
    const name = (s: string) => opt(2, str(s));
    const c = readCapture('x.pcapng', ng(shb(), idb(1, [name('first-eth0')]), idb(1, [name('first-eth1')]), epb(1, 1, frameUdp), shb(), idb(101, [name('second-tun0')]), epb(0, 2, ipv4('198.51.100.1', '198.51.100.2', 17, udp(5, 6, [9])))));
    expect(c.rows.map(r => c.ifaces[r.ifn])).toEqual(['first-eth1', 'second-tun0']);
  });
  it('counts drops from statistics blocks as running totals (PT-228)', () => {
    expect(readCapture('x.pcapng', ng(shb(), idb(1), epb(0, 1, frameUdp), isb(0, 10), epb(0, 2, frameUdp), isb(0, 25))).drops).toBe(25);
  });
  it('takes no FCS off a frame cut by the snap length (PT-230)', () => {
    const full = B(eth(0x0800, ipv4('192.0.2.1', '192.0.2.2', 6, tcp(40000, 443, 1, 0x10, new Array(1000).fill(0)))), [1, 2, 3, 4]);
    const c = readCapture('x.pcapng', ng(shb(), idb(1, [opt(13, [4])], 54), epb(0, 1, full.subarray(0, 54), full.length)));
    expect(c.rows[0].layers.join(' ')).toContain('TCP 40000 → 443 [ACK] seq 1 ack 1');
    /* a whole frame still has its FCS taken off */
    const w = readCapture('x.pcapng', ng(shb(), idb(1, [opt(13, [4])]), epb(0, 1, B(frameUdp, [9, 9, 9, 9]))));
    expect(w.rows[0].layers.at(-1)).toBe('UDP 1000 → 2000');
  });
});

describe('times', () => {
  it('keeps nanoseconds between packets exact, and says the capture keeps them (PT-229)', () => {
    const f = eth(0x0800, ipv4('192.0.2.1', '192.0.2.2', 17, udp(1, 2, [])));
    const c = readCapture('x.pcap', pcap([{ t: 1700000000, frac: 1, data: f }, { t: 1700000000, frac: 1500, data: f }, { t: 1700000000, frac: 139_584, data: f }, { t: 1700000001, frac: 2_500_001, data: f }], true));
    expect(c.nano).toBe(true);
    expect(c.rows.map(r => r.t!.toFixed(9))).toEqual(['0.000000000', '0.000001499', '0.000139583', '1.002500000']);
    expect(c.rows[2].t!.toFixed(6)).toBe('0.000140');
    expect(readCapture('x.pcap', pcap([{ data: f }])).nano).toBe(false);
  });
  it('keeps the capture start, to show the time of day (PT-470)', () => {
    const f = eth(0x0800, ipv4('192.0.2.1', '192.0.2.2', 17, udp(1, 2, [])));
    const c = readCapture('x.pcap', pcap([{ t: 1700000000, frac: 250_000, data: f }, { t: 1700000001, frac: 750_000, data: f }]));
    expect(c.start).toEqual({ sec: 1700000000, ns: 250_000_000 });
    const d = new Date(1700000001750);
    const off = -d.getTimezoneOffset(), p = (n: number) => String(n).padStart(2, '0');
    expect(wallClock(c.start!, c.rows[1].t!, 6)).toBe(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.750000 UTC${off < 0 ? '-' : '+'}${p(Math.floor(Math.abs(off) / 60))}:${p(Math.abs(off) % 60)}`);
  });
});

describe('header lines', () => {
  const line = (fr: Uint8Array, whole = true) => headers(fr, 1, 0, whole);
  const dnsHdr = (flags: number) => [...u16(0x1234), ...u16(flags), 0, 1, 0, 0, 0, 0, 0, 0];
  it('reads DNS queries with the AD or CD bit, and not one with the Z bit (PT-226)', () => {
    for (const fl of [0x0120, 0x0110]) expect(line(eth(0x0800, ipv4('192.0.2.1', '192.0.2.53', 17, udp(40000, 53, dnsHdr(fl))))).line).toContain('DNS query id 4660');
    expect(line(eth(0x0800, ipv4('192.0.2.1', '192.0.2.53', 17, udp(40000, 53, dnsHdr(0x0140))))).line).toContain('not a DNS message');
  });
  it('says nothing of the UDP length in a first fragment (PT-232)', () => {
    const f = ipv4('192.0.2.1', '192.0.2.2', 17, udp(1000, 2000, [], 40), { mf: true });
    expect(line(B(eth(0x0800, f), new Array(60 - 14 - f.length).fill(0))).line).not.toContain('UDP length');
  });
  it('says when a length field runs past a frame captured whole (PT-231)', () => {
    const a = line(eth(0x0800, ipv4('192.0.2.1', '192.0.2.2', 17, udp(1000, 2000, [1, 2, 3, 4]), { tot: 1500 })));
    expect(a.layers[1]).toBe('IPv4 192.0.2.1 → 192.0.2.2 ttl 64 len 1500 (the frame holds 32 bytes)');
    expect(a.bad).toBe('says its IPv4 total length is 1500, the frame holds 32 bytes');
    const p6 = B([0x60, 0, 0, 0], u16(1500), [17, 64], v6(1), v6(2), udp(1000, 2000, [1, 2, 3, 4]));
    expect(line(eth(0x86dd, p6)).bad).toBe('says its IPv6 payload length is 1500, the frame holds 12 bytes');
    const t = tcp(1, 2, 0, 0x02); t[12] = 0xf0;
    expect(line(eth(0x0800, ipv4('192.0.2.1', '192.0.2.2', 6, t))).bad).toBe('says its TCP header is 60 bytes, the segment holds 20');
    /* a frame cut by the snap length is short by design: nothing said */
    expect(line(eth(0x0800, ipv4('192.0.2.1', '192.0.2.2', 17, udp(1000, 2000, [1, 2, 3, 4]), { tot: 1500 })), false).bad).toBe('');
  });
});

describe('PFCP', () => {
  const pfcp = (mt: number, seq: number, ies: number[]) => { const body = [0, 0, 0, 0, 0, 0, 0x11, 0x22, ...u32(seq << 8), ...ies]; return [0x21, mt, ...u16(body.length), ...body]; };
  const ie = (t: number, v: number[]) => [...u16(t), ...u16(v.length), ...v];
  const send = (msg: number[]) => eth(0x0800, ipv4('192.0.2.30', '192.0.2.40', 17, udp(8805, 8805, msg)));
  it('names an IE that runs past the message end, and shows no value for it (PT-233)', () => {
    const c = readCapture('x.pcap', pcap([{ data: send(pfcp(51, 78, [...ie(19, [1]), ...u16(60), ...u16(400), 2, 0, 0])) }]));
    expect(c.rows[0].layers.at(-1)).toBe('PFCP Session Establishment Response · SEID 0x0000000000001122 · seq 78 · Cause 1 (Request accepted) · Node ID says 400 bytes, 3 are there (damaged)');
  });
  it('shows what a message cut by the snap length holds (PT-467)', () => {
    const fr = send(pfcp(50, 79, [...ie(60, [0, ...ip('192.0.2.30')]), ...new Array(300).fill(0)]));
    const c = readCapture('x.pcap', pcap([{ data: fr.subarray(0, 96), orig: fr.length }]));
    expect(c.rows[0].proto).toBe('PFCP');
    expect(c.rows[0].layers.at(-1)).toBe('PFCP Session Establishment Request · SEID 0x0000000000001122 · seq 79 · Node ID 192.0.2.30 · cut short (54 of 325 bytes captured)');
  });
});

describe('SBI (HTTP/2) over TCP', () => {
  it('names a reply by its request when the server spoke first (PT-224)', () => {
    const { c2s, s2c } = sbi();
    const got = sbiLines([s2c(SETTINGS), c2s([...PREFACE, ...SETTINGS]), c2s(req(1, '/nausf-auth/v1/ue-authentications')), s2c(rsp(1, '201'))]);
    expect(got).toContain('SBI 201 to /nausf-auth/v1/ue-authentications · stream 1');
  });
  it('reads a retransmitted header block once, so the header table stays in step (PT-221)', () => {
    const { c2s } = sbi();
    const p0 = c2s([...PREFACE, ...SETTINGS]), r0 = c2s(req(1, '/nnrf-nfm/v1/nf-instances/0001'));
    const r1 = req(3, '/nsmf-pdusession/v1/sm-contexts'), a = c2s(r1), seq = 1000 + PREFACE.length + SETTINGS.length + req(1, '/nnrf-nfm/v1/nf-instances/0001').length;
    const again = c2s(r1, seq);
    const b = c2s(frame(1, 4, 5, [...indexed(2), ...indexed(7), ...indexed(65), ...indexed(62)]));
    const got = sbiLines([p0, r0, a, again, b]);
    expect(got).toContain('HTTP/2 bytes sent again (a TCP retransmission, read once)');
    expect(got.at(-1)).toBe('SBI GET /nnrf-nfm/v1/nf-instances/0001 (NRF NF management) · stream 5');
  });
  it('joins a HEADERS frame split over two segments (PT-222)', () => {
    const { c2s } = sbi();
    const first = req(1, '/namf-comm/v1/ue-contexts/imsi-001010000000002/n1-n2-messages'), half = Math.floor(first.length / 2);
    const got = sbiLines([c2s([...PREFACE, ...SETTINGS]), c2s(first.slice(0, half)), c2s(first.slice(half)), c2s(frame(1, 4, 3, [...indexed(3), ...indexed(7), ...indexed(63), ...indexed(62)]))]);
    expect(got).toContain('SBI POST /namf-comm/v1/ue-contexts/imsi-001010000000002/n1-n2-messages (AMF communication) · stream 1');
    expect(got.at(-1)).toBe('SBI POST /namf-comm/v1/ue-contexts/imsi-001010000000002/n1-n2-messages (AMF communication) · stream 3');
  });
  it('reads HEADERS and CONTINUATION as one header block (PT-223)', () => {
    const { c2s } = sbi();
    const blk = [...indexed(2), ...indexed(7), ...litIncIdx(4, '/nnrf-disc/v1/nf-instances?target-nf-type=SMF'), ...litIncIdx(1, 'nrf.example:7777')];
    const got = sbiLines([c2s([...PREFACE, ...SETTINGS]), c2s([...frame(1, 0, 1, blk.slice(0, 6)), ...frame(9, 4, 1, blk.slice(6))])]);
    expect(got.at(-1)).toBe('SBI GET /nnrf-disc/v1/nf-instances (NRF discovery) · stream 1');
  });
  it('keeps a busy connection when more than 2000 others come and go (PT-225)', () => {
    let seq = 1;
    const busy = (p: number[]) => { const f = eth(0x0800, ipv4('192.0.2.10', '192.0.2.20', 6, tcp(40000, 7777, seq, 0x18, p))); seq += p.length; return f; };
    const again = (sid: number) => busy(frame(1, 4, sid, [...indexed(2), ...indexed(7), ...indexed(63), ...indexed(62)]));
    const pk = [busy([...PREFACE, ...SETTINGS, ...frame(1, 4, 1, [...indexed(2), ...indexed(7), ...litIncIdx(4, '/nudm-sdm/v2/imsi-001010000000001/am-data'), ...litIncIdx(1, 'udm.example:7777')])])];
    for (let k = 0; k < 2001; k++) {
      pk.push(eth(0x0800, ipv4(`198.51.100.${1 + (k % 250)}`, '192.0.2.20', 6, tcp(30000 + Math.floor(k / 250), 7777, 1, 0x18, [...PREFACE, ...SETTINGS]))));
      if (k % 100 === 0) pk.push(again(3 + 2 * (k / 100)));
    }
    pk.push(again(99));
    const c = readCapture('x.pcap', pcap(pk.map(data => ({ data }))));
    expect(c.rows.at(-1)!.layers.at(-1)).toBe('SBI GET /nudm-sdm/v2/imsi-001010000000001/am-data (UDM subscriber data) · stream 99');
  });
});

describe('display filters', () => {
  const dns = (flags: number) => [0, 7, ...u16(flags), 0, 1, 0, flags & 0x8000 ? 1 : 0, 0, 0, 0, 0, 0];
  const c = readCapture('x.pcap', pcap([
    eth(0x0800, ipv4('10.0.0.1', '10.0.0.2', 6, tcp(40000, 80, 1, 0x02))),
    eth(0x0800, ipv4('10.0.0.2', '10.0.0.1', 6, tcp(80, 40000, 9, 0x12))),
    eth(0x0800, ipv4('10.0.0.1', '192.0.2.53', 17, udp(5000, 53, dns(0x0100)))),
    eth(0x0800, ipv4('192.0.2.53', '10.0.0.1', 17, udp(53, 5000, dns(0x8180)))),
    eth(0x86dd, B([0x60, 0, 0, 0], u16(9), [17, 64], v6(1), v6(2), udp(1000, 2000, [1]))),
  ].map(data => ({ data }))));
  const run = (q: string) => { const t = compileFilter(q); return 'error' in t ? t : c.rows.filter(r => t(fieldsOf(r))).map(r => r.n); };
  it('gives queries dns.flags.response 0 (PT-234)', () => {
    expect(run('dns.flags.response == 0')).toEqual([3]);
    expect(run('dns.flags.response == 1')).toEqual([4]);
  });
  it('names an unknown field or protocol instead of matching nothing (PT-363)', () => {
    expect(run('ip.proto == 17')).toEqual({ error: 'ip.proto is not a field PDFBrick reads' });
    expect(run('tcp.analysis.retransmission')).toEqual({ error: 'tcp.analysis.retransmission is not a field PDFBrick reads' });
    expect(run('tcpp')).toEqual({ error: 'tcpp is not a protocol PDFBrick reads' });
    expect(run('ip.scr == 10.0.0.1')).toEqual({ error: 'ip.scr is not a field PDFBrick reads' });
    expect(run('udp && ipv6')).toEqual([5]);
    expect(readColourRules('@Bad TCP@tcp.analysis.flags && !tcp.analysis.window_update@[0,0,0][0,0,0]\n@TCP@tcp@[0,0,0][0,0,0]').skipped).toEqual(['Bad TCP']);
  });
  it('takes words and host names shown in the list as words to look for (PT-364)', () => {
    for (const q of ['not read', 'cut short', 'smf.example.net', 'example.com', 'nsmf-pdusession v1.sm-contexts', 'vlan 100']) expect(looksLikeFilter(q), q).toBe(false);
    for (const q of ['tcp and udp', 'not tcp', 'ip.addr == 10.0.0.1', 'tcp.analysis.flags', '!dns', 'ip.src in {10.0.0.1..10.0.0.2}']) expect(looksLikeFilter(q), q).toBe(true);
  });
  it('compares addresses in a range of a set (PT-468)', () => {
    expect(run('ip.src in {10.0.0.1..10.0.0.2}')).toEqual([1, 2, 3]);
    expect(run('ipv6.addr in {2001:db8::2..2001:db8::9}')).toEqual([5]);
    expect(run('ip.src in {10.0.0.9..10.0.0.1}')).toEqual({ error: '10.0.0.9..10.0.0.1 runs backwards' });
  });
});
