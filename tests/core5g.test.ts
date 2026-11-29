// 5G core: PFCP on N4 and the SBI (HTTP/2 + HPACK + JSON), from a synthetic capture.
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import { records, headers } from '../src/packets/capread';
import { pfcpLine, SbiConn, huffman } from '../src/packets/core5g';

function read(file: string) {
  const conns = new Map<string, SbiConn>(), out: string[] = [];
  for (const r of records(new Uint8Array(fs.readFileSync(file)))) {
    if (r.k !== 'pkt') continue;
    const h = headers(r.p.fr, r.p.link);
    for (const s of h.sig) {
      if (s.kind === 'pfcp') out.push(pfcpLine(s.bytes));
      if (s.kind === 'sbi') {
        let c = conns.get(s.conn!);
        if (!c) { const [a, z] = s.conn!.split('>'); c = new SbiConn(conns.get(`${z}>${a}`)); conns.set(s.conn!, c); }
        out.push(...c.lines(s.bytes));
      }
    }
  }
  return out;
}

describe('5G core signalling', () => {
  const lines = read('tests/fixtures/pcap/core5g.pcap');
  it('reads PFCP: messages, SEIDs, node ids, causes and the rules', () => {
    expect(lines[0]).toBe('PFCP Association Setup Request · seq 1 · Node ID 192.0.2.10 · Recovery Time Stamp');
    expect(lines[1]).toContain('Cause 1 (Request accepted)');
    expect(lines[2]).toBe('PFCP Session Establishment Request · SEID 0x0000000000000000 · seq 2 · Node ID 192.0.2.10 · F-SEID 0x0000000000001122 192.0.2.10 · UE IP 10.45.0.2 · Create PDR ×2 · Create FAR ×2');
    expect(lines[3]).toContain('Cause 64 (Request rejected)');
  });
  it('reads the SBI: service, path, status and the key JSON fields, across the HPACK table', () => {
    const sbi = lines.slice(4);
    expect(sbi).toContain('SBI POST /nsmf-pdusession/v1/sm-contexts (SMF PDU session) · stream 1');
    expect(sbi).toContain('SBI body · stream 1 · supi imsi-001010000000001 · pduSessionId 1 · dnn internet · sNssai {"sst":1} · anType 3GPP_ACCESS · ratType NR');
    expect(sbi).toContain('SBI 201 to /nsmf-pdusession/v1/sm-contexts · stream 1');
    // the second request is written with indexes into the table the first one filled
    expect(sbi).toContain('SBI POST /nsmf-pdusession/v1/sm-contexts (SMF PDU session) · stream 3');
    expect(sbi).toContain('SBI 404 to /nudm-sdm/v2/imsi-001010000000009/am-data · stream 5 · problem details');
    expect(sbi.some(l => l.includes('cause USER_NOT_FOUND'))).toBe(true);
  });
  it('decodes Huffman strings (RFC 7541 C.4.1)', () => {
    expect(huffman(new Uint8Array([0xf1, 0xe3, 0xc2, 0xe5, 0xf2, 0x3a, 0x6b, 0xa0, 0xab, 0x90, 0xf4, 0xff]))).toBe('www.example.com');
  });
  it('survives damaged SBI and PFCP bytes', () => {
    let seed = 3; const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296;
    for (let k = 0; k < 400; k++) {
      const b = new Uint8Array(Math.floor(rnd() * 80)).map(() => Math.floor(rnd() * 256));
      expect(() => { pfcpLine(b); new SbiConn().lines(b); }).not.toThrow();
    }
  });
});
