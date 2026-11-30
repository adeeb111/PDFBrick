// Wireshark display filters, the part people type every day (Adeeb 2026-11-29, from a Grok idea): protocol names,
// ip.addr == 10.0.0.1, ip.src/dst, subnets (10.0.0.0/8), tcp/udp ports, tcp.flags.syn, vlan.id, mpls.label, frame
// numbers, lengths and times, contains and matches, in { … }, and / or / not with brackets. Fields come from the header
// lines PDFBrick already reads (capread.ts), so a filter works on exactly what the list shows. Also Wireshark's
// colouring rules (its "colorfilters" file), which colour the rows they match.
import { PORTS } from './capread';

/** One packet, as filters see it. */
export interface PacketLike { n: number; t: number | null; orig: number; len: number; proto: string; layers: string[] }
type V = string | number;
export type Fields = Map<string, V[]>;

const add = (f: Fields, k: string, v: V) => { const a = f.get(k); if (a) a.push(v); else f.set(k, [v]); };
const PROTO_ALIAS: Record<string, string[]> = {
  ipv4: ['ip'], 'ipv4-in-ip': ['ip'], https: ['tls', 'https'], 'tacacs+': ['tacplus', 'tacacs'], 'gtp-u': ['gtp', 'gtpu'], 'gtp-c': ['gtp', 'gtpv2'],
  'gtpv2-c': ['gtpv2', 'gtp'], 'radius accounting': ['radius'], 'snmp trap': ['snmp'], 'sbi (http/2)': ['http2', 'sbi'], eth: ['eth'], 'nat-t': ['isakmp', 'udpencap'],
  ike: ['isakmp'], 'mpls ping (lsp ping)': ['mpls_echo'], 'bfd multihop': ['bfd'], 's-vlan': ['vlan'], 'linux cooked': ['sll'], 'linux cooked v2': ['sll'], 'llc/snap': ['llc'],
};
const protoNames = (raw: string) => { const k = raw.trim().toLowerCase(); return [k.replace(/\s+/g, '_'), ...(PROTO_ALIAS[k] ?? [])]; };

/** The fields of one packet, from its header lines. */
export function fieldsOf(p: PacketLike): Fields {
  const f: Fields = new Map();
  add(f, 'frame.number', p.n); add(f, 'frame.len', p.orig); add(f, 'frame.cap_len', p.len);
  if (p.t !== null) add(f, 'frame.time_relative', p.t);
  const protos = new Set<string>(['frame']);
  protoNames(p.proto).forEach(x => protos.add(x));
  const port = (proto: 'tcp' | 'udp' | 'sctp', s: number, d: number) => {
    add(f, `${proto}.srcport`, s); add(f, `${proto}.dstport`, d); add(f, `${proto}.port`, s); add(f, `${proto}.port`, d);
    for (const x of [s, d]) if (PORTS[x]) protoNames(PORTS[x]).forEach(n => protos.add(n));
  };
  for (const line of p.layers) for (const part of line.split(' › ')) {
    let m: RegExpExecArray | null;
    const word = /^([A-Za-z][\w+/-]*)/.exec(part)?.[1];
    if (word) protoNames(word).forEach(n => protos.add(n));
    if ((m = /^Eth ([0-9a-f:]{17}) → ([0-9a-f:]{17})/.exec(part))) { add(f, 'eth.src', m[1]); add(f, 'eth.dst', m[2]); add(f, 'eth.addr', m[1]); add(f, 'eth.addr', m[2]); }
    else if ((m = /^(S-)?VLAN (\d+)(?: p(\d))?/.exec(part))) { protos.add('vlan'); add(f, 'vlan.id', Number(m[2])); add(f, 'vlan.priority', Number(m[3] ?? 0)); }
    else if ((m = /^MPLS (.+)/.exec(part))) { protos.add('mpls'); for (const l of m[1].match(/\b\d+\b/g) ?? []) add(f, 'mpls.label', Number(l)); }
    else if ((m = /^IPv4 (\S+) → (\S+) ttl (\d+)(?: dscp (\d+))?(?: len (\d+))?/.exec(part))) {
      protos.add('ip');
      add(f, 'ip.src', m[1]); add(f, 'ip.dst', m[2]); add(f, 'ip.addr', m[1]); add(f, 'ip.addr', m[2]); add(f, 'ip.ttl', Number(m[3]));
      add(f, 'ip.dsfield.dscp', Number(m[4] ?? 0)); if (m[5]) add(f, 'ip.len', Number(m[5]));
    } else if ((m = /^IPv6 (\S+) → (\S+) hop (\d+)/.exec(part))) {
      protos.add('ipv6');
      add(f, 'ipv6.src', m[1]); add(f, 'ipv6.dst', m[2]); add(f, 'ipv6.addr', m[1]); add(f, 'ipv6.addr', m[2]); add(f, 'ipv6.hlim', Number(m[3]));
    } else if ((m = /^TCP (\d+) → (\d+)(?: \[([^\]]*)\])?(?: seq (\d+))?(?: ack (\d+))?(?: win (\d+))?/.exec(part))) {
      port('tcp', Number(m[1]), Number(m[2]));
      const fl = (m[3] ?? '').split(/\s+/).map(x => x.toLowerCase());
      for (const [k, names] of [['syn', ['syn']], ['ack', ['ack']], ['fin', ['fin']], ['reset', ['rst', 'reset']], ['push', ['psh', 'push']], ['urg', ['urg']], ['ece', ['ece']], ['cwr', ['cwr']]] as const)
        add(f, `tcp.flags.${k}`, names.some(n => fl.includes(n)) ? 1 : 0);
      if (m[4]) add(f, 'tcp.seq', Number(m[4])); if (m[5]) add(f, 'tcp.ack', Number(m[5])); if (m[6]) add(f, 'tcp.window_size_value', Number(m[6]));
    } else if ((m = /^UDP (\d+) → (\d+)/.exec(part))) port('udp', Number(m[1]), Number(m[2]));
    else if ((m = /^SCTP (\d+) → (\d+)/.exec(part))) port('sctp', Number(m[1]), Number(m[2]));
    else if ((m = /^VXLAN VNI (\d+)/.exec(part))) add(f, 'vxlan.vni', Number(m[1]));
    else if ((m = /^GTP-U TEID 0x([0-9a-f]+)/i.exec(part))) { protos.add('gtp'); add(f, 'gtp.teid', parseInt(m[1], 16)); }
    else if ((m = /^ICMP(v6)? (.+)/.exec(part))) { protos.add(m[1] ? 'icmpv6' : 'icmp'); add(f, m[1] ? 'icmpv6.type_name' : 'icmp.type_name', m[2]); }
    else if ((m = /^ARP (request|reply)/.exec(part))) add(f, 'arp.opcode', m[1] === 'request' ? 1 : 2);
    else if (/^DNS/.test(part)) { protos.add('dns'); if (/\bresponse\b|\breply\b|answer/i.test(part)) add(f, 'dns.flags.response', 1); }
  }
  f.set('_protos', [...protos]);
  f.set('frame', [p.layers.join(' › ')]);
  return f;
}

// ---------------------------------------------------------------- the filter language
type Tok = { k: 'w' | 's' | 'op' | '(' | ')' | '{' | '}'; v: string };
const OPS = ['==', '!=', '>=', '<=', '>', '<', '~', '&&', '||', '!', 'eq', 'ne', 'gt', 'lt', 'ge', 'le', 'contains', 'matches', 'and', 'or', 'not', 'in'];
function lex(src: string): Tok[] {
  const out: Tok[] = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c) || c === ',') { i++; continue; }   /* commas separate the items of a { set } */
    if ('(){}'.includes(c)) { out.push({ k: c as '(', v: c }); i++; continue; }
    if (c === '"') { let s = '', k = i + 1; for (; k < src.length && src[k] !== '"'; k++) s += src[k] === '\\' && k + 1 < src.length ? src[++k] : src[k]; if (k >= src.length) throw new Error('a "string" is not closed'); out.push({ k: 's', v: s }); i = k + 1; continue; }
    const two = src.slice(i, i + 2);
    if (['==', '!=', '>=', '<=', '&&', '||'].includes(two)) { out.push({ k: 'op', v: two }); i += 2; continue; }
    if ('<>!~'.includes(c)) { out.push({ k: 'op', v: c }); i++; continue; }
    const m = /^[^\s(){}",=!<>~&|]+/.exec(src.slice(i));
    if (!m) throw new Error(`"${c}" was not expected`);
    out.push({ k: ['eq', 'ne', 'gt', 'lt', 'ge', 'le', 'contains', 'matches', 'and', 'or', 'not', 'in'].includes(m[0].toLowerCase()) ? 'op' : 'w', v: OPS.includes(m[0].toLowerCase()) ? m[0].toLowerCase() : m[0] });
    i += m[0].length;
  }
  return out;
}

type Test = (f: Fields) => boolean;
const ip4 = (s: string) => { const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s); return m && m.slice(1).every(x => Number(x) < 256) ? m.slice(1).reduce((a, x) => a * 256 + Number(x), 0) : null; };
const num = (s: string) => (/^0x[0-9a-f]+$/i.test(s) ? parseInt(s, 16) : /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null);
/** An IPv6 address written out in full (2001:db8::1 and 2001:0db8:0:0:0:0:0:1 are the same address). */
const v6 = (s: string) => {
  const t = s.toLowerCase().replace(/%.*$/, ''), [a, b] = t.split('::'), hs = (x: string | undefined) => (x ? x.split(':') : []);
  const head = hs(a), tail = b === undefined ? [] : hs(b), mid = b === undefined ? [] : Array(Math.max(0, 8 - head.length - tail.length)).fill('0');
  return [...head, ...mid, ...tail].map(x => x.replace(/^0+(?=.)/, '')).join(':');
};

/** An IPv6 address as a number, or null. */
const v6n = (s: string): bigint | null => {
  if (!s.includes(':') || !/^[0-9a-f:]+$/i.test(s)) return null;
  const g = v6(s).split(':');
  if (g.length !== 8 || g.some(x => !/^[0-9a-f]{1,4}$/i.test(x))) return null;
  return g.reduce((a, x) => (a << 16n) + BigInt(parseInt(x, 16)), 0n);
};

/** Whether one value of a field passes `op raw`. Address fields take subnets (IPv4 and IPv6). */
function matcher(field: string, op: string, raw: string, isString: boolean): (v: V) => boolean {
  const o = ({ eq: '==', ne: '!=', gt: '>', lt: '<', ge: '>=', le: '<=', matches: '~' } as Record<string, string>)[op] ?? op;
  const cidr4 = /^(\d{1,3}(?:\.\d{1,3}){3})\/(\d{1,2})$/.exec(raw), cidr6 = /^([0-9a-f:]+)\/(\d{1,3})$/i.exec(raw);
  if (o === 'contains') { const want = raw.toLowerCase(); return v => String(v).toLowerCase().includes(want); }
  if (o === '~') { let re: RegExp; try { re = new RegExp(raw, 'i'); } catch { throw new Error(`${raw} is not a pattern this reads`); } return v => re.test(String(v)); }
  if (cidr4 && (o === '==' || o === '!=')) {
    const base = ip4(cidr4[1]), bits = Number(cidr4[2]);
    if (base === null || bits > 32) throw new Error(`${raw} is not a subnet`);
    const size = 2 ** (32 - bits), lo = Math.floor(base / size) * size;
    return v => { const x = ip4(String(v)); return x !== null && x >= lo && x < lo + size; };
  }
  if (cidr6 && cidr6[1].includes(':') && (o === '==' || o === '!=')) {
    const base = v6n(cidr6[1]), bits = Number(cidr6[2]);
    if (base === null || bits > 128) throw new Error(`${raw} is not a subnet`);
    const shift = BigInt(128 - bits), want = base >> shift;
    return v => { const x = v6n(String(v)); return x !== null && x >> shift === want; };
  }
  if (!isString && num(raw) !== null) {
    const n = num(raw)!;
    const cmp = ({ '==': (a: number) => a === n, '!=': (a: number) => a === n, '>': (a: number) => a > n, '<': (a: number) => a < n, '>=': (a: number) => a >= n, '<=': (a: number) => a <= n } as Record<string, (a: number) => boolean>)[o];
    if (!cmp) throw new Error(`${op} cannot compare numbers`);
    return v => (typeof v === 'number' ? cmp(v) : num(String(v)) !== null && cmp(num(String(v))!));
  }
  if (!['==', '!='].includes(o)) throw new Error(`${op} needs a number`);
  const want = field.startsWith('ipv6') ? v6(raw) : raw.toLowerCase();
  return v => (field.startsWith('ipv6') ? v6(String(v)) : String(v).toLowerCase()) === want;
}

/** The values a test looks at: the field's own, or, for a protocol with contains / matches, its packet's header lines. */
const valuesOf = (f: Fields, field: string, o: string) => f.get(field) ?? ((o === 'contains' || o === '~' || o === 'matches') && (f.get('_protos') ?? []).includes(field) ? f.get('frame') ?? [] : []);

/** One comparison: == matches when any value of the field does, != when the field is there and none does. */
function compare(field: string, op: string, raw: string, isString: boolean): Test {
  const one = matcher(field, op, raw, isString), neg = op === '!=' || op === 'ne';
  return neg ? f => f.has(field) && !valuesOf(f, field, op).some(one) : f => valuesOf(f, field, op).some(one);
}

/** A filter, read: a test for packets, or what is wrong with it. */
export function compileFilter(src: string): Test | { error: string } {
  let t: Tok[];
  try { t = lex(src); } catch (e) { return { error: (e as Error).message }; }
  let i = 0;
  const isOp = (...v: string[]) => t[i]?.k === 'op' && v.includes(t[i].v);
  const or = (): Test => { let a = and(); while (isOp('or', '||')) { i++; const b = and(), x = a; a = f => x(f) || b(f); } return a; };
  const and = (): Test => { let a = not(); while (isOp('and', '&&')) { i++; const b = not(), x = a; a = f => x(f) && b(f); } return a; };
  const not = (): Test => { if (isOp('not', '!')) { i++; const a = not(); return f => !a(f); } return prim(); };
  const value = (): { v: string; s: boolean } => { const x = t[i++]; if (!x || (x.k !== 'w' && x.k !== 's')) throw new Error('a value is missing after the comparison'); return { v: x.v, s: x.k === 's' }; };
  const prim = (): Test => {
    const x = t[i];
    if (!x) throw new Error('the filter ends too soon');
    if (x.k === '(') { i++; const a = or(); if (t[i]?.k !== ')') throw new Error('a ( is not closed'); i++; return a; }
    if (x.k !== 'w') throw new Error(`"${x.v}" was not expected here`);
    i++;
    const field = x.v.toLowerCase();
    if (!/^[a-z][\w.-]*$/.test(field)) throw new Error(`${x.v} is not a field or protocol`);
    if (isOp('in')) {
      i++; if (t[i]?.k !== '{') throw new Error('in needs a list in { }'); i++;
      const tests: Test[] = [];
      while (t[i] && t[i].k !== '}') {
        const { v, s } = value(), r = /^(.+?)\.\.(.+)$/.exec(v);
        if (r) {
          // a range: one value of the field inside both ends (ports 22 and 443 are not "in 80..90")
          const lo = num(r[1]), hi = num(r[2]);
          if (lo === null || hi === null) throw new Error(`${v} is not a range of numbers`);
          if (lo > hi) throw new Error(`${v} runs backwards`);
          const inside = (x: V) => { const n = typeof x === 'number' ? x : num(String(x)); return n !== null && n >= lo && n <= hi; };
          tests.push(f => (f.get(field) ?? []).some(inside));
        } else tests.push(compare(field, '==', v, s));
      }
      if (t[i]?.k !== '}') throw new Error('a { is not closed'); i++;
      return f => tests.some(tt => tt(f));
    }
    if (isOp('==', '!=', '>', '<', '>=', '<=', '~', 'eq', 'ne', 'gt', 'lt', 'ge', 'le', 'contains', 'matches')) { const op = t[i++].v; const { v, s } = value(); return compare(field, op, v, s); }
    // a field alone: the packet has it; a protocol alone: the packet carries it
    return f => f.has(field) || (f.get('_protos') ?? []).includes(field);
  };
  try {
    if (!t.length) return { error: 'empty' };
    const test = or();
    if (i < t.length) return { error: `"${t[i].v}" was not expected here` };
    return test;
  } catch (e) { return { error: (e as Error).message }; }
}

/** Whether what was typed is meant as a display filter rather than plain words to look for. */
export const looksLikeFilter = (q: string) => /==|!=|>=|<=|&&|\|\||\b(eq|ne|gt|lt|ge|le|contains|matches|and|or|not|in)\b|^!|[a-z]\w*\.[a-z_]/i.test(q) && !/^\s*\d{1,3}(\.\d{1,3}){3}\s*$/.test(q);

// ---------------------------------------------------------------- colouring rules
export interface ColourRule { name: string; filter: string; test: Test; bg: string; fg: string }
/** Wireshark's colorfilters file: @name@filter@[r,g,b][r,g,b] per line (16-bit colours); lines starting ! are off. */
export function readColourRules(text: string): { rules: ColourRule[]; skipped: string[] } {
  const rules: ColourRule[] = [], skipped: string[] = [];
  const hex = (r: string, g: string, b: string) => `#${[r, g, b].map(x => Math.round(Number(x) / 257).toString(16).padStart(2, '0')).join('')}`;
  for (const line of text.split(/\r?\n/)) {
    const m = /^(!?)@([^@]*)@(.*)@\[(\d+),(\d+),(\d+)\]\[(\d+),(\d+),(\d+)\]\s*$/.exec(line.trim());
    if (!m) continue;
    // a rule switched off in Wireshark stays off, and is listed with the skipped ones
    if (m[1]) { skipped.push(`${m[2]} (off)`); continue; }
    m.splice(1, 1);
    if (rules.length >= 200) { skipped.push(`${m[1]} (only 200 rules are used)`); continue; }
    const test = compileFilter(m[2]);
    if ('error' in test) { skipped.push(m[1]); continue; }
    rules.push({ name: m[1], filter: m[2], test, bg: hex(m[3], m[4], m[5]), fg: hex(m[6], m[7], m[8]) });
  }
  return { rules, skipped };
}
