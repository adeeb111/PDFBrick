// 4G / 5G core signalling in a capture: S1AP, NAS-EPS, GTPv2-C, Diameter (4G) and NGAP, NAS-5GS (5G). Ported from topogram
// (66c / 66d) with Adeeb's permission. Unlike the rest of Packets this reads 3GPP signalling payload; names come only from
// the generated tables (3GPP ASN.1 and Wireshark's value tables), any other value is shown as its number. Never read or
// shown: user-plane payload, keys and authentication vectors ("present", never a value).
import * as T from './mobile-tables';
import { pfcpLine, SbiConn } from './core5g';
import { ip6 } from './capread';

export class MobileError extends Error {}

class Bits {
  p: number;
  constructor(readonly b: Uint8Array, i = 0) { this.p = i * 8; }
  get(n: number) {
    let v = 0;
    for (let k = 0; k < n; k++) {
      const byte = this.p >> 3;
      if (byte >= this.b.length) throw new MobileError('cut');
      v = v * 2 + ((this.b[byte] >> (7 - (this.p & 7))) & 1);
      this.p++;
    }
    return v;
  }
  align() { this.p = (this.p + 7) & ~7; }
  octets(n: number) {
    this.align();
    const i = this.p >> 3;
    if (i + n > this.b.length) throw new MobileError('cut');
    this.p += n * 8;
    return this.b.subarray(i, i + n);
  }
  length() {
    this.align();
    const c = this.octets(1)[0];
    if (c < 0x80) return c;
    if (c < 0xc0) return ((c & 0x3f) << 8) | this.octets(1)[0];
    throw new MobileError('fragmented length');
  }
}

const be = (b: Uint8Array) => b.reduce((v, x) => v * 256 + x, 0);
const hex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
const aperIntBytes = (r: Bits, lbits: number) => be(r.octets(r.get(lbits) + 1));
const name = (t: Record<number, string>, v: number, other: string) => t[v] ?? other;

function cause(r: Bits, table: [string, string[], string[]][]): string {
  if (r.get(1)) return 'cause (extension)';
  const ch = r.get(3);
  if (ch >= table.length) return `cause (choice ${ch})`;
  const [grp, root, ext] = table[ch];
  if (r.get(1)) {
    if (r.get(1)) return `${grp}: extension value`;
    const k = r.get(6);
    return `${grp}: ${ext[k] ?? `extension value ${k}`}`;
  }
  const k = r.get(Math.max(1, (root.length - 1).toString(2).length));
  return `${grp}: ${root[k] ?? `value ${k}`}`;
}

/** The APER shape of an NGAP / S1AP PDU (see topogram ngap_ok). */
export function ranOk(b: Uint8Array, cut = false): boolean {
  if (b.length < (cut ? 4 : 7) || b[0] & 0x9f || b[0] >> 5 > 2 || b[2] & 0x3f || b[2] >> 6 === 3) return false;
  let ln: number, o: number;
  if (b[3] < 0x80) { ln = b[3]; o = 4; }
  else if (b[3] < 0xc0 && b.length > 4) { ln = ((b[3] & 0x3f) << 8) | b[4]; o = 5; }
  else return false;
  if (o + ln === b.length) return ln >= 3 && b[o] === 0;
  return cut && o + ln > b.length && (b.length <= o || b[o] === 0);
}

export interface RanMsg { pdu: string; proc: number; name: string; ue?: [string, number][]; nas: Uint8Array[]; cause?: string; items: { id: number; what: string; kind: string; cause?: string }[]; stmsi?: string; cutIes?: number[]; unread?: number }

function ranHeader(b: Uint8Array, tbl: Record<number, string>) {
  const pdu = b[0] >> 5, r = new Bits(b, 1), pc = r.octets(1)[0];
  r.octets(1);
  const body = r.octets(r.length());
  const d: RanMsg = { pdu: T.RAN_PDU[pdu] ?? '?', proc: pc, name: name(tbl, pc, `procedure ${pc}`), nas: [], items: [] };
  return { d, body };
}
function eachIe(body: Uint8Array, fn: (id: number, v: Uint8Array) => void, d: RanMsg) {
  if (body.length < 3) return;
  const n = (body[1] << 8) | body[2], q = new Bits(body, 3);
  // past 64 IEs the rest are not read: counted, so the message is not shown as if that were all of it
  if (n > 64) d.unread = n - 64;
  for (let k = 0; k < Math.min(n, 64); k++) {
    const id = be(q.octets(2));
    q.octets(1);
    const v = q.octets(q.length());
    try { fn(id, v); } catch (e) { if (e instanceof MobileError) (d.cutIes ??= []).push(id); else throw e; }
  }
}

// ---------------------------------------------------------------- NGAP (TS 38.413)
const G5_IE_SESS: Record<number, [string, string, string]> = { 71: ['setup', 'request', 'req'], 74: ['setup', 'request', 'req'], 72: ['setup', 'ok', 'tr'], 75: ['setup', 'ok', 'tr'],
  55: ['setup', 'failed', 'trc3'], 58: ['setup', 'failed', 'trc3'], 132: ['setup', 'failed', 'trc3'], 79: ['release', 'request', 'trc2'], 70: ['release', 'ok', 'tr'],
  60: ['release complete', 'listed', 'id'], 133: ['release request', 'listed', 'id'] };

function sessItems(v: Uint8Array, lay: string) {
  const r = new Bits(v), n = r.octets(1)[0] + 1, out: { id: number; nas?: Uint8Array; cause?: string }[] = [];
  for (let k = 0; k < Math.min(n, 16); k++) {
    try {
      const ext = r.get(1), nasP = lay === 'req' ? r.get(1) : 0, ieP = r.get(1);
      const it: { id: number; nas?: Uint8Array; cause?: string } = { id: r.octets(1)[0] };
      out.push(it);
      if (nasP) it.nas = r.octets(r.length());
      if (lay === 'req') { const se = r.get(1), sd = r.get(1), sie = r.get(1); r.get(8); if (sd) r.octets(3); if (sie || se) break; }
      if (lay !== 'id') {
        const tr = r.octets(r.length());
        if (lay === 'trc3' || lay === 'trc2') { const t = new Bits(tr); t.get(lay === 'trc3' ? 3 : 2); it.cause = cause(t, T.G5_CAUSE); }
      }
      if (ieP || ext) break;
    } catch (e) { if (e instanceof MobileError) break; throw e; }
  }
  return out;
}

export function ngapDecode(b: Uint8Array): RanMsg {
  if (b.length < 5 || !ranOk(b)) throw new MobileError('not an NGAP PDU');
  const { d, body } = ranHeader(b, T.G5_NGAP_PROC);
  const ue: [string, number][] = [];
  eachIe(body, (id, v) => {
    if (id === 10) ue.push(['AMF-UE-NGAP-ID', aperIntBytes(new Bits(v), 3)]);
    else if (id === 85) ue.push(['RAN-UE-NGAP-ID', aperIntBytes(new Bits(v), 2)]);
    else if (id === 38) { const r = new Bits(v); d.nas.push(r.octets(r.length())); }
    else if (id === 15) d.cause = cause(new Bits(v), T.G5_CAUSE);
    else if (id === 114) {
      const r = new Bits(v), ch = r.get(2);
      if (ch === 0) { r.get(2); ue.push(['AMF-UE-NGAP-ID', aperIntBytes(r, 3)], ['RAN-UE-NGAP-ID', aperIntBytes(r, 2)]); }
      else if (ch === 1) ue.push(['AMF-UE-NGAP-ID', aperIntBytes(r, 3)]);
    } else if (G5_IE_SESS[id]) {
      const [what, kind, lay] = G5_IE_SESS[id];
      for (const it of sessItems(v, lay)) { if (it.nas) d.nas.push(it.nas); d.items.push({ id: it.id, what: `PDU session ${what}`, kind, cause: it.cause }); }
    }
  }, d);
  if (ue.length) d.ue = ue;
  return d;
}

// ---------------------------------------------------------------- S1AP (TS 36.413)
const G4_IE_ERAB: Record<number, [string, string, string]> = { 24: ['setup', 'request', 'req'], 16: ['setup', 'request', 'breq'], 51: ['setup', 'ok', 'id'], 28: ['setup', 'ok', 'id'],
  48: ['setup', 'failed', 'cause'], 29: ['setup', 'failed', 'cause'], 33: ['release', 'request', 'cause'], 69: ['release', 'ok', 'id'], 110: ['released', 'listed', 'cause'] };

function erabItems(v: Uint8Array, lay: string) {
  const r = new Bits(v), n = r.octets(1)[0] + 1, out: { id: number; nas?: Uint8Array; cause?: string }[] = [];
  for (let k = 0; k < Math.min(n, 16); k++) {
    try {
      r.octets(3);
      const q = new Bits(r.octets(r.length()));
      q.get(1);
      const nasP = lay === 'req' ? q.get(1) : lay === 'breq' ? 1 : 0;
      q.get(1);
      if (q.get(1)) break;
      const it: { id: number; nas?: Uint8Array; cause?: string } = { id: q.get(4) };
      out.push(it);
      if (lay === 'cause') it.cause = cause(q, T.G4_CAUSE);
      else if ((lay === 'req' || lay === 'breq') && nasP) {
        const qe = q.get(1), gbr = q.get(1), qie = q.get(1);
        q.octets(1);
        const ae = q.get(1), aie = q.get(1);
        q.get(6);
        if (gbr || qie || aie || qe || ae) continue;
        if (q.get(1)) continue;
        const nb = q.get(8) + 1;
        q.octets((nb + 7) >> 3); q.octets(4);
        it.nas = q.octets(q.length());
      }
    } catch (e) { if (e instanceof MobileError) break; throw e; }
  }
  return out;
}

export function s1apDecode(b: Uint8Array): RanMsg {
  if (!ranOk(b)) throw new MobileError('not an S1AP PDU');
  const { d, body } = ranHeader(b, T.G4_S1AP_PROC);
  const ue: [string, number][] = [];
  eachIe(body, (id, v) => {
    if (id === 0) ue.push(['MME-UE-S1AP-ID', aperIntBytes(new Bits(v), 2)]);
    else if (id === 8) ue.push(['eNB-UE-S1AP-ID', aperIntBytes(new Bits(v), 2)]);
    else if (id === 26) { const r = new Bits(v); d.nas.push(r.octets(r.length())); }
    else if (id === 2) d.cause = cause(new Bits(v), T.G4_CAUSE);
    else if (id === 99) {
      const r = new Bits(v);
      if (!r.get(1)) {
        if (r.get(1) === 0) { r.get(2); ue.push(['MME-UE-S1AP-ID', aperIntBytes(r, 2)], ['eNB-UE-S1AP-ID', aperIntBytes(r, 2)]); }
        else ue.push(['MME-UE-S1AP-ID', aperIntBytes(r, 2)]);
      }
    } else if (id === 96) { const r = new Bits(v); r.get(2); const mmec = r.get(8); d.stmsi = mmec.toString(16).padStart(2, '0') + hex(r.octets(4)); }
    else if (G4_IE_ERAB[id]) {
      const [what, kind, lay] = G4_IE_ERAB[id];
      for (const it of erabItems(v, lay)) { if (it.nas) d.nas.push(it.nas); d.items.push({ id: it.id, what: `E-RAB ${what}`, kind, cause: it.cause }); }
    }
  }, d);
  if (ue.length) d.ue = ue;
  return d;
}

// ---------------------------------------------------------------- NAS (TS 24.301 EPS, TS 24.501 5GS)
export interface Nas { read: boolean; why?: string; proto?: string; name?: string; cause?: string; fields?: Record<string, string | number>; inner?: Nas[]; sht?: string; nullCipher?: boolean; cut?: boolean }

const bcd = (b: Uint8Array) => { let s = ''; for (const x of b) for (const nib of [x & 0xf, x >> 4]) if (nib < 10) s += nib; return s; };
const plmn = (b: Uint8Array): [string, string] => [`${b[0] & 0xf}${b[0] >> 4}${b[1] & 0xf}`, `${b[2] & 0xf}${b[2] >> 4}${(b[1] >> 4) === 0xf ? '' : b[1] >> 4}`];
const causeText = (t: Record<number, string>, v: number, what: string) => `${what} cause #${v}${t[v] ? ` (${t[v]})` : ''}`;
const apn = (v: Uint8Array) => { const out: string[] = []; let i = 0; while (i < v.length) { const ln = v[i]; out.push(new TextDecoder('latin1').decode(v.subarray(i + 1, i + 1 + ln))); i += 1 + ln; } return out.join('.').slice(0, 100); };
const u16 = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const hex4 = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase();

function identity5g(v: Uint8Array): string {
  if (!v.length) return '';
  const t = v[0] & 7, type = T.G5_ID_TYPE[t] ?? `type ${t}`;
  if (t === 1 && v.length >= 8 && ((v[0] >> 4) & 7) === 0) {
    const [mcc, mnc] = plmn(v.subarray(1, 4)), scheme = v[6] & 0xf;
    return scheme === 0 ? `${type} (null scheme: IMSI ${mcc}${mnc}${bcd(v.subarray(8))})` : `${type} (concealed, protection scheme ${scheme})`;
  }
  if (t === 3 || t === 5) { let dig = String(v[0] >> 4) + bcd(v.subarray(1)); if (!(v[0] & 8) && t === 5 && dig.length > 16) dig = dig.slice(0, -1); return `${type} ${dig}`; }
  // 5G-GUTI: network, AMF region / set / pointer, 5G-TMSI
  if (t === 2 && v.length >= 11) { const [mcc, mnc] = plmn(v.subarray(1, 4)); return `${type} ${mcc}-${mnc}, AMF region ${v[4]} set ${(v[5] << 2) | (v[6] >> 6)} pointer ${v[6] & 63}, 5G-TMSI 0x${hex4(v.subarray(7, 11))}`; }
  return type;
}
function identityEps(v: Uint8Array): string {
  if (!v.length) return '';
  const t = v[0] & 7, type = ({ 1: 'IMSI', 3: 'IMEI', 6: 'GUTI' } as Record<number, string>)[t] ?? `type ${t}`;
  if (t === 1 || t === 3) { let dig = String(v[0] >> 4) + bcd(v.subarray(1)); if (!(v[0] & 8) && v.length > 1 && v[v.length - 1] >> 4 === 0xf) dig = dig.slice(0, -1); return `${type} ${dig}`; }
  // GUTI: network, MME group and code, M-TMSI
  if (t === 6 && v.length >= 11) { const [mcc, mnc] = plmn(v.subarray(1, 4)); return `${type} ${mcc}-${mnc}, MME group 0x${u16(v, 4).toString(16).padStart(4, '0')} code 0x${v[6].toString(16).padStart(2, '0')}, M-TMSI 0x${hex4(v.subarray(7, 11))}`; }
  return type;
}

function optIes(b: Uint8Array, i: number, tv2: number[] = [], tlve: number[] = []) {
  const out = new Map<number, Uint8Array | number>();
  while (i < b.length) {
    const iei = b[i];
    if (iei >= 0x80) { out.set(iei >> 4, iei & 0xf); i++; }
    else if (tv2.includes(iei)) { if (i + 1 >= b.length) break; out.set(iei, b[i + 1]); i += 2; }
    else if (tlve.includes(iei)) { if (i + 3 > b.length) break; const ln = u16(b, i + 1); out.set(iei, b.subarray(i + 3, i + 3 + ln)); i += 3 + ln; }
    else { if (i + 2 > b.length) break; const ln = b[i + 1]; out.set(iei, b.subarray(i + 2, i + 2 + ln)); i += 2 + ln; }
  }
  return out;
}

const plain5g = (b: Uint8Array) => b.length >= 3 && ((b[0] === 0x7e && b[1] === 0 && b[2] >= 0x41 && b[2] <= 0x6f) || (b[0] === 0x2e && b.length >= 4 && !!T.G5_SM_W[b[3]]));

export function nas5gs(b: Uint8Array, depth = 0): Nas {
  if (!b.length) return { read: false, why: 'empty' };
  if (b[0] === 0x7e && b.length >= 3) {
    const sht = b[1] & 0xf;
    if (sht) {
      if (b.length < 8) return { read: false, why: 'cut security header' };
      const s = T.G5_SHT[sht] ?? `security header type ${sht}`, inner = b.subarray(7);
      if (sht === 1 || sht === 3 || plain5g(inner)) {
        if (!plain5g(inner) && depth < 2) return { read: false, why: 'the inner message is not a 5GS NAS message type known here', sht: s };
        return { ...nas5gs(inner, depth + 1), sht: s, nullCipher: sht === 2 || sht === 4 };
      }
      return { read: false, why: 'encrypted, not read', sht: s };
    }
    return mm5g(b, depth);
  }
  if (b[0] === 0x2e && b.length >= 4) return sm5g(b);
  return { read: false, why: `not a 5GS NAS message (EPD 0x${b[0].toString(16).padStart(2, '0')})` };
}

function mm5g(b: Uint8Array, depth: number): Nas {
  const mt = b[2], f: Record<string, string | number> = {}, d: Nas = { read: true, proto: '5GMM', name: name(T.G5_MM_W, mt, `5GMM message type 0x${mt.toString(16)}`), fields: f, inner: [] };
  try {
    if (mt === 0x41 && b.length >= 6) {
      f['registration type'] = (T.G5_REG_TYPE[b[3] & 7] ?? `value ${b[3] & 7}`) + (b[3] & 8 ? ' (follow-on request)' : '');
      const ln = u16(b, 4), id = identity5g(b.subarray(6, 6 + ln));
      if (id) f.identity = id;
      const o = optIes(b, 6 + ln, [], [0x71, 0x77, 0x7b]);
      if (o.get(0x71) && depth < 2) d.inner!.push(nas5gs(o.get(0x71) as Uint8Array, depth + 1));
    } else if (mt === 0x4c && b.length >= 6) {
      const st = (b[3] >> 4) & 7;
      f['service type'] = T.G5_SERV_TYPE[st] ?? `value ${st}`;
      const id = identity5g(b.subarray(6, 6 + u16(b, 4))); if (id) f.identity = id;
    } else if ((mt === 0x42 || mt === 0x54) && b.length >= 4) {
      const o = optIes(b, mt === 0x42 ? 4 + b[3] : 3, [], [0x77]), g = o.get(0x77) as Uint8Array | undefined;
      if (g && g.length === 11 && (g[0] & 7) === 2) f.identity = '5G-GUTI assigned';
    } else if ([0x44, 0x4d, 0x5f, 0x64, 0x59].includes(mt) && b.length >= 4) d.cause = causeText(T.G5_MM_CAUSE_W, b[3], '5GMM');
    else if (mt === 0x56) f['authentication vector'] = 'present (values not read)';
    else if (mt === 0x57) f['authentication response parameter'] = b.length > 3 ? 'present (value not read)' : 'absent';
    else if (mt === 0x5b && b.length >= 4) f['identity requested'] = T.G5_ID_TYPE[b[3] & 7] ?? `type ${b[3] & 7}`;
    else if (mt === 0x5c && b.length >= 5) { const id = identity5g(b.subarray(5, 5 + u16(b, 3))); if (id) f.identity = id; }
    else if (mt === 0x5d && b.length >= 4) {
      const ca = b[3] >> 4, ia = b[3] & 0xf;
      f.ciphering = `5G-EA${ca}${ca === 0 ? ' (null ciphering)' : ''}`; f.integrity = `5G-IA${ia}${ia === 0 ? ' (null integrity)' : ''}`;
    } else if (mt === 0x5e) {
      const o = optIes(b, 3, [], [0x71, 0x77, 0x7b]);
      if (o.get(0x77)) { const id = identity5g(o.get(0x77) as Uint8Array); if (id) f.identity = id; }
      if (o.get(0x71) && depth < 2) d.inner!.push(nas5gs(o.get(0x71) as Uint8Array, depth + 1));
    } else if ((mt === 0x67 || mt === 0x68) && b.length >= 6) {
      const pct = b[3] & 0xf, ln = u16(b, 4), pc = b.subarray(6, 6 + ln);
      f['payload container'] = pct === 1 ? 'N1 SM information' : `type ${pct}`;
      const o = optIes(b, 6 + ln, [0x12, 0x59, 0x58], [0x7b]);
      if (o.has(0x12)) f['PDU session ID'] = o.get(0x12) as number;
      if (o.has(0x58) && mt === 0x68) d.cause = causeText(T.G5_MM_CAUSE_W, o.get(0x58) as number, '5GMM');
      if (pct === 1 && pc.length) d.inner!.push(sm5g(pc));
    } else if (mt === 0x47 && b.length >= 4) {
      const o = optIes(b, 4, [0x58]);
      if (o.has(0x58)) d.cause = causeText(T.G5_MM_CAUSE_W, o.get(0x58) as number, '5GMM');
    }
  } catch { d.cut = true; }
  return d;
}

function sm5g(b: Uint8Array): Nas {
  if (b.length < 4 || b[0] !== 0x2e) return { read: false, why: 'not a 5GSM message' };
  const mt = b[3], d: Nas = { read: true, proto: '5GSM', name: name(T.G5_SM_W, mt, `5GSM message type 0x${mt.toString(16)}`), fields: { 'PDU session ID': b[1] }, inner: [] };
  try {
    if ([0xc3, 0xca, 0xcd, 0xd2, 0xd3, 0xd6].includes(mt) && b.length >= 5) d.cause = causeText(T.G5_SM_CAUSE_W, b[4], '5GSM');
    else if (mt === 0xc2 && b.length >= 5) {
      d.fields!['PDU session type'] = T.G5_PDU_TYPE[b[4] & 7] ?? `value ${b[4] & 7}`;
      let o = 5;
      if (o + 2 <= b.length) {
        o += 2 + u16(b, o);
        if (o < b.length) { o += 1 + b[o]; if (o < b.length) { const oi = optIes(b, o, [0x59], [0x75, 0x78, 0x79, 0x7b]); if (oi.has(0x59)) d.cause = causeText(T.G5_SM_CAUSE_W, oi.get(0x59) as number, '5GSM'); } }
      }
    } else if (mt === 0xd1) { const o = optIes(b, 4, [0x59]); if (o.has(0x59)) d.cause = causeText(T.G5_SM_CAUSE_W, o.get(0x59) as number, '5GSM'); }
  } catch { d.cut = true; }
  return d;
}

const plainEps = (b: Uint8Array) => b.length >= 2 && (((b[0] & 0x0f) === 7 && b[0] >> 4 === 0 && !!T.G4_EMM[b[1]]) || ((b[0] & 0x0f) === 2 && b.length >= 3 && !!T.G4_ESM[b[2]]));

export function nasEps(b: Uint8Array, depth = 0): Nas {
  if (!b.length) return { read: false, why: 'empty' };
  const pd = b[0] & 0x0f;
  if (pd === 7) {
    const sht = b[0] >> 4;
    if (sht === 12) return { read: true, proto: 'EMM', name: 'Service request', fields: { 'security header': 'short service request format' }, inner: [] };
    if (sht >= 1 && sht <= 4) {
      if (b.length < 7) return { read: false, why: 'cut security header' };
      const s = (T.G5_SHT[sht] ?? `security header type ${sht}`), inner = b.subarray(6);
      if (sht === 1 || sht === 3 || plainEps(inner)) {
        if (!plainEps(inner) && depth < 2) return { read: false, why: 'the inner message is not an EPS NAS message type known here', sht: s };
        return { ...nasEps(inner, depth + 1), sht: s, nullCipher: sht === 2 || sht === 4 };
      }
      return { read: false, why: 'encrypted, not read', sht: s };
    }
    if (sht === 0 && b.length >= 2) return emm(b, depth);
    return { read: false, why: `security header type ${sht} not read` };
  }
  if (pd === 2 && b.length >= 3) return esm(b);
  return { read: false, why: `not an EPS NAS message (protocol discriminator ${pd})` };
}

function emm(b: Uint8Array, depth: number): Nas {
  const mt = b[1], f: Record<string, string | number> = {}, d: Nas = { read: true, proto: 'EMM', name: name(T.G4_EMM, mt, `EMM message type 0x${mt.toString(16)}`), fields: f, inner: [] };
  try {
    if (mt === 0x41 && b.length >= 4) {
      f['attach type'] = T.G4_ATTACH_TYPE[b[2] & 7] ?? `value ${b[2] & 7}`;
      const ln = b[3], id = identityEps(b.subarray(4, 4 + ln)); if (id) f.identity = id;
      // an identity or capability that runs past the end is a message cut short, not an empty inner message
      let i = 4 + ln; if (i >= b.length) throw new MobileError('cut'); i += 1 + b[i];
      if (i + 2 > b.length) throw new MobileError('cut');
      const ln2 = u16(b, i);
      if (depth < 2) d.inner!.push(nasEps(b.subarray(i + 2, i + 2 + ln2), depth + 1));
    } else if (mt === 0x42 && b.length >= 5) {
      f['attach result'] = ({ 1: 'EPS only', 2: 'Combined EPS/IMSI attach' } as Record<number, string>)[b[2] & 7] ?? `value ${b[2] & 7}`;
      const i = 4 + b[4] + 1;
      if (i + 2 > b.length) throw new MobileError('cut');
      const ln2 = u16(b, i);
      if (depth < 2) d.inner!.push(nasEps(b.subarray(i + 2, i + 2 + ln2), depth + 1));
      const j = i + 2 + ln2;
      if (j + 2 <= b.length && b[j] === 0x50 && (b[j + 2] & 7) === 6) f.GUTI = 'assigned';
    } else if ([0x44, 0x4b, 0x4e, 0x5c, 0x5f, 0x60].includes(mt)) {
      if (b.length < 3) d.cause = 'not in the message (cut short)';
      else {
        d.cause = causeText(T.G4_EMM_CAUSE, b[2], 'EMM');
        if (mt === 0x44 && b.length > 6 && b[3] === 0x78 && depth < 2) d.inner!.push(nasEps(b.subarray(6, 6 + u16(b, 4)), depth + 1));
      }
    } else if (mt === 0x48 && b.length >= 4) { const id = identityEps(b.subarray(4, 4 + b[3])); if (id) f.identity = id; }
    else if (mt === 0x52) f['authentication vector'] = 'present (values not read)';
    else if (mt === 0x53) f['authentication response parameter'] = 'present (value not read)';
    else if (mt === 0x55 && b.length >= 3) f['identity requested'] = T.G4_ID_TYPE[b[2] & 7] ?? `type ${b[2] & 7}`;
    else if (mt === 0x56 && b.length >= 3) { const id = identityEps(b.subarray(3, 3 + b[2])); if (id) f.identity = id; }
    else if (mt === 0x5d && b.length >= 3) {
      const ca = (b[2] >> 4) & 7, ia = b[2] & 7;
      f.ciphering = `EEA${ca}${ca === 0 ? ' (null ciphering)' : ''}`; f.integrity = `EIA${ia}${ia === 0 ? ' (null integrity)' : ''}`;
    }
  } catch { d.cut = true; }
  return d;
}

function esm(b: Uint8Array): Nas {
  const mt = b[2], d: Nas = { read: true, proto: 'ESM', name: name(T.G4_ESM, mt, `ESM message type 0x${mt.toString(16)}`), fields: { 'EPS bearer ID': b[0] >> 4 }, inner: [] };
  try {
    if ([0xc3, 0xc7, 0xcb, 0xcd, 0xd1, 0xd3, 0xd5, 0xd7, 0xe8].includes(mt) && b.length >= 4) d.cause = causeText(T.G4_ESM_CAUSE, b[3], 'ESM');
    else if (mt === 0xc1 && b.length >= 5) {
      const i = 4 + b[3];
      d.fields!.APN = apn(b.subarray(i + 1, i + 1 + b[i]));
      const j = i + 1 + b[i];
      if (j + 1 < b.length && b[j]) d.fields!['PDN type'] = T.G4_PDN_TYPE[b[j + 1] & 7] ?? `value ${b[j + 1] & 7}`;
    } else if (mt === 0xd0 && b.length >= 4) d.fields!['PDN type'] = T.G4_PDN_TYPE[(b[3] >> 4) & 7] ?? `value ${(b[3] >> 4) & 7}`;
  } catch { d.cut = true; }
  return d;
}

/** A NAS message as one line, the messages it carries after ' > '. */
export function nasLine(x: Nas): string {
  if (!x.read) return `NAS ${x.why ?? 'not read'}${x.sht ? ` (${x.sht})` : ''}`;
  const bits = Object.entries(x.fields ?? {}).map(([k, v]) => `${k} ${v}`);
  if (x.cause) bits.unshift(x.cause);
  let s = `${x.proto} ${x.name}${bits.length ? ` (${bits.join(', ')})` : ''}${x.nullCipher ? ' [ciphered header, inner message plain]' : ''}${x.cut ? ' (cut short)' : ''}`;
  for (const y of x.inner ?? []) s += ' > ' + nasLine(y);
  return s;
}

// ---------------------------------------------------------------- GTPv2-C (TS 29.274)
export interface Gtp { name: string; teid?: number; seq: number; cause?: string; imsi?: string; apn?: string; ebi: number[]; fteids: string[]; bearerCauses: string[] }

export function gtpv2(b: Uint8Array): Gtp[] {
  const out: Gtp[] = [];
  let o = 0;
  while (o + 8 <= b.length && out.length < 8) {
    const fl = b[o], mt = b[o + 1], ln = u16(b, o + 2);
    if (fl >> 5 !== 2 || o + 4 + ln > b.length || ln < 4) { if (!out.length) throw new MobileError('not GTPv2'); break; }
    let h = o + 4;
    const d: Gtp = { name: name(T.G4_GTP_MSG, mt, `message type ${mt}`), seq: 0, ebi: [], fteids: [], bearerCauses: [] };
    if (fl & 8) { d.teid = (be(b.subarray(h, h + 4))); h += 4; }
    d.seq = be(b.subarray(h, h + 3));
    gtpIes(b.subarray(h + 4, o + 4 + ln), d, 0);
    out.push(d);
    if (!(fl & 0x10)) break;
    o += 4 + ln;
    // more piggybacked messages than are read: said, not dropped in silence
    if (out.length === 8 && o + 8 <= b.length) { out.push({ name: 'more piggybacked messages (not read)', seq: 0, ebi: [], fteids: [], bearerCauses: [] }); break; }
  }
  return out;
}

function gtpIes(b: Uint8Array, d: Gtp, depth: number) {
  let i = 0;
  while (i + 4 <= b.length) {
    const t = b[i], ln = u16(b, i + 1), v = b.subarray(i + 4, i + 4 + ln);
    i += 4 + ln;
    const c = (x: number) => `Cause ${x}${T.G4_GTP_CAUSE[x] ? ` (${T.G4_GTP_CAUSE[x]})` : ''}`;
    if (t === 2 && v.length && !d.cause && depth === 0) d.cause = c(v[0]);
    else if (t === 2 && v.length && depth === 1) d.bearerCauses.push(c(v[0]));
    else if (t === 1 && v.length) d.imsi = bcd(v);
    else if (t === 71 && v.length) d.apn = apn(v);
    else if (t === 73 && v.length) d.ebi.push(v[0] & 0x0f);
    else if (t === 87 && v.length >= 5 && depth === 0) {
      let s = `${T.G4_GTP_FTEID_IF[v[0] & 0x3f] ?? `interface type ${v[0] & 0x3f}`} TEID 0x${be(v.subarray(1, 5)).toString(16).padStart(8, '0')}`;
      // the IPv4 address (flag 0x80) comes first, then the IPv6 one (flag 0x40); either may be there alone (TS 29.274)
      let at = 5;
      if (v[0] & 0x80 && v.length >= at + 4) { s += ` ${v[at]}.${v[at + 1]}.${v[at + 2]}.${v[at + 3]}`; at += 4; }
      if (v[0] & 0x40 && v.length >= at + 16) s += ` ${ip6(v, at)}`;
      d.fteids.push(s);
    } else if (t === 93 && depth === 0) gtpIes(v, d, 1);
  }
}

export const gtpLine = (d: Gtp) => [`GTPv2-C ${d.name}`, d.teid !== undefined ? `TEID 0x${d.teid.toString(16).padStart(8, '0')}` : '', `seq ${d.seq}`, d.cause ?? '',
  d.imsi ? `IMSI ${d.imsi}` : '', d.apn ? `APN ${d.apn}` : '', d.ebi.length ? `EBI ${d.ebi.join(',')}` : '', ...d.fteids.map(f => `F-TEID ${f}`), ...d.bearerCauses.map(x => `bearer ${x}`)].filter(Boolean).join(' · ');

// ---------------------------------------------------------------- Diameter (RFC 6733)
export function diameterOk(b: Uint8Array) {
  if (b.length < 20 || b[0] !== 1) return false;
  const ln = be(b.subarray(1, 4));
  return ln >= 20 && ln <= 1 << 20 && ln % 4 === 0 && !(b[4] & 0x0f);
}

export function diameterLine(b: Uint8Array): string {
  const ln = be(b.subarray(1, 4)), req = !!(b[4] & 0x80), code = be(b.subarray(5, 8)), app = be(b.subarray(8, 12));
  const A = new Map<string, string>();
  let bad = false;
  const avps = (v: Uint8Array, depth: number) => {
    let i = 0;
    while (i + 8 <= v.length) {
      const c = be(v.subarray(i, i + 4)), fl = v[i + 4], l = be(v.subarray(i + 5, i + 8));
      if (l < 8) { bad = true; break; }
      const x = v.subarray(i + (fl & 0x80 ? 12 : 8), i + l);
      i += (l + 3) & ~3;
      if ([1413, 1414, 1415, 1416].includes(c)) A.set('authentication vector', 'present (values not read)');
      else if ([264, 296, 293, 283, 263, 1, 444].includes(c) && depth <= 1) {
        const k = ({ 264: 'Origin-Host', 296: 'Origin-Realm', 293: 'Destination-Host', 283: 'Destination-Realm', 263: 'Session-Id', 1: 'User-Name', 444: 'Subscription-Id-Data' } as Record<number, string>)[c];
        if (!A.has(k)) A.set(k, new TextDecoder().decode(x).slice(0, 120));
      } else if ((c === 268 || c === 298) && x.length === 4) {
        const n = be(x), t = c === 268 ? T.G4_DIA_RESULT : T.G4_DIA_EXP_RESULT;
        A.set(c === 268 ? 'Result-Code' : 'Experimental-Result-Code', `${n}${t[n] ? ` (${t[n]})` : ''}`);
      } else if ((c === 297 || c === 443) && depth < 2) avps(x, depth + 1);
    }
  };
  avps(b.subarray(20, ln), 0);
  const head = `Diameter ${T.G4_DIA_CMD[code] ?? `command ${code}`} ${req ? 'Request' : 'Answer'}${b[4] & 0x20 ? ' (error bit)' : ''} · ${T.G4_DIA_APP[app] ?? `application ${app}`}`;
  // a damaged AVP or a message cut short by the capture is said, so a missing Result-Code is not taken as absent
  const notes = [...(bad ? ['an AVP is damaged; the ones after it were not read'] : []), ...(b.length < ln ? [`cut short (${b.length} of ${ln} bytes captured)`] : [])];
  return [head, ...[...A].map(([k, v]) => `${k} ${v}`), ...notes].join(' · ');
}

// ---------------------------------------------------------------- one line per message, for the Packets view
/** What a signalling payload says, one line each (the RAN message, then each NAS message it carries). */
export function signalLines(kind: 's1ap' | 'ngap' | 'gtpc' | 'diameter' | 'pfcp' | 'sbi', b: Uint8Array): string[] {
  try {
    // PFCP and the SBI (5G core) are read in core5g.ts; SBI on its own here has no earlier header table to lean on
    if (kind === 'pfcp') return [pfcpLine(b)].filter(Boolean);
    if (kind === 'sbi') return new SbiConn().lines(b);
    if (kind === 's1ap' || kind === 'ngap') {
      const d = kind === 's1ap' ? s1apDecode(b) : ngapDecode(b);
      const bits = [`${kind === 's1ap' ? 'S1AP' : 'NGAP'} ${d.name} (${d.pdu})`, ...(d.ue ?? []).map(([k, v]) => `${k} ${v}`), d.cause ?? '', d.stmsi ? `S-TMSI ${d.stmsi}` : '',
        ...d.items.map(it => `${it.what} ${it.id} ${it.kind}${it.cause ? ` (${it.cause})` : ''}`), d.cutIes?.length ? `IEs ${d.cutIes.join(', ')} cut short` : '', d.unread ? `${d.unread} more IEs not read` : ''].filter(Boolean);
      return [bits.join(' · '), ...d.nas.map(n => nasLine(kind === 's1ap' ? nasEps(n) : nas5gs(n)))];
    }
    if (kind === 'gtpc') return gtpv2(b).map(gtpLine);
    return diameterOk(b) ? [diameterLine(b)] : [];
  } catch (e) {
    if (e instanceof MobileError || e instanceof RangeError) return [];
    throw e;
  }
}
