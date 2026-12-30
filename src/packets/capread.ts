// Packet captures (pcap / pcapng): headers only, never payloads. Ported from topogram's capture reader (capread, audited
// as PCA-001..160) with Adeeb's permission. A file that breaks its format is said to be damaged where it breaks, never
// read on as if whole; an odd but readable thing is a note; a packet whose headers break their own rules says so instead
// of showing ports that are not there. Payload bytes are stepped over, never shown.
import { SBI_PORT, isPreface } from './core5g';

/** t: seconds since 1970 (a double, for a glance); tns: the same in whole nanoseconds, exact, for times between packets. */
export interface Pkt { t: number | null; tns: bigint | null; fr: Uint8Array; orig: number; link: number | null; meta: { sec: number; ifn: number; dir: string; bad: string; fcs: number } }
export type Rec =
  | { k: 'pkt'; p: Pkt }
  | { k: 'damaged' | 'note'; why: string }
  | { k: 'drops'; n: bigint; sec: number; ifn: number; kind: 'if' | 'os' }
  | { k: 'iface'; sec: number; ifn: number; link: number; name: string; desc: string; snap: number; nano: boolean }
  | { k: 'comment'; n: number }
  | { k: 'format'; kind: 'pcap' | 'pcapng'; link?: number; nano?: boolean };

export const LINKS: Record<number, string> = {
  0: 'loopback (BSD null)', 1: 'Ethernet', 9: 'PPP', 101: 'raw IP', 105: '802.11 Wi-Fi', 108: 'loopback (OpenBSD)', 113: 'Linux cooked',
  127: '802.11 Wi-Fi with radiotap', 163: '802.11 Wi-Fi with AVS', 192: '802.11 Wi-Fi with PPI', 228: 'raw IPv4', 229: 'raw IPv6', 276: 'Linux cooked v2',
};
const WIFI = [105, 127, 163, 192];
const ETH: Record<number, string> = {
  0x0800: 'IPv4', 0x86dd: 'IPv6', 0x0806: 'ARP', 0x8847: 'MPLS', 0x8848: 'MPLS multicast', 0x88cc: 'LLDP', 0x8809: 'Slow protocols',
  0x8902: 'CFM', 0x88f7: 'PTP', 0x88e5: 'MACsec', 0x888e: 'EAPOL', 0x8863: 'PPPoE discovery', 0x8864: 'PPPoE', 0x88a8: 'S-VLAN',
  0x8100: 'VLAN', 0x9100: 'VLAN', 0x22f3: 'TRILL', 0x893a: 'IEEE 1905', 0x8035: 'RARP', 0x88b5: 'local experimental', 0x6558: 'Ethernet',
};
export const IPP: Record<number, string> = {
  1: 'ICMP', 2: 'IGMP', 4: 'IPv4-in-IP', 6: 'TCP', 17: 'UDP', 41: 'IPv6-in-IP', 46: 'RSVP', 47: 'GRE', 50: 'ESP', 51: 'AH', 58: 'ICMPv6',
  89: 'OSPF', 103: 'PIM', 112: 'VRRP', 115: 'L2TP', 132: 'SCTP', 137: 'MPLS-in-IP',
};
export const PORTS: Record<number, string> = {
  53: 'DNS', 67: 'DHCP', 68: 'DHCP', 123: 'NTP', 161: 'SNMP', 162: 'SNMP trap', 500: 'IKE', 4500: 'NAT-T', 514: 'syslog', 646: 'LDP',
  179: 'BGP', 22: 'SSH', 23: 'Telnet', 49: 'TACACS+', 1812: 'RADIUS', 1813: 'RADIUS accounting', 1645: 'RADIUS', 1646: 'RADIUS accounting',
  830: 'NETCONF', 57400: 'gNMI', 443: 'HTTPS', 80: 'HTTP', 69: 'TFTP', 21: 'FTP', 2152: 'GTP-U', 2123: 'GTP-C', 3784: 'BFD', 4784: 'BFD multihop',
  3503: 'MPLS ping (LSP ping)', 319: 'PTP', 320: 'PTP', 4789: 'VXLAN', 6081: 'Geneve', 5353: 'mDNS', 36412: 'S1AP', 38412: 'NGAP', 8805: 'PFCP',
  2905: 'M3UA', 3868: 'Diameter', 5060: 'SIP', 1701: 'L2TP', 1194: 'OpenVPN', 6343: 'sFlow', 2055: 'NetFlow', 4739: 'IPFIX', 4189: 'PCEP', 862: 'TWAMP',
};
const BIG = 1 << 28;
const NG = [0x0a, 0x0d, 0x0d, 0x0a];

/** Reads a byte array the way the Python reader reads a file. */
class Src {
  i = 0;
  constructor(readonly b: Uint8Array) {}
  read(n: number) { const out = this.b.subarray(this.i, Math.min(this.b.length, this.i + n)); this.i += out.length; return out; }
}
const eq = (a: Uint8Array, b: number[]) => a.length === b.length && b.every((x, k) => a[k] === x);
const cat = (a: Uint8Array, b: Uint8Array) => { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
const dv = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const anyNonZero = (b: Uint8Array) => b.some(x => x !== 0);

// ------------------------------------------------------------------ files
export function* records(bytes: Uint8Array): Generator<Rec> {
  const f = new Src(bytes);
  const head = f.read(4);
  if (head.length < 4) { yield { k: 'damaged', why: head.length ? 'the file is shorter than a capture header' : 'the file is empty' }; return; }
  const magic = [...head].map(x => x.toString(16).padStart(2, '0')).join('');
  const classic: Record<string, [boolean, number]> = { a1b2c3d4: [false, 1e-6], d4c3b2a1: [true, 1e-6], a1b23c4d: [false, 1e-9], '4d3cb2a1': [true, 1e-9] };
  if (classic[magic]) yield* classicFile(f, ...classic[magic]);
  else if (eq(head, NG)) yield* pcapng(f, head);
  else yield { k: 'damaged', why: 'not a pcap / pcapng file' };
}

function* classicFile(f: Src, le: boolean, res: number): Generator<Rec> {
  const rest = f.read(20);
  if (rest.length < 20) { yield { k: 'damaged', why: `the file header is cut (${4 + rest.length} of 24 bytes)` }; return; }
  const v = dv(rest);
  const vmaj = v.getUint16(0, le), vmin = v.getUint16(2, le), snap = v.getUint32(12, le), lt = v.getUint32(16, le);
  if (vmaj !== 2) { yield { k: 'damaged', why: `pcap version ${vmaj}.${vmin} - only 2.x is read` }; return; }
  const link = lt & 0xffff;
  const fcs = lt & 0x04000000 ? ((lt >>> 28) & 0xf) * 2 : 0;
  yield { k: 'format', kind: 'pcap', link, nano: res < 1e-6 };
  if (lt >>> 16 && !fcs) yield { k: 'note', why: `the file's link type field has bits set that are not defined (0x${lt.toString(16).padStart(8, '0')}) - read as ${LINKS[link] ?? `link ${link}`}` };
  yield { k: 'iface', sec: 0, ifn: 0, link, name: '', desc: '', snap, nano: res < 1e-6 };
  let n = 0;
  const unit = res >= 1e-6 ? 1_000_000 : 1_000_000_000;
  for (;;) {
    const h = f.read(16);
    if (h.length < 16) { if (h.length) yield { k: 'damaged', why: `the file ends inside a packet header after packet ${n} (${h.length} of 16 bytes)` }; return; }
    const hv = dv(h);
    const sec = hv.getUint32(0, le), frac = hv.getUint32(4, le), incl = hv.getUint32(8, le), orig = hv.getUint32(12, le);
    if (incl > BIG) { yield { k: 'damaged', why: `packet ${n + 1} claims ${incl} bytes - reading stopped there` }; return; }
    const fr = f.read(incl);
    if (fr.length < incl) { yield { k: 'damaged', why: `the file ends inside packet ${n + 1} (${fr.length} of ${incl} bytes)` }; return; }
    n++;
    let bad = '';
    if (snap && incl > snap) yield { k: 'note', why: `packet ${n} holds ${incl} bytes - more than the file's snap length (${snap})` };
    if (incl > orig) bad = `holds ${incl} bytes but says it was ${orig} on the wire`;
    const meta = { sec: 0, ifn: 0, dir: '', bad, fcs };
    if (frac >= unit) {
      yield { k: 'note', why: `packet ${n} has a fraction of a second of ${frac} (${unit > 1_000_000 ? 'ns' : 'us'}) - its time is not read` };
      yield { k: 'pkt', p: { t: null, tns: null, fr, orig, link, meta } };
      continue;
    }
    yield { k: 'pkt', p: { t: sec + frac / unit, tns: BigInt(sec) * 1_000_000_000n + BigInt(unit === 1_000_000 ? frac * 1000 : frac), fr, orig, link, meta } };
  }
}

function opts(body: Uint8Array, j: number, le: boolean, where: string): [[number, Uint8Array][], string] {
  const out: [number, Uint8Array][] = [];
  let note = '';
  const v = dv(body);
  let done = false;
  while (j + 4 <= body.length) {
    const oc = v.getUint16(j, le), ol = v.getUint16(j + 2, le);
    if (oc === 0) { if (anyNonZero(body.subarray(j + 4))) note = `${where}: data after its end-of-options mark - not read`; done = true; break; }
    if (j + 4 + ol > body.length) { note = `${where}: option ${oc} says ${ol} bytes, ${body.length - j - 4} are there - options not read from there`; done = true; break; }
    out.push([oc, body.subarray(j + 4, j + 4 + ol)]);
    j += 4 + ((ol + 3) & ~3);
  }
  if (!done && j < body.length && anyNonZero(body.subarray(j))) note = `${where}: options end in the middle of an option header`;
  return [out, note];
}

const MINLEN: Record<number, number> = { 1: 8, 2: 20, 3: 4, 5: 12, 6: 20 };
const BLOCK_NAME: Record<number, string> = { 1: 'interface description', 2: 'packet block', 3: 'simple packet block', 5: 'statistics block', 6: 'packet block' };
interface Iface { sec: number; ifn: number; link: number; snap: number; name: string; desc: string; k10: number | null; k2: number | null; off: bigint; fcs: number }

/** Interfaces of all sections together: more than any capture has, and few enough to keep. */
const MAX_IFACES = 100_000;
function* pcapng(f: Src, first: Uint8Array): Generator<Rec> {
  let described = 0, sec = -1, le = true, ifaces: Iface[] = [], n = 0, comments = 0;
  const skipped = new Map<number, number>();
  let buf: Uint8Array = first;
  yield { k: 'format', kind: 'pcapng' };
  for (;;) {
    const h = cat(buf, f.read(8 - buf.length));
    buf = new Uint8Array(0);
    if (!h.length) break;
    if (h.length < 8) { yield { k: 'damaged', why: `the file ends with ${h.length} stray bytes after packet ${n}` }; break; }
    let bl: number, pre: Uint8Array;
    if (eq(h.subarray(0, 4), NG)) {
      const bom = f.read(4);
      if (eq(bom, [0x4d, 0x3c, 0x2b, 0x1a])) le = true;
      else if (eq(bom, [0x1a, 0x2b, 0x3c, 0x4d])) le = false;
      else { yield { k: 'damaged', why: `a section header after packet ${n} has no byte-order mark - reading stopped there` }; break; }
      bl = dv(h).getUint32(4, le); pre = cat(h, bom);
    } else { bl = dv(h).getUint32(4, le); pre = h; }
    const bt = dv(pre).getUint32(0, le);
    if (bl < 12 || bl > BIG) { yield { k: 'damaged', why: `a block after packet ${n} has an impossible length (${bl}) - reading stopped there` }; break; }
    if (bl % 4) { yield { k: 'damaged', why: `a block after packet ${n} is ${bl} bytes - not a multiple of 4 - reading stopped there` }; break; }
    const blk = cat(pre, f.read(bl - pre.length));
    if (blk.length < bl) { yield { k: 'damaged', why: `the file ends inside a block after packet ${n} (${blk.length} of ${bl} bytes)` }; break; }
    const tail = dv(blk).getUint32(blk.length - 4, le);
    if (tail !== bl) { yield { k: 'damaged', why: `a block after packet ${n} ends with a different length (${tail}) than it starts with (${bl}) - reading stopped there` }; break; }
    const body = blk.subarray(8, blk.length - 4), bv = dv(body);
    if (MINLEN[bt] && body.length < MINLEN[bt]) { yield { k: 'damaged', why: `a ${BLOCK_NAME[bt]} after packet ${n} is too short (${body.length} bytes) - reading stopped there` }; break; }
    if (bt === 0x0a0d0d0a) {
      if (body.length < 16) { yield { k: 'damaged', why: `a section header after packet ${n} is too short` }; break; }
      const vmaj = bv.getUint16(4, le), vmin = bv.getUint16(6, le);
      if (vmaj !== 1) { yield { k: 'damaged', why: `a section of pcapng version ${vmaj}.${vmin} after packet ${n} - only 1.x is read; reading stopped there` }; break; }
      sec++; ifaces = [];
      const [ops, note] = opts(body, 16, le, 'the section header');
      comments += ops.filter(([oc]) => oc === 1).length;
      if (note) yield { k: 'note', why: note };
      continue;
    }
    if (sec < 0) { yield { k: 'damaged', why: 'the file does not start with a section header' }; break; }
    if (bt === 1) {
      if (++described > MAX_IFACES) { yield { k: 'damaged', why: `it describes more than ${MAX_IFACES} interfaces - reading stopped after packet ${n}` }; break; }
      const link = bv.getUint16(0, le), snap = bv.getUint32(4, le);
      const info: Iface = { sec, ifn: ifaces.length, link, snap: snap || (1 << 30), name: '', desc: '', k10: 6, k2: null, off: 0n, fcs: 0 };
      let [ops, note] = opts(body, 8, le, `interface ${ifaces.length}`);
      let seen9 = false;
      for (const [oc, v] of ops) {
        if (oc === 2) info.name = new TextDecoder().decode(v).replace(/\0+$/, '').slice(0, 60);
        else if (oc === 3) info.desc = new TextDecoder().decode(v).replace(/\0+$/, '').slice(0, 80);
        else if (oc === 9) {
          if (v.length !== 1) { note ||= `interface ${ifaces.length}: a time resolution option of ${v.length} bytes - microseconds used`; continue; }
          if (seen9) { note ||= `interface ${ifaces.length} gives its time resolution twice - the first is used`; continue; }
          seen9 = true;
          if (v[0] & 0x80) { info.k2 = v[0] & 0x7f; info.k10 = null; } else info.k10 = v[0];
        } else if (oc === 14 && v.length === 8) info.off = dv(v).getBigInt64(0, le);
        else if (oc === 13 && v.length === 1) info.fcs = v[0];
        else if (oc === 1) comments++;
      }
      if (note) yield { k: 'note', why: note };
      ifaces.push(info);
      yield { k: 'iface', sec, ifn: info.ifn, link, name: info.name, desc: info.desc, snap: info.snap, nano: info.k10 !== null ? info.k10 > 6 : info.k2! > 19 };
      continue;
    }
    if (bt === 6 || bt === 2 || bt === 3) {
      n++;
      if (bt === 3) {
        const orig = bv.getUint32(0, le);
        if (!ifaces.length) {
          yield { k: 'note', why: `packet ${n} (a simple packet block) comes before any interface is described` };
          yield { k: 'pkt', p: { t: null, tns: null, fr: new Uint8Array(0), orig, link: null, meta: { sec, ifn: 0, dir: '', bad: 'no interface described for it', fcs: 0 } } };
          continue;
        }
        const ifc = ifaces[0], want = Math.min(orig, ifc.snap), have = body.length - 4;
        const bad = have >= want ? '' : `says ${want} bytes, the block holds ${have}`;
        yield { k: 'pkt', p: { t: null, tns: null, fr: body.subarray(4, 4 + Math.min(want, have)), orig, link: ifc.link, meta: { sec, ifn: 0, dir: '', bad, fcs: ifc.fcs } } };
        continue;
      }
      let ifn: number, th: number, tl: number, cap: number, orig: number;
      if (bt === 6) { ifn = bv.getUint32(0, le); th = bv.getUint32(4, le); tl = bv.getUint32(8, le); cap = bv.getUint32(12, le); orig = bv.getUint32(16, le); }
      else { ifn = bv.getUint16(0, le); th = bv.getUint32(4, le); tl = bv.getUint32(8, le); cap = bv.getUint32(12, le); orig = bv.getUint32(16, le); }
      const meta = { sec, ifn, dir: '', bad: '', fcs: 0 };
      if (ifn >= ifaces.length) { meta.bad = `names interface ${ifn} - this section describes ${ifaces.length}`; yield { k: 'pkt', p: { t: null, tns: null, fr: new Uint8Array(0), orig, link: null, meta } }; continue; }
      const ifc = ifaces[ifn];
      meta.fcs = ifc.fcs;
      const have = body.length - 20;
      if (cap > have) { meta.bad = `says ${cap} bytes captured, the block holds ${have}`; cap = have; }
      else if (cap > ifc.snap) yield { k: 'note', why: `packet ${n} holds ${cap} bytes - more than its interface's snap length (${ifc.snap})` };
      if (cap > orig && !meta.bad) meta.bad = `holds ${cap} bytes but says it was ${orig} on the wire`;
      // the options start after the packet bytes, padded to 4; worked out after cap is held to the block (a length of
      // 2^31 or more would overflow 32-bit arithmetic and point before the block)
      const oj = 20 + Math.ceil(cap / 4) * 4;
      const [ops, note] = oj < body.length ? opts(body, oj, le, `packet ${n}`) : [[], ''] as [[number, Uint8Array][], string];
      if (note) yield { k: 'note', why: note };
      for (const [oc, v] of ops) {
        if (oc === 2 && v.length === 4) meta.dir = ({ 1: 'in', 2: 'out' } as Record<number, string>)[dv(v).getUint32(0, le) & 3] ?? '';
        else if (oc === 1) comments++;
      }
      const tk = (BigInt(th) << 32n) | BigInt(tl);
      let ns: bigint;
      if (ifc.k10 !== null) { const k = ifc.k10; ns = k <= 9 ? tk * 10n ** BigInt(9 - k) : tk / 10n ** BigInt(k - 9); }
      else ns = (tk * 1_000_000_000n) >> BigInt(ifc.k2!);
      ns += ifc.off * 1_000_000_000n;
      yield { k: 'pkt', p: { t: Number(ns) / 1e9, tns: ns, fr: body.subarray(20, 20 + cap), orig, link: ifc.link, meta } };
      continue;
    }
    if (bt === 5) {
      const ifn = bv.getUint32(0, le);
      if (ifn >= ifaces.length) { yield { k: 'note', why: `drop counts for interface ${ifn}, which this section does not describe - not counted` }; continue; }
      const [ops, note] = opts(body, 12, le, `the statistics of interface ${ifn}`);
      if (note) yield { k: 'note', why: note };
      for (const [oc, v] of ops) {
        if (oc === 5 || oc === 7) {
          if (v.length !== 8) { yield { k: 'note', why: `a drop count of interface ${ifn} is ${v.length} bytes, not 8 - not counted` }; continue; }
          yield { k: 'drops', n: dv(v).getBigUint64(0, le), sec, ifn, kind: oc === 5 ? 'if' : 'os' };
        } else if (oc === 1) comments++;
      }
      continue;
    }
    skipped.set(bt, (skipped.get(bt) ?? 0) + 1);
  }
  if (skipped.size) {
    const names: Record<number, string> = { 4: 'name resolution', 10: 'decryption secrets', 0xbad: 'custom', 0x40000bad: 'custom' };
    yield { k: 'note', why: 'blocks not read: ' + [...skipped].sort((a, b) => a[0] - b[0]).map(([t, c]) => `${c} ${names[t] ?? `of type 0x${t.toString(16)}`}`).join(', ') };
  }
  if (comments) yield { k: 'comment', n: comments };
}

// ------------------------------------------------------------------ one frame's headers
class Cut extends Error {}
class Bad extends Error {}
const u8 = (b: Uint8Array, i: number, end: number) => { if (i + 1 > end) throw new Cut(); return b[i]; };
const u16 = (b: Uint8Array, i: number, end: number) => { if (i + 2 > end) throw new Cut(); return (b[i] << 8) | b[i + 1]; };
const u32 = (b: Uint8Array, i: number, end: number) => { if (i + 4 > end) throw new Cut(); return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0; };
const hex = (n: number, w: number) => n.toString(16).padStart(w, '0');
const mac = (b: Uint8Array, i: number) => Array.from(b.subarray(i, i + 6), x => hex(x, 2)).join(':');
const ip4 = (b: Uint8Array, i: number) => `${b[i]}.${b[i + 1]}.${b[i + 2]}.${b[i + 3]}`;
/** An IPv6 address written the short way (RFC 5952): the longest run of zero groups becomes ::. */
export function ip6(b: Uint8Array, i: number) {
  const g = Array.from({ length: 8 }, (_, k) => (b[i + 2 * k] << 8) | b[i + 2 * k + 1]);
  let best = -1, bestLen = 0;
  for (let k = 0; k < 8;) { if (g[k]) { k++; continue; } let j = k; while (j < 8 && !g[j]) j++; if (j - k > bestLen && j - k > 1) { best = k; bestLen = j - k; } k = j; }
  const h = g.map(x => x.toString(16));
  if (best < 0) return h.join(':');
  return `${h.slice(0, best).join(':')}::${h.slice(best + bestLen).join(':')}`;
}

/** A signalling message found in the packet, for the 4G / 5G reader (mobile.ts). */
export interface Sig {
  kind: 's1ap' | 'ngap' | 'gtpc' | 'diameter' | 'pfcp' | 'sbi'; bytes: Uint8Array;
  /** sbi: the connection and direction, for its HTTP/2 header table, and the TCP sequence number of the bytes */
  conn?: string; seq?: number;
}

class H {
  L: string[] = []; src = ''; dst = ''; proto = ''; depth = 0; sig: Sig[] = [];
  /** what the headers break, for the row (only said of a frame captured whole: a cut frame is short by design) */
  bad = '';
  /** the IP packet is a first fragment (more fragments follow): its UDP length counts bytes that are not in it */
  frag = false;
  constructor(readonly whole: boolean) {}
  add(s: string) { this.L.push(s); }
}

export interface Headers { line: string; layers: string[]; src: string; dst: string; proto: string; sig: Sig[]; bad: string }

/** The header stack of one frame: each layer as a short line, and (src, dst, protocol). whole: the frame was captured
 *  whole (not cut by the snap length), so a length field that runs past it is the packet's own fault. */
export function headers(fr: Uint8Array, link: number | null, fcs = 0, whole = false): Headers {
  if (!fr.length) return { line: 'no bytes captured', layers: ['no bytes captured'], src: '', dst: '', proto: 'no bytes', sig: [], bad: '' };
  const end = fcs && fr.length > fcs ? fr.length - fcs : fr.length;
  const h = new H(whole);
  try {
    if (link === 1) eth(fr, 0, end, h);
    else if (link === 101 || link === 228 || link === 229) {
      const v = fr[0] >> 4, ok = { 101: [4, 6], 228: [4], 229: [6] }[link];
      if (!ok.includes(v)) { h.add(`${LINKS[link]} - version ${v} ${v !== 4 && v !== 6 ? 'is not IP' : 'is not what this link type carries'} (not read)`); h.proto = 'not IP'; }
      else ip(fr, 0, end, h, v);
    } else if (link === 0 || link === 108) {
      if (end < 4) throw new Cut();
      const le = fr[0] | (fr[1] << 8) | (fr[2] << 16) | (fr[3] << 24), be = u32(fr, 0, end);
      const fam = link === 108 ? be : le >>> 0 < 256 ? le >>> 0 : be;
      h.add(`loopback (family ${fam})`);
      if (fam === 2) ip(fr, 4, end, h, 4);
      else if ([10, 24, 28, 30].includes(fam)) ip(fr, 4, end, h, 6);
      else h.proto = 'loopback';
    } else if (link === 9) ppp(fr, fr[0] === 0xff && fr[1] === 0x03 ? 2 : 0, end, h);
    else if (link === 113) { h.add('Linux cooked'); ethertype(u16(fr, 14, end), fr, 16, end, h); }
    else if (link === 276) {
      const et = u16(fr, 0, end), ifx = u32(fr, 4, end), ptype = u8(fr, 10, end);
      h.add(`Linux cooked v2 (interface ${ifx}, ${({ 0: 'to this host', 1: 'broadcast', 2: 'multicast', 3: 'to another host', 4: 'sent' } as Record<number, string>)[ptype] ?? `type ${ptype}`})`);
      ethertype(et, fr, 20, end, h);
    } else if (link !== null && WIFI.includes(link)) { h.add(`${LINKS[link]} - not decoded here`); h.proto = '802.11'; }
    else if (link === null) { h.add('not read (no interface for it)'); h.proto = 'not read'; }
    else { h.add(`link type ${link} - not decoded here`); h.proto = `link ${link}`; }
  } catch (e) {
    if (e instanceof Bad) h.add(`(${e.message})`);
    else if (e instanceof Cut || e instanceof RangeError || e instanceof TypeError) h.add('(cut short)');
    else throw e;
  }
  return { line: h.L.join(' › '), layers: h.L, src: h.src, dst: h.dst, proto: h.proto || 'unknown', sig: h.sig, bad: h.bad };
}

function eth(b: Uint8Array, i: number, end: number, h: H): void {
  if (i + 14 > end) throw new Cut();
  if (!h.src) { h.src = mac(b, i + 6); h.dst = mac(b, i); }
  h.add(`Eth ${mac(b, i + 6)} → ${mac(b, i)}`);
  let et = u16(b, i + 12, end);
  i += 14;
  if (et <= 1500) {
    const dsap = u8(b, i, end), ssap = u8(b, i + 1, end);
    if (dsap === 0xaa && ssap === 0xaa) { et = u16(b, i + 6, end); h.add('LLC/SNAP'); i += 8; }
    else {
      const what = ({ 0x42: 'STP (802.1D)', 0xfe: 'OSI (IS-IS, CLNP)', 0xf0: 'NetBIOS', 0xe0: 'IPX' } as Record<number, string>)[dsap] ?? `802.3 LLC (DSAP 0x${hex(dsap, 2)})`;
      h.add(what); h.proto = dsap === 0x42 || dsap === 0xfe ? what.split(' (')[0] : '802.3 LLC';
      return;
    }
  }
  ethertype(et, b, i, end, h);
}

function ethertype(et: number, b: Uint8Array, i: number, end: number, h: H): void {
  let tags = 0;
  while (et === 0x8100 || et === 0x88a8 || et === 0x9100) {
    const tci = u16(b, i, end), pcp = tci >> 13, dei = (tci >> 12) & 1, vid = tci & 0xfff;
    h.add(`${et === 0x88a8 ? 'S-' : ''}VLAN ${vid}${pcp ? ` p${pcp}` : ''}${dei ? ' DE' : ''}`);
    et = u16(b, i + 2, end); i += 4;
    if (++tags > 8) throw new Bad('more than 8 VLAN tags');
  }
  if (et === 0x0800) return ip(b, i, end, h, 4, true);
  if (et === 0x86dd) return ip(b, i, end, h, 6, true);
  if (et === 0x8847 || et === 0x8848) return mpls(b, i, end, h);
  if (et === 0x0806) return arp(b, i, end, h);
  if (et === 0x8809) return slow(b, i, end, h);
  if (et === 0x88cc) return lldp(b, i, end, h);
  if (et === 0x888e) return eapol(b, i, end, h);
  if (et === 0x8902) return cfm(b, i, end, h);
  if (et === 0x88f7) return ptp(b, i, end, h, '');
  if (et === 0x88e5) return macsec(b, i, end, h);
  if (et === 0x8863 || et === 0x8864) return pppoe(et, b, i, end, h);
  if (et === 0x6558) return eth(b, i, end, h);
  const name = ETH[et] ?? `EtherType 0x${hex(et, 4)}`;
  h.add(name); h.proto = name;
}

const MPLS_RES: Record<number, string> = { 0: 'explicit null IPv4', 1: 'router alert', 2: 'explicit null IPv6', 3: 'implicit null', 7: 'entropy label indicator', 13: 'GAL', 14: 'OAM alert' };

function mpls(b: Uint8Array, i: number, end: number, h: H): void {
  const labs: string[] = [];
  let bos = false;
  for (let k = 0; k < 16; k++) {
    const v = u32(b, i, end), lab = v >>> 12, tc = (v >> 9) & 7, s = (v >> 8) & 1, ttl = v & 0xff;
    labs.push(`${lab}${MPLS_RES[lab] ? ` (${MPLS_RES[lab]})` : ''} tc${tc} ttl${ttl}`);
    i += 4;
    if (s) { bos = true; break; }
    if (i + 4 > end) break;
  }
  h.add(`MPLS ${labs.join(' / ')}${bos ? '' : ' (no bottom of stack)'}`);
  h.proto = 'MPLS';
  if (!bos || i >= end) return;
  const nib = b[i] >> 4;
  if (nib === 4) return ip(b, i, end, h, 4);
  if (nib === 6) return ip(b, i, end, h, 6);
  if (nib === 0) { h.add(`pseudowire control word (seq ${u16(b, i + 2, end)}) - what follows is not decoded`); h.proto = 'MPLS pseudowire'; }
  else if (nib === 1) { h.add(`G-ACh (associated channel 0x${hex(u16(b, i + 2, end), 4)})`); h.proto = 'MPLS G-ACh'; }
  else h.add(`payload of nibble ${nib} - not decoded`);
}

function arp(b: Uint8Array, i: number, end: number, h: H): void {
  const op = u16(b, i + 6, end), hl = u8(b, i + 4, end), pl = u8(b, i + 5, end);
  h.proto = 'ARP';
  if (hl !== 6 || pl !== 4) { h.add(`ARP (hardware ${hl} / protocol ${pl} bytes - not read)`); return; }
  if (i + 28 > end) throw new Cut();
  const smac = mac(b, i + 8), sip = ip4(b, i + 14), tip = ip4(b, i + 24);
  h.src = sip; h.dst = tip;
  if (op === 1) h.add('ARP request: ' + (sip === '0.0.0.0' ? `probe for ${tip} (sender 0.0.0.0)` : sip === tip ? `announcement of ${sip}` : `who has ${tip}? tell ${sip}`));
  else if (op === 2) h.add(`ARP reply: ${sip} is at ${smac}${sip === tip ? ' (gratuitous)' : ''}`);
  else h.add(`ARP op ${op}`);
}

const LACP_ST = ['activity', 'short timeout', 'aggregatable', 'in sync', 'collecting', 'distributing', 'defaulted', 'expired'];
function slow(b: Uint8Array, i: number, end: number, h: H): void {
  const st = u8(b, i, end);
  h.proto = ({ 1: 'LACP', 2: 'LACP marker', 3: 'Ethernet OAM' } as Record<number, string>)[st] ?? `slow protocol ${st}`;
  if (st !== 1) { h.add(h.proto); return; }
  const info = (j: number): [number, string[]] => { const s = u8(b, j + 16, end); return [u16(b, j + 14, end), LACP_ST.filter((_, k) => (s >> k) & 1)]; };
  if (u8(b, i + 2, end) !== 1) { h.add('LACP (no actor information)'); return; }
  const [ap, ast] = info(i + 2), [pp, pst] = info(i + 22);
  const diff = ['collecting', 'distributing', 'in sync'].filter(x => ast.includes(x) !== pst.includes(x));
  h.add(`LACP actor port ${ap} [${ast.join(', ') || '-'}] partner port ${pp} [${pst.join(', ') || '-'}]${diff.length ? ' - actor and partner differ: ' + diff.join(', ') : ''}`);
}

function lldp(b: Uint8Array, i: number, end: number, h: H): void {
  const got: Record<number, string> = {};
  const dec = (v: Uint8Array) => new TextDecoder().decode(v).slice(0, 40);
  for (let k = 0; k < 64; k++) {
    const t = u16(b, i, end), ty = t >> 9, ln = t & 0x1ff;
    if (ty === 0) break;
    if (i + 2 + ln > end) throw new Cut();
    const v = b.subarray(i + 2, i + 2 + ln);
    if ((ty === 1 || ty === 2) && ln >= 1) got[ty] = ((ty === 1 && v[0] === 4) || (ty === 2 && v[0] === 3)) && ln === 7 ? mac(v, 1) : dec(v.subarray(1));
    else if (ty === 5) got[5] = dec(v);
    i += 2 + ln;
  }
  h.add(`LLDP chassis ${got[1] ?? '(not given)'} port ${got[2] ?? '(not given)'}${got[5] ? ` system ${got[5]}` : ''}`);
  h.proto = 'LLDP';
}

function eapol(b: Uint8Array, i: number, end: number, h: H): void {
  const ty = u8(b, i + 1, end);
  let what = ({ 0: 'EAP', 1: 'Start', 2: 'Logoff', 3: 'Key', 4: 'alert' } as Record<number, string>)[ty] ?? `type ${ty}`;
  if (ty === 0 && i + 8 <= end) {
    const code = u8(b, i + 4, end), cn = ({ 1: 'Request', 2: 'Response', 3: 'Success', 4: 'Failure' } as Record<number, string>)[code] ?? `code ${code}`;
    const et = (code === 1 || code === 2) && i + 9 <= end ? u8(b, i + 8, end) : null;
    what = `EAP ${cn}${et !== null ? ` (${({ 1: 'Identity', 4: 'MD5', 13: 'TLS', 21: 'TTLS', 25: 'PEAP', 43: 'FAST' } as Record<number, string>)[et] ?? `type ${et}`})` : ''}`;
  }
  h.add('EAPOL ' + what); h.proto = 'EAPOL';
}

function cfm(b: Uint8Array, i: number, end: number, h: H): void {
  const lv = u8(b, i, end), op = u8(b, i + 1, end);
  const ops: Record<number, string> = { 1: 'CCM', 2: 'LBR', 3: 'LBM', 4: 'LTR', 5: 'LTM', 33: 'AIS', 35: 'LCK', 37: 'TST', 39: 'APS', 41: 'MCC', 42: 'LMR', 43: 'LMM', 45: '1DM', 46: 'DMR', 47: 'DMM', 51: 'SLM', 52: 'SLR' };
  h.add(`CFM level ${lv >> 5} ${ops[op] ?? `opcode ${op}`}`); h.proto = 'CFM';
}

function ptp(b: Uint8Array, i: number, end: number, h: H, how: string): void {
  const t = u8(b, i, end) & 0xf, dom = u8(b, i + 4, end), seq = u16(b, i + 30, end);
  const types: Record<number, string> = { 0: 'Sync', 1: 'Delay_Req', 2: 'Pdelay_Req', 3: 'Pdelay_Resp', 8: 'Follow_Up', 9: 'Delay_Resp', 10: 'Pdelay_Resp_Follow_Up', 11: 'Announce', 12: 'Signaling', 13: 'Management' };
  h.add(`PTP${how} ${types[t] ?? `type ${t}`} domain ${dom} seq ${seq}`); h.proto = 'PTP';
}

function macsec(b: Uint8Array, i: number, end: number, h: H): void {
  const tci = u8(b, i, end), sc = tci & 0x20, e = tci & 0x08, pn = u32(b, i + 2, end);
  h.add(`MACsec AN ${tci & 3} PN ${pn}${e ? ' (encrypted - inner frame not read)' : ' (integrity only)'}`); h.proto = 'MACsec';
  if (!e) { const j = i + 6 + (sc ? 8 : 0); ethertype(u16(b, j, end), b, j + 2, end - 16, h); }
}

function pppoe(et: number, b: Uint8Array, i: number, end: number, h: H): void {
  const code = u8(b, i + 1, end), sid = u16(b, i + 2, end);
  if (et === 0x8863) {
    h.add(`PPPoE ${({ 9: 'PADI', 7: 'PADO', 0x19: 'PADR', 0x65: 'PADS', 0xa7: 'PADT' } as Record<number, string>)[code] ?? `code 0x${hex(code, 2)}`} session ${sid}`);
    h.proto = 'PPPoE'; return;
  }
  h.add(`PPPoE session ${sid}`);
  ppp(b, i + 6, Math.min(end, i + 6 + u16(b, i + 4, end)), h);
}

function ppp(b: Uint8Array, i: number, end: number, h: H): void {
  const pr = u16(b, i, end);
  if (pr === 0x0021) { h.add('PPP'); return ip(b, i + 2, end, h, 4); }
  if (pr === 0x0057) { h.add('PPP'); return ip(b, i + 2, end, h, 6); }
  h.add(`PPP ${({ 0xc021: 'LCP', 0x8021: 'IPCP', 0x8057: 'IPv6CP', 0xc023: 'PAP', 0xc223: 'CHAP' } as Record<number, string>)[pr] ?? `protocol 0x${hex(pr, 4)}`}`);
  h.proto = 'PPP';
}

function ip(b: Uint8Array, i: number, end: number, h: H, v: number, etSaid = false): void {
  if (++h.depth > 6) throw new Bad('more than 6 headers nested');
  if (i + 1 > end) throw new Cut();
  const ver = b[i] >> 4;
  if (ver !== v) { h.add(`IPv${v} by ${etSaid ? 'its EtherType' : 'its encapsulation'}, version ${ver} in the header (not read)`); h.proto = 'IP version mismatch'; return; }
  return v === 4 ? v4(b, i, end, h) : v6(b, i, end, h);
}

function v4(b: Uint8Array, i: number, end: number, h: H): void {
  if (i + 20 > end) throw new Cut();
  const ihl = (b[i] & 15) * 4;
  if (ihl < 20) throw new Bad(`IPv4 header length ${ihl} - below 20, not read`);
  /* 0: the network card was to fill it in (segmentation offload, seen on the PC that sends): the packet is the rest of the frame */
  const said = u16(b, i + 2, end), tot = said || end - i, ident = u16(b, i + 4, end), fo = u16(b, i + 6, end);
  const df = fo & 0x4000, mf = fo & 0x2000, off = (fo & 0x1fff) * 8, p = b[i + 9];
  const src = ip4(b, i + 12), dst = ip4(b, i + 16);
  h.src = src; h.dst = dst;
  const flags = (df ? ' DF' : '') + (mf || off ? ` frag id ${ident} offset ${off}${mf ? ' MF' : ''}` : '');
  const over = h.whole && i + tot > end ? ` (the frame holds ${end - i} bytes)` : '';
  if (over && !h.bad) h.bad = `says its IPv4 total length is ${tot}, the frame holds ${end - i} bytes`;
  h.frag = !!mf;
  h.add(`IPv4 ${src} → ${dst} ttl ${b[i + 8]}${b[i + 1] >> 2 ? ` dscp ${b[i + 1] >> 2}` : ''} len ${said ? tot : `0 (left to the network card; ${tot} in the frame)`}${flags}${over}`);
  if (tot < ihl) throw new Bad(`total length ${tot} is below its header length ${ihl}`);
  if (i + ihl > end) throw new Cut();
  end = Math.min(end, i + tot);
  // a packet that is only its header (total length = header length) has no payload, whether or not bytes follow it
  if (tot <= ihl) { h.add(`no payload within its total length (${tot})`); h.proto = 'IPv4'; return; }
  if (off) { h.add(`later fragment - ${IPP[p] ?? `IP proto ${p}`}`); h.proto = 'IPv4 fragment'; return; }
  l4(p, b, i + ihl, end, h);
}

const V6EXT: Record<number, string> = { 0: 'hop-by-hop', 43: 'routing', 60: 'destination options', 44: 'fragment', 51: 'AH', 135: 'mobility', 139: 'HIP', 140: 'shim6' };

function v6(b: Uint8Array, i: number, end: number, h: H): void {
  if (i + 40 > end) throw new Cut();
  const plen = u16(b, i + 4, end);
  let nh = b[i + 6];
  const src = ip6(b, i + 8), dst = ip6(b, i + 24);
  h.src = src; h.dst = dst;
  const over = h.whole && plen && i + 40 + plen > end ? ` (payload length ${plen}, the frame holds ${end - i - 40} bytes)` : '';
  if (over && !h.bad) h.bad = `says its IPv6 payload length is ${plen}, the frame holds ${end - i - 40} bytes`;
  h.frag = false;
  h.add(`IPv6 ${src} → ${dst} hop ${b[i + 7]}${over}`);
  let j = i + 40;
  if (plen === 0) {
    if (nh === 0 && j + 8 <= end && b[j + 2] === 0xc2) { h.add('jumbogram - not read'); h.proto = 'IPv6 jumbogram'; }
    else { h.add('no payload (payload length 0)'); h.proto = 'IPv6'; }
    return;
  }
  end = Math.min(end, j + plen);
  const exts: string[] = [];
  for (let k = 0; k < 10; k++) {
    if (nh === 59) { h.add([...exts, 'no next header'].join(' · ')); h.proto = 'IPv6 (no next header)'; return; }
    if (!(nh in V6EXT)) break;
    if (nh === 44) {
      const fo = u16(b, j + 2, end), off = (fo >> 3) * 8, m = fo & 1;
      exts.push(`fragment id ${u32(b, j + 4, end)} offset ${off}${m ? ' M' : ''}`);
      h.frag = !!m;
      nh = b[j]; j += 8;
      if (off) { h.add(exts.join(' · ') + ` - later fragment, ${IPP[nh] ?? `next header ${nh}`}`); h.proto = 'IPv6 fragment'; return; }
      continue;
    }
    const ln = nh === 51 ? (u8(b, j + 1, end) + 2) * 4 : (u8(b, j + 1, end) + 1) * 8;
    exts.push(V6EXT[nh]);
    nh = u8(b, j, end); j += ln;
    if (j > end) throw new Cut();
  }
  if (exts.length) h.add(exts.join(' · '));
  l4(nh, b, j, end, h);
}

const ICMP4: Record<number, string> = { 0: 'echo reply', 3: 'unreachable', 4: 'source quench', 5: 'redirect', 8: 'echo request', 9: 'router advertisement', 10: 'router solicitation', 11: 'time exceeded', 12: 'parameter problem', 13: 'timestamp', 14: 'timestamp reply' };
const UNREACH: Record<number, string> = { 0: 'net', 1: 'host', 2: 'protocol', 3: 'port', 4: 'fragmentation needed', 5: 'source route failed', 9: 'net prohibited', 10: 'host prohibited', 13: 'administratively prohibited' };
const ICMP6: Record<number, string> = { 1: 'unreachable', 2: 'packet too big', 3: 'time exceeded', 4: 'parameter problem', 128: 'echo request', 129: 'echo reply', 130: 'MLD query', 131: 'MLD report', 132: 'MLD done', 133: 'router solicitation', 134: 'router advertisement', 135: 'neighbor solicitation', 136: 'neighbor advertisement', 137: 'redirect', 143: 'MLDv2 report' };
const TCPF: [number, string][] = [[0x02, 'SYN'], [0x10, 'ACK'], [0x01, 'FIN'], [0x04, 'RST'], [0x08, 'PSH'], [0x20, 'URG'], [0x40, 'ECE'], [0x80, 'CWR']];
const SCTPC: Record<number, string> = { 0: 'DATA', 1: 'INIT', 2: 'INIT ACK', 3: 'SACK', 4: 'HEARTBEAT', 5: 'HEARTBEAT ACK', 6: 'ABORT', 7: 'SHUTDOWN', 8: 'SHUTDOWN ACK', 9: 'ERROR', 10: 'COOKIE ECHO', 11: 'COOKIE ACK', 14: 'SHUTDOWN COMPLETE' };
const hint = (sp: number, dp: number) => { const app = PORTS[dp] ?? PORTS[sp]; return app ? ` (${app} by its port)` : ''; };
const isFF = (b: Uint8Array, i: number) => { for (let k = 0; k < 16; k++) if (b[i + k] !== 0xff) return false; return true; };

function l4(p: number, b: Uint8Array, i: number, end: number, h: H): void {
  const name = IPP[p] ?? `IP proto ${p}`;
  h.proto = name;
  if (p === 6) {
    if (i + 20 > end) {
      if (i + 4 <= end) { h.add(`TCP ${u16(b, i, end)} → ${u16(b, i + 2, end)} (header cut short)`); return; }
      throw new Cut();
    }
    const sp = u16(b, i, end), dp = u16(b, i + 2, end), seq = u32(b, i + 4, end), ack = u32(b, i + 8, end);
    const doff = (b[i + 12] >> 4) * 4, fl = b[i + 13], win = u16(b, i + 14, end);
    if (doff < 20) { h.add(`TCP ${sp} → ${dp} (header length ${doff} - below 20, not read)`); return; }
    const flags = TCPF.filter(([m]) => fl & m).map(([, n]) => n);
    const os: string[] = [];
    let j = i + 20;
    const oe = Math.min(end, i + doff);
    while (j < oe) {
      const k = b[j];
      if (k === 0) break;
      if (k === 1) { j++; continue; }
      if (j + 1 >= oe || b[j + 1] < 2 || j + b[j + 1] > oe) break;
      const ln = b[j + 1];
      if (k === 2 && ln === 4) os.push(`MSS ${u16(b, j + 2, end)}`);
      else if (k === 3 && ln === 3) os.push(`WS ${b[j + 2]}`);
      else if (k === 4) os.push('SACK ok');
      else if (k === 5) os.push(`SACK ${(ln - 2) >> 3}`);
      else if (k === 8) os.push('TS');
      j += ln;
    }
    let txt = `TCP ${sp} → ${dp} [${flags.join(' ') || '-'}] seq ${seq}${fl & 0x10 ? ` ack ${ack}` : ''} win ${win}${os.length ? ' ' + os.join(' ') : ''}`;
    if (h.whole && i + doff > end) {
      txt += ` (header length ${doff}, the segment holds ${end - i} bytes)`;
      if (!h.bad) h.bad = `says its TCP header is ${doff} bytes, the segment holds ${end - i}`;
    }
    const pl = i + doff;
    if (sp === 179 || dp === 179) {
      if (pl + 19 <= end && isFF(b, pl)) txt += ` › BGP ${({ 1: 'OPEN', 2: 'UPDATE', 3: 'NOTIFICATION', 4: 'KEEPALIVE', 5: 'ROUTE-REFRESH' } as Record<number, string>)[b[pl + 18]] ?? `type ${b[pl + 18]}`}`;
      else txt += pl < end ? ' (BGP by its port; no BGP message starts in this segment)' : ' (BGP by its port)';
    } else if ((sp === 53 || dp === 53) && pl + 14 <= end) txt += ' › ' + dns(b, pl + 2, end, ' over TCP');
    else if ((sp === 3868 || dp === 3868) && pl + 20 <= end) { txt += hint(sp, dp); h.sig.push({ kind: 'diameter', bytes: b.subarray(pl, end) }); }
    else {
      txt += hint(sp, dp);
      // 5G Service-Based Interface: HTTP/2 between the core functions (core5g.ts reads it, connection by connection)
      // (any payload: a frame may be split over several segments, which the connection joins in order)
      if (pl < end && (SBI_PORT(sp) || SBI_PORT(dp) || isPreface(b.subarray(pl, end)))) h.sig.push({ kind: 'sbi', bytes: b.subarray(pl, end), conn: `${h.src}:${sp}>${h.dst}:${dp}`, seq });
    }
    h.add(txt);
    return;
  }
  if (p === 17) {
    if (i + 8 > end) {
      if (i + 4 <= end) { h.add(`UDP ${u16(b, i, end)} → ${u16(b, i + 2, end)} (header cut short)`); return; }
      throw new Cut();
    }
    const sp = u16(b, i, end), dp = u16(b, i + 2, end), ul = u16(b, i + 4, end);
    const room = end - i;
    // a first fragment holds only the start of the datagram, so its UDP length is bigger than the room: no note then
    const note = (8 <= ul && ul <= room) || (ul > room && (end === b.length || h.frag)) ? '' : ` (UDP length ${ul}, the IP packet has ${room})`;
    h.add(`UDP ${sp} → ${dp}${note}`);
    const pl = i + 8, uend = ul >= 8 ? Math.min(end, i + ul) : end;
    const has = (x: number) => sp === x || dp === x;
    if (has(4789) && pl + 8 <= uend) { h.add(`VXLAN VNI ${u32(b, pl + 4, uend) >>> 8}`); h.proto = 'VXLAN'; return eth(b, pl + 8, uend, h); }
    if (has(6081) && pl + 8 <= uend) {
      const olen = (u8(b, pl, uend) & 0x3f) * 4, pt = u16(b, pl + 2, uend);
      h.add(`Geneve VNI ${u32(b, pl + 4, uend) >>> 8} options ${olen} bytes`); h.proto = 'Geneve';
      const j = pl + 8 + olen;
      return pt === 0x6558 ? eth(b, j, uend, h) : ethertype(pt, b, j, uend, h);
    }
    if (has(2152) && pl + 8 <= uend) {
      const fl = u8(b, pl, uend), mt = u8(b, pl + 1, uend), teid = u32(b, pl + 4, uend);
      h.add(`GTP-U TEID 0x${hex(teid, 8)} ${mt === 255 ? 'G-PDU' : ({ 1: 'echo request', 2: 'echo response', 26: 'error indication', 254: 'end marker' } as Record<number, string>)[mt] ?? `type ${mt}`}`);
      h.proto = 'GTP-U';
      let j = pl + 8;
      if (fl & 0x07) {
        j += 4;
        if (fl & 0x04) for (let k = 0; k < 8; k++) {
          const nx = j - 1 < uend ? b[j - 1] : 0;
          if (!nx) break;
          const ln = u8(b, j, uend) * 4;
          if (!ln) break;
          j += ln;
        }
      }
      if (mt === 255 && j < uend) { const v = b[j] >> 4; if (v === 4 || v === 6) return ip(b, j, uend, h, v); h.add(`inner packet of version ${v} - not read`); }
      return;
    }
    if ((has(3784) || has(4784)) && pl + 12 <= uend) {
      const st = u8(b, pl + 1, uend) >> 6;
      h.add(`BFD ${['AdminDown', 'Down', 'Init', 'Up'][st]} my ${u32(b, pl + 4, uend)} your ${u32(b, pl + 8, uend)}`); h.proto = 'BFD';
      return;
    }
    if ((has(319) || has(320)) && pl + 34 <= uend) return ptp(b, pl, uend, h, ' over UDP');
    if (has(2123) && pl + 8 <= uend) h.sig.push({ kind: 'gtpc', bytes: b.subarray(pl, uend) });
    if (has(8805) && pl + 8 <= uend) h.sig.push({ kind: 'pfcp', bytes: b.subarray(pl, uend) });
    if (has(53) || has(5353)) { h.L[h.L.length - 1] += ' › ' + dns(b, pl, uend, ''); return; }
    h.L[h.L.length - 1] += hint(sp, dp);
    return;
  }
  if (p === 132) {
    const sp = u16(b, i, end), dp = u16(b, i + 2, end), chunks: string[] = [];
    let j = i + 12;
    for (let k = 0; k < 16; k++) {
      if (j + 4 > end) break;
      const ct = b[j], cl = u16(b, j + 2, end);
      chunks.push(SCTPC[ct] ?? `chunk ${ct}`);
      if (ct === 0 && cl > 16 && j + 16 < end) {                        /* a DATA chunk: its payload protocol, for the 4G / 5G reader */
        const ppid = u32(b, j + 12, end), data = b.subarray(j + 16, Math.min(end, j + cl));
        const kind = ppid === 18 || sp === 36412 || dp === 36412 ? 's1ap' : ppid === 60 || sp === 38412 || dp === 38412 ? 'ngap' : ppid === 46 || sp === 3868 || dp === 3868 ? 'diameter' : null;
        if (kind && h.sig.length < 8) h.sig.push({ kind, bytes: data });
      }
      if (cl < 4) break;
      j += (cl + 3) & ~3;
    }
    h.add(`SCTP ${sp} → ${dp} [${chunks.join(', ') || '-'}]${hint(sp, dp)}`);
    return;
  }
  if (p === 1) {
    const t = u8(b, i, end), c = u8(b, i + 1, end);
    let txt = 'ICMP ' + (ICMP4[t] ?? `type ${t}`);
    if (t === 0 || t === 8) txt += ` id ${u16(b, i + 4, end)} seq ${u16(b, i + 6, end)}`;
    else if (t === 3) { txt += ` (${UNREACH[c] ?? `code ${c}`})`; if (c === 4) txt += ` next-hop MTU ${u16(b, i + 6, end)}`; }
    else if (t === 11) txt += ` (${c === 0 ? 'TTL' : c === 1 ? 'reassembly' : `code ${c}`})`;
    else if (t !== 5 && c) txt += ` code ${c}`;
    if ([3, 4, 5, 11, 12].includes(t)) txt += quoted(b, i + 8, end, 4);
    h.add(txt);
    return;
  }
  if (p === 58) {
    const t = u8(b, i, end), c = u8(b, i + 1, end);
    let txt = 'ICMPv6 ' + (ICMP6[t] ?? `type ${t}`);
    if (t === 2) txt += ` MTU ${u32(b, i + 4, end)}`;
    if (t === 128 || t === 129) txt += ` id ${u16(b, i + 4, end)} seq ${u16(b, i + 6, end)}`;
    if ((t === 135 || t === 136 || t === 137) && i + 24 <= end) {
      txt += ` target ${ip6(b, i + 8)}`;
      if (t === 136) { const fl = b[i + 4]; txt += ([[0x80, 'router'], [0x40, 'solicited'], [0x20, 'override']] as [number, string][]).filter(([m]) => fl & m).map(([, n]) => ' ' + n).join(''); }
      if (t === 137 && i + 40 <= end) txt += ` destination ${ip6(b, i + 24)}`;
    }
    if ((t === 1 || t === 3) && c) txt += ` code ${c}`;
    if (t >= 1 && t <= 4) txt += quoted(b, i + 8, end, 6);
    h.add(txt);
    return;
  }
  if (p === 4 || p === 41) { h.add(name); return ip(b, i, end, h, p === 4 ? 4 : 6); }
  if (p === 47) {
    const fl = u16(b, i, end), pt = u16(b, i + 2, end);
    let j = i + 4 + (fl & 0x8000 ? 4 : 0), key: number | null = null;
    if (fl & 0x2000) { key = u32(b, j, end); j += 4; }
    if (fl & 0x1000) j += 4;
    h.add(`GRE${key !== null ? ` key ${key}` : ''}`); h.proto = 'GRE';
    if (pt === 0x88be) { h.add('ERSPAN - not read'); return; }
    return pt === 0x6558 ? eth(b, j, end, h) : ethertype(pt, b, j, end, h);
  }
  if (p === 50) { h.add(`ESP SPI 0x${hex(u32(b, i, end), 8)} seq ${u32(b, i + 4, end)} (encrypted - not read)`); h.proto = 'ESP'; return; }
  if (p === 51) { const ln = (u8(b, i + 1, end) + 2) * 4; h.add(`AH SPI 0x${hex(u32(b, i + 4, end), 8)}`); return l4(u8(b, i, end), b, i + ln, end, h); }
  if (p === 89) {
    const v = u8(b, i, end), t = u8(b, i + 1, end);
    h.add(`OSPFv${v} ${({ 1: 'Hello', 2: 'DB Description', 3: 'LS Request', 4: 'LS Update', 5: 'LS Ack' } as Record<number, string>)[t] ?? `type ${t}`} area ${i + 12 <= end ? ip4(b, i + 8) : '?'}`);
    return;
  }
  if (p === 2) { const t = u8(b, i, end); h.add(`IGMP ${({ 0x11: 'query', 0x12: 'v1 report', 0x16: 'v2 report', 0x17: 'leave', 0x22: 'v3 report' } as Record<number, string>)[t] ?? `type 0x${hex(t, 2)}`}`); return; }
  h.add(name);
}

function quoted(b: Uint8Array, j: number, end: number, v: number): string {
  try {
    if (v === 4 && j + 20 <= end && b[j] >> 4 === 4) {
      const ihl = (b[j] & 15) * 4, p = b[j + 9], ports = (p === 6 || p === 17) && j + ihl + 4 <= end;
      return ` about ${IPP[p] ?? `proto ${p}`} ${ip4(b, j + 12)}${ports ? `:${u16(b, j + ihl, end)}` : ''} → ${ip4(b, j + 16)}${ports ? `:${u16(b, j + ihl + 2, end)}` : ''}`;
    }
    if (v === 6 && j + 40 <= end && b[j] >> 4 === 6) {
      const p = b[j + 6];
      let s = ` about ${IPP[p] ?? `next header ${p}`} ${ip6(b, j + 8)} → ${ip6(b, j + 24)}`;
      if ((p === 6 || p === 17) && j + 44 <= end) s += ` ports ${u16(b, j + 40, end)} → ${u16(b, j + 42, end)}`;
      return s;
    }
  } catch { /* the quoted packet is cut: nothing said about it */ }
  return '';
}

function dns(b: Uint8Array, i: number, end: number, how: string): string {
  if (i + 12 > end) return 'DNS by its port (too short for a DNS header)';
  const fl = u16(b, i + 2, end), qd = u16(b, i + 4, end), an = u16(b, i + 6, end);
  const op = (fl >> 11) & 15, rc = fl & 15;
  // the Z bit must be 0 in a query; AD and CD (the two bits after it) are allowed in queries (RFC 6840 5.7, RFC 4035)
  if (op > 6 || qd > 64 || an > 1024 || (fl & 0x40 && !(fl & 0x8000))) return 'DNS by its port (not a DNS message)';
  return `DNS${how} ${fl & 0x8000 ? 'response' : 'query'} id ${u16(b, i, end)}${rc && fl & 0x8000 ? ` rcode ${rc}` : ''}`;
}
