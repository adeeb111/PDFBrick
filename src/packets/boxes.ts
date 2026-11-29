// A packet drawn as boxes, outermost header first, the way packets are drawn on a whiteboard - in plain text, so it
// can go into a document, a ticket or an email and still line up:
//   +-----+----------+------+------------+
//   | Eth | VLAN 100 | IPv4 | TCP -> 179 |
//   +-----+----------+------+------------+

/** The short name of a header line for its box: "VLAN 100", "MPLS 16001/524289", "IPv4", "TCP 51000 → 179". */
export function boxName(layer: string): string {
  let m: RegExpExecArray | null;
  if ((m = /^(S-)?VLAN \d+/.exec(layer))) return m[0];
  if (layer.startsWith('MPLS ')) return 'MPLS ' + [...layer.matchAll(/(?:^MPLS |\/ )(\d+)/g)].map(x => x[1]).join('/');
  if ((m = /^(TCP|UDP|SCTP) (\d+ (?:→|->) \d+)/.exec(layer))) return `${m[1]} ${m[2]}`;
  if ((m = /^(VXLAN|Geneve) VNI \d+/.exec(layer))) return m[0];
  if ((m = /^GTP-U TEID 0x[0-9a-f]+/.exec(layer))) return m[0];
  if (/^Eth\b/.test(layer)) return 'Eth';
  if (/^\(.*\)$/.test(layer)) return layer.slice(1, -1).slice(0, 24);
  const first = layer.split(/[ :(]/)[0];
  return first.length > 1 ? first : layer.slice(0, 16);
}

// arrows as two plain characters: a font without → would put the box edges out of line
const plain = (s: string) => s.replace(/→/g, '->').replace(/›/g, '>');

/** The boxes, wrapped to rows of at most `width` characters, then each header's details below them. */
export function packetBoxes(layers: string[], width = 76): string {
  layers = layers.map(plain);
  const names = layers.map(boxName);
  const rows: string[][] = [[]];
  let used = 1;
  for (const n of names) {
    const w = n.length + 3;
    if (used + w > width && rows[rows.length - 1].length) { rows.push([]); used = 1; }
    rows[rows.length - 1].push(n); used += w;
  }
  const out: string[] = [];
  for (const r of rows) {
    const rule = '+' + r.map(n => '-'.repeat(n.length + 2)).join('+') + '+';
    out.push(rule, '| ' + r.join(' | ') + ' |', rule);
  }
  const listed = layers.map((l, i) => [names[i], l]).filter(([n, l]) => n !== l);
  const pad = Math.min(24, Math.max(0, ...listed.map(([n]) => n.length)));
  out.push('');
  for (const [n, l] of listed) out.push(`${n.padEnd(pad)}  ${l}`);
  return out.join('\n').replace(/\n$/, '');
}

/** The colour family of a header, so the stack reads at a glance: links, labels, IP, transport, tunnels. */
export function boxKind(name: string): 'link' | 'label' | 'ip' | 'transport' | 'tunnel' | 'other' {
  if (/^(Eth|S-VLAN|VLAN|LLC|PPP|Linux cooked)/.test(name)) return 'link';
  if (/^(MPLS|pseudowire|G-ACh)/.test(name)) return 'label';
  if (/^(IPv4|IPv6|ARP)/.test(name)) return 'ip';
  if (/^(TCP|UDP|SCTP|ICMP|ICMPv6)/.test(name)) return 'transport';
  if (/^(VXLAN|Geneve|GTP-U|GRE|ESP|AH|MACsec|PPPoE)/.test(name)) return 'tunnel';
  return 'other';
}
