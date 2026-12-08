// @vitest-environment happy-dom
// Meaning search with a tiny made-up Model2Vec model (the real one ships in the installer): word pieces as BERT cuts
// them, the table read from a safetensors file, "time off" finding "vacation", and times said in plain words.
import { describe, it, expect } from 'vitest';
import { tokenizer, pieces, loadMeaning, alike, nearestIntent } from '../src/agent/meaning';
import { retrieve, enough, type Doc } from '../src/agent/find';
import { whenSaid, datesIn, fromThen } from '../src/agent/when';
import { respond } from '../src/agent/chat';

const VOCAB = ['[PAD]', '[UNK]', 'vacation', 'time', 'off', 'leave', 'holiday', 'invoice', 'total', 'pay', 'un', '##believ', '##able', 'cafe', ',', '.', 'parking', 'car', 'days', 'policy'];
const TOK = { normalizer: { type: 'BertNormalizer', lowercase: true }, model: { type: 'WordPiece', unk_token: '[UNK]', continuing_subword_prefix: '##', vocab: Object.fromEntries(VOCAB.map((w, i) => [w, i])) } };
/* three directions: rest from work, money, cars */
const DIR: Record<string, number[]> = { vacation: [1, 0, 0], time: [0.8, 0.2, 0], off: [0.9, 0, 0.1], leave: [1, 0, 0.05], holiday: [0.95, 0.05, 0], days: [0.6, 0.1, 0], policy: [0.3, 0.3, 0.3], invoice: [0, 1, 0], total: [0, 0.9, 0.1], pay: [0.05, 1, 0], parking: [0, 0.1, 1], car: [0, 0, 1] };

function safetensors(rows: number[][], dtype: 'F32' | 'F16' = 'F32'): Uint8Array {
  const flat = rows.flat(), bytes = dtype === 'F32' ? new Uint8Array(new Float32Array(flat).buffer) : f16(flat);
  const head = new TextEncoder().encode(JSON.stringify({ embeddings: { dtype, shape: [rows.length, rows[0].length], data_offsets: [0, bytes.length] } }));
  const out = new Uint8Array(8 + head.length + bytes.length);
  new DataView(out.buffer).setBigUint64(0, BigInt(head.length), true); out.set(head, 8); out.set(bytes, 8 + head.length);
  return out;
}
function f16(xs: number[]): Uint8Array {
  const out = new Uint8Array(xs.length * 2), dv = new DataView(out.buffer);
  xs.forEach((x, i) => { if (x === 0) return dv.setUint16(i * 2, 0, true); const e = Math.floor(Math.log2(Math.abs(x))), f = Math.round((Math.abs(x) / 2 ** e - 1) * 1024); dv.setUint16(i * 2, (x < 0 ? 0x8000 : 0) | ((e + 15) << 10) | f, true); });
  return out;
}
const rows = VOCAB.map(w => DIR[w] ?? [0.01, 0.01, 0.01]);
const M = loadMeaning(TOK, safetensors(rows));

describe('word pieces', () => {
  it('cuts words as BERT does: lower case, accents off, punctuation apart, longest pieces, unknown words left out', () => {
    const t = tokenizer(TOK);
    expect(pieces(t, 'Unbelievable, CAFÉ.')).toEqual([10, 11, 12, 14, 13, 15]);
    expect(pieces(t, 'zebra vacation')).toEqual([2]);
  });
  it('refuses a model whose word pieces it cannot read', () => {
    expect(() => tokenizer({ model: { type: 'BPE', vocab: {} } })).toThrow();
  });
});

describe('the table', () => {
  it('reads 32-bit and 16-bit numbers alike', () => {
    const half = loadMeaning(TOK, safetensors(rows, 'F16'));
    expect(alike(M.embed('vacation'), half.embed('vacation'))).toBeGreaterThan(0.999);
  });
  it('words that mean the same are near; others are not', () => {
    expect(alike(M.embed('time off'), M.embed('vacation'))).toBeGreaterThan(0.9);
    expect(alike(M.embed('time off'), M.embed('parking car'))).toBeLessThan(0.3);
  });
});

const DOCS: Doc[] = [
  { path: 'hr.docx', name: 'hr.docx', units: [{ where: 'Paragraph 3', text: 'Each employee gets 20 vacation days.' }] },
  { path: 'car.pdf', name: 'car.pdf', units: [{ where: 'Page 1', page: 1, text: 'Parking for the car is behind the building.' }] },
];
describe('meaning search', () => {
  it('finds the passage by meaning when no word is shared', () => {
    expect(enough(retrieve(DOCS, 'time off', 6))).toBe(false);
    const ps = retrieve(DOCS, 'time off', 6, M);
    expect(ps[0].name).toBe('hr.docx');
    expect(enough(ps)).toBe(true);
  });
  it('knows a greeting from a question by its nearest example', () => {
    expect(nearestIntent(M, 'invoice total').intent).not.toBe('hello');
  });
  it('the chat answers by meaning', async () => {
    const r = await respond('what is the holiday leave?', { docs: async () => structuredClone(DOCS), attached: [], model: false, meaning: M });
    expect(r.kind === 'answer' && r.cites[0].name).toBe('hr.docx');
  });
});

describe('times in plain words', () => {
  const now = new Date(2026, 11, 7, 15, 0);
  const span = (s: string) => { const w = whenSaid(s, now); return w && [new Date(w.from).toDateString(), new Date(w.to).toDateString(), w.said]; };
  it.each([
    ['invoices from last month', ['Sun Nov 01 2026', 'Mon Nov 30 2026', 'last month']],
    ['what did we pay in March', ['Sun Mar 01 2026', 'Tue Mar 31 2026', 'in march']],
    ['the december statements', ['Tue Dec 01 2026', 'Thu Dec 31 2026', 'december']],
    ['scans from yesterday', ['Sun Dec 06 2026', 'Sun Dec 06 2026', 'yesterday']],
    ['receipts in 2025', ['Wed Jan 01 2025', 'Wed Dec 31 2025', 'in 2025']],
  ])('%s', (s, want) => expect(span(s)).toEqual(want));
  it('leaves "may" the verb alone', () => expect(whenSaid('you may combine them', now)).toBeNull());
  it('reads dates written in files', () => {
    expect(datesIn('Date: March 4, 2026 · due 2026-04-03 · 4 Nov 2026 · 25/12/2026').map(n => new Date(n).toDateString())).toEqual(['Wed Mar 04 2026', 'Wed Nov 04 2026', 'Fri Apr 03 2026', 'Fri Dec 25 2026']);
  });
  it('a file is from then by its written date, else by when it changed', () => {
    const nov = whenSaid('last month', now)!;
    expect(fromThen(nov, { units: [{ text: 'Invoice date: November 12, 2026' }] })).toBe(true);
    expect(fromThen(nov, { units: [{ text: 'Invoice date: October 2, 2026' }], modified: new Date(2026, 10, 5).getTime() })).toBe(false);
    expect(fromThen(nov, { units: [{ text: 'no date here' }], modified: new Date(2026, 10, 5).getTime() })).toBe(true);
  });
  it('a request for last month\'s invoices takes only those', async () => {
    const docs: Doc[] = [
      { path: 'a.pdf', name: 'Acme invoice 1.pdf', units: [{ where: 'Page 1', page: 1, text: 'Invoice. Date: November 12, 2026. Total $10.' }] },
      { path: 'b.pdf', name: 'Acme invoice 2.pdf', units: [{ where: 'Page 1', page: 1, text: 'Invoice. Date: October 2, 2026. Total $20.' }] },
    ];
    const r = await respond('combine the invoices from last month into one pdf', { docs: async () => docs, attached: [], model: false, now });
    expect(r.kind === 'plan' && r.files.map(f => f.name)).toEqual(['Acme invoice 1.pdf']);
  });
});
