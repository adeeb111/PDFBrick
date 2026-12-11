// 5G core signalling beyond NGAP: PFCP (N4, between the SMF and the UPF, UDP 8805; 3GPP TS 29.244) and the
// Service-Based Interface (HTTP/2 with JSON between the core functions; TS 29.500). For each message: what it is and
// the few fields an engineer looks for (session ids, node ids, causes, the service and resource, the status).
import { STATIC, HUFF_CODE, HUFF_LEN } from './hpack-tables';

const u16 = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u32 = (b: Uint8Array, i: number) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
const hex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
const ip4 = (b: Uint8Array, i: number) => `${b[i]}.${b[i + 1]}.${b[i + 2]}.${b[i + 3]}`;

// ---------------------------------------------------------------- PFCP
const PFCP_MSG: Record<number, string> = {
  1: 'Heartbeat Request', 2: 'Heartbeat Response', 3: 'PFD Management Request', 4: 'PFD Management Response',
  5: 'Association Setup Request', 6: 'Association Setup Response', 7: 'Association Update Request', 8: 'Association Update Response',
  9: 'Association Release Request', 10: 'Association Release Response', 11: 'Version Not Supported Response',
  12: 'Node Report Request', 13: 'Node Report Response', 14: 'Session Set Deletion Request', 15: 'Session Set Deletion Response',
  50: 'Session Establishment Request', 51: 'Session Establishment Response', 52: 'Session Modification Request',
  53: 'Session Modification Response', 54: 'Session Deletion Request', 55: 'Session Deletion Response',
  56: 'Session Report Request', 57: 'Session Report Response',
};
const PFCP_CAUSE: Record<number, string> = {
  1: 'Request accepted', 64: 'Request rejected', 65: 'Session context not found', 66: 'Mandatory IE missing',
  67: 'Conditional IE missing', 68: 'Invalid length', 69: 'Mandatory IE incorrect', 70: 'Invalid Forwarding Policy',
  71: 'Invalid F-TEID allocation option', 72: 'No established PFCP Association', 73: 'Rule creation/modification failure',
  74: 'PFCP entity in congestion', 75: 'No resources available', 76: 'Service not supported', 77: 'System failure',
};
// the grouped rules are counted (Create PDR ×2), the ids and addresses are read
const PFCP_RULES: Record<number, string> = { 1: 'Create PDR', 3: 'Create FAR', 6: 'Create URR', 7: 'Create QER', 8: 'Created PDR', 9: 'Update PDR', 10: 'Update FAR', 13: 'Update URR', 14: 'Update QER', 15: 'Remove PDR', 16: 'Remove FAR', 17: 'Remove URR', 18: 'Remove QER' };

// a PFCP header (version 1, a length of at least the sequence number) is enough: a message type not in the list is
// shown by its number. A message longer than the bytes there (cut by the snap length) is read as far as it goes.
export function pfcpOk(b: Uint8Array) { return b.length >= 8 && b[0] >> 5 === 1 && b[1] > 0 && u16(b, 2) >= 4; }
const PFCP_IE: Record<number, string> = { 19: 'Cause', 60: 'Node ID', 57: 'F-SEID', 93: 'UE IP Address', 96: 'Recovery Time Stamp' };

/** cut: the message holds fewer bytes than its length says (the capture cut it), so what is missing is not damage. */
export function pfcpLine(b: Uint8Array, cut = false): string {
  if (!pfcpOk(b)) return '';
  const short = 4 + u16(b, 2) > b.length;
  if (short && !cut) return '';
  const s = !!(b[0] & 1), mt = b[1], end = Math.min(b.length, 4 + u16(b, 2));
  let i = 4;
  const bits = [`PFCP ${PFCP_MSG[mt] ?? `message type ${mt}`}`];
  if (s && i + 8 <= end) { bits.push(`SEID 0x${hex(b.subarray(i, i + 8))}`); i += 8; }
  if (i + 4 <= end) { bits.push(`seq ${(b[i] << 16) | (b[i + 1] << 8) | b[i + 2]}`); i += 4; }
  const rules = new Map<string, number>();
  let k = 0;
  for (; k < 200 && i + 4 <= end; k++) {
    const t = u16(b, i), ln = u16(b, i + 2), v = b.subarray(i + 4, Math.min(end, i + 4 + ln));
    i += 4 + ln;
    if (i > end) {
      // an IE that runs past the end: cut by the capture, or damaged if the message is all there; no value is read from it
      if (!short) bits.push(`${PFCP_IE[t] ?? PFCP_RULES[t] ?? `IE ${t}`} says ${ln} bytes, ${v.length} are there (damaged)`);
      break;
    }
    if (t === 19 && v.length) bits.push(`Cause ${v[0]}${PFCP_CAUSE[v[0]] ? ` (${PFCP_CAUSE[v[0]]})` : ''}`);
    else if (t === 60 && v.length >= 2) bits.push(`Node ID ${(v[0] & 15) === 0 && v.length >= 5 ? ip4(v, 1) : (v[0] & 15) === 2 ? fqdn(v.subarray(1)) : 'IPv6'}`);
    else if (t === 57 && v.length >= 9) bits.push(`F-SEID 0x${hex(v.subarray(1, 9))}${v[0] & 2 && v.length >= 13 ? ` ${ip4(v, 9)}` : ''}`);
    else if (t === 93 && v.length >= 5 && v[0] & 2) bits.push(`UE IP ${ip4(v, 1)}`);
    else if (t === 96 && v.length >= 4) bits.push('Recovery Time Stamp');
    else if (PFCP_RULES[t]) rules.set(PFCP_RULES[t], (rules.get(PFCP_RULES[t]) ?? 0) + 1);
  }
  for (const [r, n] of rules) bits.push(n > 1 ? `${r} ×${n}` : r);
  // past 200 IEs the rest are not read: said, so the message is not taken as all there is
  if (k === 200 && i + 4 <= end) bits.push('more IEs not read');
  if (short) bits.push(`cut short (${b.length} of ${4 + u16(b, 2)} bytes captured)`);
  return bits.join(' · ');
}
function fqdn(v: Uint8Array) {
  const out: string[] = [];
  for (let i = 0; i < v.length && out.length < 10;) { const n = v[i]; if (!n || i + 1 + n > v.length) break; out.push(new TextDecoder().decode(v.subarray(i + 1, i + 1 + n))); i += 1 + n; }
  return out.join('.') || new TextDecoder().decode(v);
}

// ---------------------------------------------------------------- SBI: HTTP/2 + HPACK + JSON
const SERVICES: Record<string, string> = {
  'nnrf-nfm': 'NRF NF management', 'nnrf-disc': 'NRF discovery', 'nnrf-oauth2': 'NRF OAuth2', 'namf-comm': 'AMF communication',
  'namf-evts': 'AMF events', 'namf-loc': 'AMF location', 'nsmf-pdusession': 'SMF PDU session', 'nsmf-event-exposure': 'SMF events',
  'nausf-auth': 'AUSF authentication', 'nudm-sdm': 'UDM subscriber data', 'nudm-uecm': 'UDM context management', 'nudm-ueau': 'UDM authentication',
  'npcf-am-policy-control': 'PCF access policy', 'npcf-smpolicycontrol': 'PCF session policy', 'npcf-ue-policy-control': 'PCF UE policy',
  'nudr-dr': 'UDR data repository', 'nnssf-nsselection': 'NSSF slice selection', 'nbsf-management': 'BSF binding', 'nchf-convergedcharging': 'CHF charging',
  'nsmsf-sms': 'SMSF SMS', 'nnef-pfdmanagement': 'NEF PFD management', 'nlmf-loc': 'LMF location',
};
// JSON fields worth a glance; the rest of the body is not shown
const KEYS = ['supi', 'gpsi', 'pei', 'dnn', 'sNssai', 'pduSessionId', 'nfType', 'nfStatus', 'nfInstanceId', 'servingNetworkName', 'authType', 'cause', 'title', 'status', 'detail', 'anType', 'ratType', 'n1MessageClass', 'n2InformationClass', 'requestType', 'upCnxState', 'hoState'];

class Hpack {
  dyn: [string, string][] = [];
  size = 0; max = 4096;
  private add(n: string, v: string) {
    this.dyn.unshift([n, v]); this.size += n.length + v.length + 32;
    while (this.size > this.max && this.dyn.length) { const [a, c] = this.dyn.pop()!; this.size -= a.length + c.length + 32; }
  }
  private at(i: number): [string, string] {
    if (i >= 1 && i <= STATIC.length) return STATIC[i - 1];
    const d = this.dyn[i - STATIC.length - 1];
    if (!d) throw new RangeError('HPACK index out of range');
    return d;
  }
  decode(b: Uint8Array): [string, string][] {
    const out: [string, string][] = [];
    let i = 0;
    const int = (prefix: number) => {
      // a block that ends where an integer should start is cut, not a 0 (a phantom empty header)
      if (i >= b.length) throw new RangeError('cut');
      const m = (1 << prefix) - 1; let v = b[i++] & m;
      if (v < m) return v;
      for (let s = 0; s < 28; s += 7) { const x = b[i++]; if (x === undefined) throw new RangeError('cut'); v += (x & 127) << s; if (!(x & 128)) return v; }
      throw new RangeError('HPACK integer too long');
    };
    const str = () => { const h = b[i] & 128, n = int(7); const s = b.subarray(i, i + n); if (s.length < n) throw new RangeError('cut'); i += n; return h ? huffman(s) : new TextDecoder().decode(s); };
    // every header is read (the shared header table must stay in step); a very long block stops at 1000
    while (i < b.length && out.length < 1000) {
      const x = b[i];
      if (x & 128) out.push(this.at(int(7)));
      else if (x & 64) { const idx = int(6); const n = idx ? this.at(idx)[0] : str(); const v = str(); this.add(n, v); out.push([n, v]); }
      else if (x & 32) { this.max = Math.min(int(5), 1 << 20); while (this.size > this.max && this.dyn.length) { const [a, c] = this.dyn.pop()!; this.size -= a.length + c.length + 32; } }
      else { const idx = int(4); const n = idx ? this.at(idx)[0] : str(); out.push([n, str()]); }
    }
    return out;
  }
}

let HUFF: Map<number, number> | null = null;
export function huffman(b: Uint8Array): string {
  if (!HUFF) { HUFF = new Map(); for (let s = 0; s < 256; s++) HUFF.set(HUFF_LEN[s] * 2 ** 32 + HUFF_CODE[s], s); }
  const out: number[] = [];
  let code = 0, len = 0;
  for (const byte of b) for (let k = 7; k >= 0; k--) {
    code = code * 2 + ((byte >> k) & 1); len++;
    if (len >= 5) { const s = HUFF.get(len * 2 ** 32 + code); if (s !== undefined) { out.push(s); code = 0; len = 0; } }
    if (len > 30) throw new RangeError('not Huffman');
  }
  return new TextDecoder().decode(new Uint8Array(out));
}

const PREFACE = 'PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n';
const H2_TYPES = ['DATA', 'HEADERS', 'PRIORITY', 'RST_STREAM', 'SETTINGS', 'PUSH_PROMISE', 'PING', 'GOAWAY', 'WINDOW_UPDATE', 'CONTINUATION'];

/** One HTTP/2 connection direction: its header table, carried from one packet to the next (HPACK needs that), and the
 *  TCP byte stream joined in order, so a frame split over segments is read once whole and a retransmission is not read
 *  twice (a header block decoded twice would add its entries to the table again and shift every later index). */
export class SbiConn {
  private hp = new Hpack();
  private paths = new Map<number, string>();
  /** the opposite direction of the connection, to name a reply by its request; set when either side is seen first */
  peer?: SbiConn;
  /** the next TCP sequence number expected, or null before the first segment */
  private next: number | null = null;
  /** the start of a frame that continues in the next segment */
  private rest: Uint8Array = new Uint8Array(0);
  /** bytes of a long frame still to step over (a frame too long to keep whole, as a big DATA frame) */
  private skip = 0;
  /** a header block begun by HEADERS without END_HEADERS, waiting for its CONTINUATION frames (RFC 9113 6.10) */
  private block: { sid: number; parts: Uint8Array[]; size: number } | null = null;
  /** the stream is known to start on a frame (the preface or a SETTINGS frame was read): only then is a frame carried
   *  over to the next segment. A connection that began before the capture is read segment by segment, as it can be. */
  private synced = false;
  constructor(peer?: SbiConn) { this.peer = peer; }

  private lost() { this.rest = new Uint8Array(0); this.skip = 0; this.block = null; }

  /** What the HTTP/2 frames in this segment say. seq: the segment's TCP sequence number (left out for a lone message). */
  lines(b: Uint8Array, seq?: number): string[] {
    const out: string[] = [];
    if (seq !== undefined) {
      const len = b.length;
      if (this.next !== null) {
        // signed distance: sequence numbers wrap at 2^32
        const d = (seq - this.next) | 0;
        if (d < 0 && d + len <= 0) return ['HTTP/2 bytes sent again (a TCP retransmission, read once)'];
        if (d < 0) b = b.subarray(-d);
        else if (d > 0) this.lost();
      }
      this.next = (seq + len) >>> 0;
    }
    if (this.skip) { const k = Math.min(this.skip, b.length); this.skip -= k; b = b.subarray(k); }
    if (this.rest.length) { const j = new Uint8Array(this.rest.length + b.length); j.set(this.rest); j.set(b, this.rest.length); b = j; this.rest = new Uint8Array(0); }
    let i = 0;
    if (b.length >= 24 && new TextDecoder().decode(b.subarray(0, 24)) === PREFACE) { out.push('HTTP/2 connection preface'); i = 24; this.synced = true; this.lost(); }
    for (let k = 0; k < 256 && i + 9 <= b.length; k++) {
      const ln = (b[i] << 16) | (b[i + 1] << 8) | b[i + 2], type = b[i + 3], fl = b[i + 4], sid = u32(b, i + 5) & 0x7fffffff;
      // a frame of any allowed length (up to 16 MB) is stepped over; only an unknown type ends the reading
      if (type > 9) { this.lost(); return out; }
      if (type === 4 && sid === 0) this.synced = true;
      if (i + 9 + ln > b.length) {
        out.push(`HTTP/2 ${H2_TYPES[type]} stream ${sid} (continues in the next segment)`);
        if (this.synced) {
          // a header block is kept up to 1 MB (the table must stay in step); other frames up to 64 kB, longer ones are stepped over
          if (ln <= (type === 1 || type === 9 ? 1 << 20 : 1 << 16)) this.rest = b.subarray(i);
          else { this.skip = i + 9 + ln - b.length; if (type === 1 || type === 9) this.block = null; }
        }
        return out;
      }
      let p = b.subarray(i + 9, i + 9 + ln);
      i += 9 + ln;
      if (this.block && (type !== 9 || sid !== this.block.sid)) this.block = null;
      if (type === 1) {
        if (fl & 8) p = p.subarray(1, Math.max(1, p.length - p[0]));          /* padded */
        if (fl & 32) p = p.subarray(5);                                       /* priority */
        if (fl & 4) this.headerBlock(sid, p, out);
        else this.block = { sid, parts: [p], size: p.length };
      } else if (type === 9 && this.block) {
        this.block.parts.push(p); this.block.size += p.length;
        if (fl & 4) {
          const all = new Uint8Array(this.block.size);
          let o = 0;
          for (const x of this.block.parts) { all.set(x, o); o += x.length; }
          this.block = null;
          this.headerBlock(sid, all, out);
        } else if (this.block.size > 1 << 20) this.block = null;
      } else if (type === 0 && p.length) {
        if (fl & 8) p = p.subarray(1, Math.max(1, p.length - p[0]));
        const j = json(p);
        if (j) out.push(`SBI body · stream ${sid}${j}`);
      } else if (type === 3 && p.length >= 4) out.push(`HTTP/2 RST_STREAM stream ${sid} error ${u32(p, 0)}`);
      else if (type === 7 && p.length >= 8) out.push(`HTTP/2 GOAWAY error ${u32(p, 4)}`);
      else if (type === 4 && !(fl & 1) && sid === 0) out.push('HTTP/2 SETTINGS');
    }
    // the start of a frame header that continues in the next segment
    if (this.synced && i < b.length) this.rest = b.subarray(i);
    return out;
  }

  /** One whole header block: decoded once, in order, so the header table stays in step. */
  private headerBlock(sid: number, p: Uint8Array, out: string[]) {
    try {
      const h = this.hp.decode(p), get = (n: string) => h.find(x => x[0] === n)?.[1];
      const m = get(':method'), path = get(':path'), st = get(':status');
      if (m && path) {
        // kept until the reply names it; past 4,096 waiting, the oldest goes (a long connection must not grow forever)
        this.paths.set(sid, path);
        if (this.paths.size > 4096) this.paths.delete(this.paths.keys().next().value!);
        const svc = path.split('/')[1] ?? '';
        out.push(`SBI ${m} ${path.split('?')[0].slice(0, 120)}${SERVICES[svc] ? ` (${SERVICES[svc]})` : ''} · stream ${sid}`);
      } else if (st) {
        const asked = this.peer?.paths.get(sid);
        if (Number(st) >= 200) this.peer?.paths.delete(sid);
        out.push(`SBI ${st}${asked ? ` to ${asked.split('?')[0].slice(0, 80)}` : ''} · stream ${sid}${get('content-type')?.includes('problem') ? ' · problem details' : ''}`);
      }
    } catch { out.push(`HTTP/2 HEADERS stream ${sid} (headers not readable: ${this.synced ? 'part of the connection was not captured' : 'the connection began before the capture'})`); }
  }
}

function json(p: Uint8Array): string {
  let o: unknown;
  try { o = JSON.parse(new TextDecoder().decode(p)); } catch { return ''; }
  const found: string[] = [];
  const walk = (x: unknown, depth: number) => {
    if (!x || typeof x !== 'object' || depth > 4 || found.length >= 8) return;
    for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
      if (found.length >= 8) return;
      if (KEYS.includes(k) && (typeof v === 'string' || typeof v === 'number')) found.push(`${k} ${String(v).slice(0, 60)}`);
      else if (KEYS.includes(k) && v && typeof v === 'object' && !Array.isArray(v)) found.push(`${k} ${JSON.stringify(v).slice(0, 60)}`);
      else if (typeof v === 'object') walk(v, depth + 1);
    }
  };
  walk(o, 0);
  return found.length ? ` · ${found.join(' · ')}` : ' · JSON';
}

/** HTTP/2 SBI is spotted by the preface or by the usual SBI ports (7777, 8000, 8080, 80, 29500-29599). */
export const SBI_PORT = (p: number) => p === 7777 || p === 8000 || p === 8080 || p === 80 || (p >= 29500 && p <= 29599);
export const isPreface = (b: Uint8Array) => b.length >= 24 && b[0] === 0x50 && b[1] === 0x52 && b[2] === 0x49 && new TextDecoder().decode(b.subarray(0, 24)) === PREFACE;
