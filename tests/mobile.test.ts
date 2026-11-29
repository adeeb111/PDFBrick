import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { records, headers } from '../src/packets/capread';
import { signalLines } from '../src/packets/mobile';

// core.pcap holds topogram's synthetic 4G / 5G frames; core-expected.json is what topogram's decoders say about each
// (make-core.py). Every fact topogram gives must be in PDFBrick's lines for the same frame.
const want = JSON.parse(readFileSync('tests/fixtures/pcap/core-expected.json', 'utf8')) as string[][];

describe('4G / 5G core signalling (topogram port)', () => {
  const got: string[] = [];
  for (const r of records(new Uint8Array(readFileSync('tests/fixtures/pcap/core.pcap')))) {
    if (r.k !== 'pkt') continue;
    const h = headers(r.p.fr, r.p.link);
    got.push(h.sig.flatMap(s => signalLines(s.kind, s.bytes)).join('\n').replace(/(^|> )(EMM|ESM|5GMM|5GSM) /gm, '$1'));
  }
  it('reads every frame', () => expect(got.length).toBe(want.length));
  want.forEach((facts, i) => {
    const real = facts.filter(f => f !== 'ERROR');
    if (!real.length) return;
    it(`frame ${i + 1}: ${real[0]}`, () => { for (const f of real) expect(got[i]).toContain(f); });
  });
  it('never shows an authentication vector or a ciphered message', () => {
    const all = got.join('\n');
    expect(all).toContain('authentication vector present (values not read)');
    expect(all).not.toMatch(/0f1e2d3c4b5a6978/i);
  });
});
