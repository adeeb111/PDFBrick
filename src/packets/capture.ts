// A capture's packets read into plain rows (header lines only, never payloads). No page needed, so it runs in the
// reader worker: a big or broken capture cannot freeze the window, and it is stopped after the time limit.
import { records, headers, LINKS } from './capread';
import { signalLines } from './mobile';
import { pfcpLine, SbiConn } from './core5g';

/** t: seconds since the first packet. ifn: the packet's interface, an index into Cap.ifaces (over all sections). */
export interface Row { n: number; t: number | null; len: number; orig: number; src: string; dst: string; proto: string; layers: string[]; bad: string; dir: string; ifn: number }
/** start: the first packet's time since 1970, in whole seconds and nanoseconds. nano: the capture keeps nanoseconds. */
export interface Cap { query?: string; name: string; kind: string; link: string; rows: Row[]; notes: string[]; damaged: string; drops: number; comments: number; ifaces: string[]; capped: boolean; start: { sec: number; ns: number } | null; nano: boolean }
export const MAX_PACKETS = 300_000;
const MAX_CONNS = 2000;

/** The time of day of the capture's start plus t seconds, in this computer's time zone with the zone written out (to
 *  match a capture to logs), with `digits` places of a second. */
export function wallClock(start: { sec: number; ns: number }, t: number, digits: number): string {
  const all = start.ns + Math.round(t * 1e9), sec = start.sec + Math.floor(all / 1e9), ns = ((all % 1e9) + 1e9) % 1e9;
  const d = new Date(sec * 1000), p = (n: number) => String(n).padStart(2, '0'), off = -d.getTimezoneOffset();
  const frac = digits ? `.${String(ns).padStart(9, '0').slice(0, digits)}` : '';
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${frac} UTC${off < 0 ? '-' : '+'}${p(Math.floor(Math.abs(off) / 60))}:${p(Math.abs(off) % 60)}`;
}

export function readCapture(name: string, bytes: Uint8Array): Cap {
  const c: Cap = { name, kind: '', link: '', rows: [], notes: [], damaged: '', drops: 0, comments: 0, ifaces: [], capped: false, start: null, nano: false };
  const links = new Set<string>();
  let t0: bigint | null = null;
  // SBI: each HTTP/2 connection direction keeps its own header table, and knows its opposite (to name a reply). Above
  // MAX_CONNS the one used longest ago is dropped (a Map keeps its keys in order of insertion: a used one is moved last).
  const conns = new Map<string, SbiConn>();
  const conn = (k: string) => {
    let s = conns.get(k);
    if (s) { conns.delete(k); conns.set(k, s); return s; }
    const [a, z] = k.split('>'), back = conns.get(`${z}>${a}`);
    s = new SbiConn(back);
    // whichever side spoke first, both directions know each other
    if (back) back.peer = s;
    conns.set(k, s);
    if (conns.size > MAX_CONNS) conns.delete(conns.keys().next().value!);
    return s;
  };
  // interfaces are numbered per section in pcapng: (section, interface) to the index in c.ifaces
  const ifIndex = new Map<string, number>();
  // interface statistics are running totals since the capture started: the last count per interface and kind is kept
  const drops = new Map<string, bigint>();
  // the same short strings come back on many rows (addresses, protocols, the Ethernet and IP lines): each is kept once
  const seen = new Map<string, string>();
  const once = (s: string) => { const k = seen.get(s); if (k !== undefined) return k; if (seen.size < 200_000) seen.set(s, s); return s; };
  for (const r of records(bytes)) {
    if (r.k === 'pkt') {
      if (c.rows.length >= MAX_PACKETS) { c.capped = true; break; }
      const p = r.p;
      // the FCS is at the end of the frame on the wire: a frame cut by the snap length holds none (or only part of it)
      const fcs = Math.max(0, Math.min(p.meta.fcs, p.fr.length - (p.orig - p.meta.fcs)));
      const cut = p.fr.length < p.orig;
      const h = headers(p.fr, p.link, fcs, !cut);
      // 4G / 5G signalling (S1AP, NGAP, NAS, GTPv2-C, Diameter): what each message says, under the header lines
      let sigProto = '';
      for (const s of h.sig) {
        const lines = s.kind === 'pfcp' ? [pfcpLine(s.bytes, cut)].filter(Boolean) : s.kind === 'sbi' ? conn(s.conn ?? '').lines(s.bytes, s.seq) : signalLines(s.kind, s.bytes);
        if (lines.length && !sigProto) sigProto = ({ s1ap: 'S1AP', ngap: 'NGAP', gtpc: 'GTPv2-C', diameter: 'Diameter', pfcp: 'PFCP', sbi: 'SBI (HTTP/2)' } as const)[s.kind];
        h.layers.push(...lines);
      }
      if (p.tns !== null && t0 === null) { t0 = p.tns; c.start = { sec: Number(t0 / 1_000_000_000n), ns: Number(t0 % 1_000_000_000n) }; }
      // the time since the first packet from whole nanoseconds: exact, where seconds since 1970 in a double are not
      const t = p.tns !== null && t0 !== null ? Number(p.tns - t0) / 1e9 : null;
      c.rows.push({ n: c.rows.length + 1, t, len: p.fr.length, orig: p.orig, src: once(h.src), dst: once(h.dst), proto: once(sigProto || h.proto), layers: h.layers.map(once), bad: p.meta.bad || h.bad, dir: p.meta.dir, ifn: ifIndex.get(`${p.meta.sec}:${p.meta.ifn}`) ?? -1 });
    } else if (r.k === 'format') c.kind = r.kind;
    else if (r.k === 'iface') {
      links.add(LINKS[r.link] ?? `link type ${r.link}`);
      ifIndex.set(`${r.sec}:${r.ifn}`, c.ifaces.length);
      c.ifaces.push(r.name || r.desc || `interface ${r.ifn}${r.sec ? ` of section ${r.sec + 1}` : ''}`);
      if (r.nano) c.nano = true;
    } else if (r.k === 'note') { if (c.notes.length < 50) c.notes.push(r.why); }
    else if (r.k === 'damaged') c.damaged = r.why;
    else if (r.k === 'drops') drops.set(`${r.sec}:${r.ifn}:${r.kind}`, r.n);
    else if (r.k === 'comment') c.comments = r.n;
  }
  c.drops = Number([...drops.values()].reduce((a, n) => a + n, 0n));
  c.link = [...links].join(', ');
  return c;
}
