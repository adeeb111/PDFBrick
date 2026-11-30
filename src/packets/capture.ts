// A capture's packets read into plain rows (header lines only, never payloads). No page needed, so it runs in the
// reader worker: a big or broken capture cannot freeze the window, and it is stopped after the time limit.
import { records, headers, LINKS } from './capread';
import { signalLines } from './mobile';
import { pfcpLine, SbiConn } from './core5g';

export interface Row { n: number; t: number | null; len: number; orig: number; src: string; dst: string; proto: string; layers: string[]; bad: string; dir: string; ifn: number }
export interface Cap { query?: string; name: string; kind: string; link: string; rows: Row[]; notes: string[]; damaged: string; drops: number; comments: number; ifaces: string[]; capped: boolean }
export const MAX_PACKETS = 300_000;

export function readCapture(name: string, bytes: Uint8Array): Cap {
  const c: Cap = { name, kind: '', link: '', rows: [], notes: [], damaged: '', drops: 0, comments: 0, ifaces: [], capped: false };
  const links = new Set<string>();
  let t0: number | null = null;
  // SBI: each HTTP/2 connection direction keeps its own header table, and knows its opposite (to name a reply)
  const conns = new Map<string, SbiConn>();
  const conn = (k: string) => { let c = conns.get(k); if (!c) { const [a, z] = k.split('>'); c = new SbiConn(conns.get(`${z}>${a}`)); conns.set(k, c); if (conns.size > 2000) conns.delete(conns.keys().next().value!); } return c; };
  for (const r of records(bytes)) {
    if (r.k === 'pkt') {
      if (c.rows.length >= MAX_PACKETS) { c.capped = true; break; }
      const p = r.p, h = headers(p.fr, p.link, p.meta.fcs);
      // 4G / 5G signalling (S1AP, NGAP, NAS, GTPv2-C, Diameter): what each message says, under the header lines
      let sigProto = '';
      for (const s of h.sig) {
        const lines = s.kind === 'pfcp' ? [pfcpLine(s.bytes)].filter(Boolean) : s.kind === 'sbi' ? conn(s.conn ?? '').lines(s.bytes) : signalLines(s.kind, s.bytes);
        if (lines.length && !sigProto) sigProto = ({ s1ap: 'S1AP', ngap: 'NGAP', gtpc: 'GTPv2-C', diameter: 'Diameter', pfcp: 'PFCP', sbi: 'SBI (HTTP/2)' } as const)[s.kind];
        h.layers.push(...lines);
      }
      if (p.t !== null && t0 === null) t0 = p.t;
      c.rows.push({ n: c.rows.length + 1, t: p.t !== null && t0 !== null ? p.t - t0 : null, len: p.fr.length, orig: p.orig, src: h.src, dst: h.dst, proto: sigProto || h.proto, layers: h.layers, bad: p.meta.bad, dir: p.meta.dir, ifn: p.meta.ifn });
    } else if (r.k === 'format') c.kind = r.kind;
    else if (r.k === 'iface') { links.add(LINKS[r.link] ?? `link type ${r.link}`); c.ifaces.push(r.name || r.desc || `interface ${r.ifn}`); }
    else if (r.k === 'note') { if (c.notes.length < 50) c.notes.push(r.why); }
    else if (r.k === 'damaged') c.damaged = r.why;
    else if (r.k === 'drops') c.drops += Number(r.n);
    else if (r.k === 'comment') c.comments = r.n;
  }
  c.link = [...links].join(', ');
  return c;
}
