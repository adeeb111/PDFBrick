// A capture as a network drawing: each address a box, each pair of addresses that talked a link, labelled with what
// they spoke and how many packets. The busiest address sits in the middle, the rest around it, busiest first. What
// is drawn is the packets showing (the filter decides), so a filter like "bgp" maps just the BGP sessions.
import type { DPage } from '../draw/model';
import type { Row } from './capture';
import { t, tn, currentLang } from '../i18n/i18n';

export interface MapResult { page: DPage; hosts: number; links: number; left: number }

const MAX_HOSTS = 24;

// a plain TCP or UDP packet (no protocol read inside it) is named by its service port, as a network engineer would
const PORTS: Record<number, string> = {
  20: 'FTP data', 21: 'FTP', 22: 'SSH', 23: 'Telnet', 25: 'SMTP', 49: 'TACACS+', 53: 'DNS', 67: 'DHCP', 68: 'DHCP', 69: 'TFTP', 80: 'HTTP',
  123: 'NTP', 161: 'SNMP', 162: 'SNMP trap', 179: 'BGP', 389: 'LDAP', 443: 'HTTPS', 500: 'IKE', 514: 'Syslog', 636: 'LDAPS', 646: 'LDP',
  830: 'NETCONF', 1812: 'RADIUS', 1813: 'RADIUS acct', 2152: 'GTP-U', 2123: 'GTP-C', 3784: 'BFD', 3785: 'BFD echo', 4500: 'IPsec NAT-T',
  4789: 'VXLAN', 6514: 'Syslog TLS', 8805: 'PFCP', 3868: 'Diameter', 36412: 'S1AP', 38412: 'NGAP', 57400: 'gNMI',
};
function service(r: Row): string {
  const p = r.proto || '?';
  if (p !== 'TCP' && p !== 'UDP') return p;
  const m = r.layers.map(l => /^(TCP|UDP) (\d+) → (\d+)/.exec(l)).find(Boolean);
  if (!m) return p;
  const a = Number(m[2]), b = Number(m[3]), known = PORTS[a] ?? PORTS[b];
  if (known) return known;
  const low = Math.min(a, b);
  return low < 49152 ? `${p} ${low}` : p;
}

/** Protocol names a link is labelled with, most used first. */
function protocols(counts: Map<string, number>) {
  return [...counts].sort((a, b) => b[1] - a[1]).map(([p]) => p).slice(0, 3).join(', ');
}

export function captureMap(rows: Row[], name: string, uid: (p: 'DB:' | 'DL:' | 'DT:') => string): MapResult {
  const talk = new Map<string, { a: string; b: string; n: number; protos: Map<string, number> }>();
  const seen = new Map<string, number>();
  for (const r of rows) {
    if (!r.src || !r.dst || r.src === r.dst) continue;
    const [a, b] = r.src < r.dst ? [r.src, r.dst] : [r.dst, r.src], k = `${a}\u0000${b}`;
    const t = talk.get(k) ?? { a, b, n: 0, protos: new Map() };
    const sv = service(r);
    t.n++; t.protos.set(sv, (t.protos.get(sv) ?? 0) + 1); talk.set(k, t);
    seen.set(r.src, (seen.get(r.src) ?? 0) + 1); seen.set(r.dst, (seen.get(r.dst) ?? 0) + 1);
  }
  const hosts = [...seen].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).map(([h]) => h);
  const kept = new Set(hosts.slice(0, MAX_HOSTS));
  const page: DPage = { boxes: [], texts: [], notes: [], links: [], ink: [], tables: [], pics: [], frames: [], covers: [] };
  if (!kept.size) return { page, hosts: 0, links: 0, left: 0 };

  // laid out like a network diagram: addresses that talk are pulled together, all push each other apart, then boxes
  // that still touch are moved apart. The busiest address starts (and usually stays) in the middle. Same capture,
  // same picture: nothing random.
  const list = hosts.filter(h => kept.has(h)), hub = list[0];
  const wOf = (h: string) => Math.max(96, Math.min(190, h.length * 6.6 + 22));
  const edges = [...talk.values()].filter(t => kept.has(t.a) && kept.has(t.b));
  const at = layout(list, edges.map(t => [t.a, t.b, t.n] as [string, string, number]), wOf);

  const ids = new Map<string, string>();
  for (const h of list) {
    const id = uid('DB:'), p = at.get(h)!;
    ids.set(h, id);
    page.boxes.push({ id, text: h, shape: 'box', x: p.x, y: p.y, w: wOf(h), h: 30, fs: 9, color: h === hub ? '#A6321F' : '#1F5FD6', props: { Packets: seen.get(h)!.toLocaleString(currentLang()) } });
  }
  let links = 0;
  for (const t of [...talk.values()].sort((x, y) => y.n - x.n)) {
    if (!kept.has(t.a) || !kept.has(t.b)) continue;
    page.links.push({ id: uid('DL:'), a: ids.get(t.a)!, b: ids.get(t.b)!, label: `${protocols(t.protos)} · ${t.n.toLocaleString(currentLang())}`, width: t.n > 1000 ? 2.4 : t.n > 100 ? 1.8 : 1.2 });
    links++;
  }
  const left = hosts.length - list.length;
  const top = Math.min(...[...at.values()].map(p => p.y)) - 50, leftX = Math.min(...[...at.values()].map(p => p.x)) - 100;
  page.texts.push({ id: uid('DT:'), text: `${name} · ${tn(rows.length, '{n} packet', '{n} packets', { n: rows.length.toLocaleString(currentLang()) })} · ${left ? t('{n} addresses (the {busiest} busiest of {all})', { n: list.length, busiest: MAX_HOSTS, all: hosts.length }) : tn(list.length, '{n} address', '{n} addresses')}`, x: leftX, y: top, size: 10, color: '#5B6270', b: true });
  return { page, hosts: list.length, links, left };
}

/** Positions for a small graph (up to 24 boxes): a few hundred steps of springs and repulsion, then overlaps removed. */
function layout(nodes: string[], edges: [string, string, number][], wOf: (h: string) => number): Map<string, { x: number; y: number }> {
  const n = nodes.length, idx = new Map(nodes.map((h, i) => [h, i]));
  const x = new Float64Array(n), y = new Float64Array(n);
  // start: the busiest in the middle, the rest on a circle in order of how busy they are
  for (let i = 1; i < n; i++) { const a = -Math.PI / 2 + (2 * Math.PI * (i - 1)) / Math.max(1, n - 1); x[i] = 260 * Math.cos(a); y[i] = 200 * Math.sin(a); }
  const K = 170;
  for (let step = 0, t = 60; step < 400; step++, t *= 0.985) {
    const dx = new Float64Array(n), dy = new Float64Array(n);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      let ex = x[i] - x[j], ey = y[i] - y[j]; const d2 = Math.max(1, ex * ex + ey * ey), d = Math.sqrt(d2);
      if (d < 1e-6) { ex = 1; ey = 0; }
      const f = (K * K) / d;
      dx[i] += (ex / d) * f; dy[i] += (ey / d) * f; dx[j] -= (ex / d) * f; dy[j] -= (ey / d) * f;
    }
    for (const [a, b] of edges) {
      const i = idx.get(a)!, j = idx.get(b)!, ex = x[i] - x[j], ey = y[i] - y[j], d = Math.max(1, Math.hypot(ex, ey)), f = (d * d) / K;
      dx[i] -= (ex / d) * f; dy[i] -= (ey / d) * f; dx[j] += (ex / d) * f; dy[j] += (ey / d) * f;
    }
    for (let i = 0; i < n; i++) {
      dx[i] -= x[i] * 0.02; dy[i] -= y[i] * 0.02;   /* a little pull to the middle keeps loose parts near */
      const d = Math.max(1e-6, Math.hypot(dx[i], dy[i])), m = Math.min(d, t);
      x[i] += (dx[i] / d) * m; y[i] += (dy[i] / d) * m * 0.8;
    }
  }
  // boxes that still overlap (with room for a link label) are pushed apart along the shorter way
  for (let pass = 0; pass < 60; pass++) {
    let moved = false;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const w = (wOf(nodes[i]) + wOf(nodes[j])) / 2 + 30, h = 30 + 34, ox = w - Math.abs(x[i] - x[j]), oy = h - Math.abs(y[i] - y[j]);
      if (ox <= 0 || oy <= 0) continue;
      moved = true;
      if (ox < oy) { const s = (x[i] < x[j] ? -1 : 1) * (ox / 2 + 1); x[i] += s; x[j] -= s; }
      else { const s = (y[i] < y[j] ? -1 : 1) * (oy / 2 + 1); y[i] += s; y[j] -= s; }
    }
    if (!moved) break;
  }
  // centred on the busiest address
  const out = new Map<string, { x: number; y: number }>();
  nodes.forEach((h, i) => out.set(h, { x: Math.round(x[i] - x[0]), y: Math.round(y[i] - y[0]) }));
  return out;
}
