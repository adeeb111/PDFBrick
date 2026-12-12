// Meaning search: words that mean the same thing are found together ("time off" finds "vacation"). The model is
// Model2Vec's potion-base-8M (MinishLab, MIT): a table with a short list of numbers for each word piece. A sentence's
// meaning is the average of its pieces' numbers; two sentences mean much the same when their averages point the same
// way. No neural network runs, so it is quick on any PC. After model2vec's own encode (MIT, THIRD-PARTY-NOTICES).
import { t } from '../i18n/i18n';

export interface Meaning { embed(text: string): Float32Array; dims: number }

// ---- the word pieces (BERT's WordPiece, as the model's tokenizer.json describes it)

interface Tok { vocab: Map<string, number>; unk: number | undefined; prefix: string; lower: boolean; accents: boolean; most: number }

export function tokenizer(json: unknown): Tok {
  const j = json as { model?: { type?: string; vocab?: Record<string, number>; unk_token?: string; continuing_subword_prefix?: string; max_input_chars_per_word?: number }; normalizer?: { type?: string; lowercase?: boolean; strip_accents?: boolean | null } };
  if (j.model?.type !== 'WordPiece' || !j.model.vocab) throw new Error(t('This meaning model uses word pieces PDFBrick cannot read.'));
  const vocab = new Map(Object.entries(j.model.vocab));
  const lower = j.normalizer?.lowercase !== false;
  return { vocab, unk: vocab.get(j.model.unk_token ?? '[UNK]'), prefix: j.model.continuing_subword_prefix ?? '##', lower, accents: j.normalizer?.strip_accents ?? lower, most: j.model.max_input_chars_per_word ?? 100 };
}

const isPunct = (c: string) => /[\p{P}\p{S}]/u.test(c) || /[!-/:-@[-`{-~]/.test(c);
const isCJK = (cp: number) => (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x20000 && cp <= 0x2a6df) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0x2f800 && cp <= 0x2fa1f);

/** Text to word-piece ids: cleaned, lower case and without accents (as the model was made), split at spaces and
 *  punctuation, each word into the longest pieces the model knows. Unknown words are left out. */
export function pieces(t: Tok, text: string, most = 512): number[] {
  let s = text.replace(/[\u0000�]|[\p{Cc}]/gu, c => (/\s/.test(c) ? ' ' : ''));
  s = [...s].map(c => (isCJK(c.codePointAt(0)!) ? ` ${c} ` : c)).join('');
  if (t.lower) s = s.toLowerCase();
  if (t.accents) s = s.normalize('NFD').replace(/\p{Mn}/gu, '');
  const words: string[] = [];
  for (const w of s.split(/\s+/)) {
    let cur = '';
    for (const c of w) { if (isPunct(c)) { if (cur) words.push(cur); words.push(c); cur = ''; } else cur += c; }
    if (cur) words.push(cur);
  }
  const out: number[] = [];
  for (const w of words) {
    if (out.length >= most) break;
    const cs = [...w];
    if (cs.length > t.most) continue;
    const got: number[] = [];
    let start = 0, ok = true;
    while (start < cs.length) {
      let end = cs.length, id: number | undefined;
      while (start < end) { const sub = (start ? t.prefix : '') + cs.slice(start, end).join(''); id = t.vocab.get(sub); if (id !== undefined) break; end--; }
      if (id === undefined) { ok = false; break; }
      got.push(id); start = end;
    }
    if (ok) out.push(...got);
  }
  return out.filter(id => id !== t.unk).slice(0, most);
}

// ---- the table of numbers (a safetensors file)

function tensor(buf: Uint8Array, head: Record<string, { dtype: string; shape: number[]; data_offsets: [number, number] }>, name: string, base: number): { data: Float32Array | Int32Array; shape: number[] } | null {
  const h = head[name];
  if (!h) return null;
  const [a, b] = h.data_offsets, raw = buf.slice(base + a, base + b);
  if (h.dtype === 'F32') return { data: new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4), shape: h.shape };
  if (h.dtype === 'I32' || h.dtype === 'I64') {
    const n = h.shape.reduce((x, y) => x * y, 1), out = new Int32Array(n), dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    for (let i = 0; i < n; i++) out[i] = h.dtype === 'I32' ? dv.getInt32(i * 4, true) : Number(dv.getBigInt64(i * 8, true));
    return { data: out, shape: h.shape };
  }
  if (h.dtype === 'F16') {
    const n = raw.byteLength / 2, out = new Float32Array(n), dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    for (let i = 0; i < n; i++) out[i] = half(dv.getUint16(i * 2, true));
    return { data: out, shape: h.shape };
  }
  throw new Error(t('This meaning model stores its numbers as {type}, which PDFBrick cannot read.', { type: String(h.dtype) }));
}
function half(h: number): number {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff;
  return e === 0 ? s * 2 ** -14 * (f / 1024) : e === 31 ? (f ? NaN : s * Infinity) : s * 2 ** (e - 15) * (1 + f / 1024);
}

/** The model from its two files. Newer models may weigh each piece, or share rows between pieces (a "mapping"). */
export function loadMeaning(tokenizerJson: unknown, safetensors: Uint8Array): Meaning {
  const tok = tokenizer(tokenizerJson);
  const n = Number(new DataView(safetensors.buffer, safetensors.byteOffset, 8).getBigUint64(0, true));
  const head = JSON.parse(new TextDecoder().decode(safetensors.subarray(8, 8 + n)));
  const emb = tensor(safetensors, head, 'embeddings', 8 + n);
  if (!emb || emb.shape.length !== 2) throw new Error(t('This meaning model has no table of numbers.'));
  const weights = tensor(safetensors, head, 'weights', 8 + n)?.data as Float32Array | undefined;
  const mapping = tensor(safetensors, head, 'mapping', 8 + n)?.data as Int32Array | undefined;
  const [rows, dims] = emb.shape, E = emb.data as Float32Array;
  return {
    dims,
    embed(text: string) {
      const v = new Float32Array(dims);
      let total = 0;
      for (const id of pieces(tok, text)) {
        const row = mapping ? mapping[id] : id;
        if (row === undefined || row < 0 || row >= rows) continue;
        const w = weights ? weights[id] : 1;
        for (let k = 0, o = row * dims; k < dims; k++) v[k] += E[o + k] * w;
        total += w;
      }
      if (total) { let len = 0; for (let k = 0; k < dims; k++) len += v[k] * v[k]; len = Math.sqrt(len) || 1; for (let k = 0; k < dims; k++) v[k] /= len; }
      return v;
    },
  };
}

/** How alike two meanings are: 1 the same, 0 unrelated (both have length one). */
export function alike(a: Float32Array, b: Float32Array): number { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; }

// ---- on this PC (desktop app): shipped inside the installer, read from the app's folder

let loaded: Promise<Meaning | null> | null = null;
const desktop = () => '__TAURI_INTERNALS__' in window;
async function invoke<T>(cmd: string, args?: Record<string, unknown>) { const { invoke } = await import('@tauri-apps/api/core'); return invoke<T>(cmd, args); }

export const meaningReady = (): Promise<boolean> => desktop() ? invoke<boolean>('meaning_ready').catch(() => false) : Promise.resolve(false);
/** The model, read once and kept while the app is open; null when it is not on this PC. */
export function meaning(): Promise<Meaning | null> {
  loaded ??= (async () => {
    if (!(await meaningReady())) return null;
    const [tj, st] = await Promise.all([invoke<ArrayBuffer>('meaning_read', { name: 'tokenizer.json' }), invoke<ArrayBuffer>('meaning_read', { name: 'model.safetensors' })]);
    return loadMeaning(JSON.parse(new TextDecoder().decode(tj)), new Uint8Array(st));
  })().catch(() => { loaded = null; return null; });
  return loaded;
}

// ---- the kind of message, by meaning (after semantic-router's idea, MIT: the nearest example sentence decides)

export const EXAMPLES: Record<'ask' | 'find' | 'act' | 'hello' | 'help', string[]> = {
  ask: ['what did we pay for this', 'when does the contract end', 'how many days of leave do I get', 'who signed the agreement', 'what is the total on the invoice', 'summarize the report', 'what does the policy say about refunds'],
  find: ['find the contract', 'where is the insurance letter', 'show me last year\'s tax forms', 'look for the lease', 'which files mention the warranty'],
  act: ['combine these into one pdf', 'make the scans searchable', 'turn the receipts into a spreadsheet', 'compress the files for email', 'add page numbers and a password', 'put the invoices into one workbook', 'convert each file to pdf'],
  hello: ['hello', 'hi there', 'thanks', 'good morning'],
  help: ['what can you do', 'how do I use this', 'help me get started'],
};
let book: { intent: keyof typeof EXAMPLES; v: Float32Array }[] | null = null, bookFor: Meaning | null = null;
/** The intent whose example is nearest in meaning, and how near (0 to 1). */
export function nearestIntent(m: Meaning, text: string): { intent: keyof typeof EXAMPLES; score: number } {
  if (bookFor !== m) { book = Object.entries(EXAMPLES).flatMap(([k, xs]) => xs.map(x => ({ intent: k as keyof typeof EXAMPLES, v: m.embed(x) }))); bookFor = m; }
  const q = m.embed(text);
  let best = { intent: 'ask' as keyof typeof EXAMPLES, score: -1 };
  for (const e of book!) { const s = alike(q, e.v); if (s > best.score) best = { intent: e.intent, score: s }; }
  return best;
}
