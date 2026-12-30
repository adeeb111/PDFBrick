// PDFs locked for certain people's certificates (the "Adobe.PubSec" lock, adbe.pkcs7.s4 and s5). Each such file carries
// envelopes, one or more, that only the private key of a person it was made for opens; the key to the pages is worked out
// from what is inside. With that person's own .p12 or .pfx file this makes a plain copy. A publisher's DRM is not this
// lock: it is refused, never tried. Everything runs offline.
import forge from 'node-forge';
import {
  PDFArray, PDFBool, PDFContext, PDFDict, PDFHexString, PDFName, PDFNumber, PDFObject, PDFObjectStreamParser, PDFParser,
  PDFRawStream, PDFRef, PDFStreamWriter, PDFString, PDFWriter,
} from 'pdf-lib';
import { t } from '../i18n/i18n';
import { bin, bytes as fromBin, digest, readIdentities, type Identity } from './certs';

/** Why a file was not opened: the message is for the person, the code for the window. */
export type CertUnlockCode = 'certificate-file' | 'not-recipient' | 'unsupported' | 'not-certificate-lock' | 'damaged';
export class CertUnlockError extends Error {
  readonly code: CertUnlockCode;
  constructor(code: CertUnlockCode, message: string) { super(message); this.name = 'CertUnlockError'; this.code = code; }
}
const unsupported = (why: string) => new CertUnlockError('unsupported', t('This document is locked in a way PDFBrick cannot open yet ({why})', { why }));
const damaged = () => new CertUnlockError('damaged', t('The lock was opened, but the document inside could not be read. The file may be damaged'));

const N = (s: string) => PDFName.of(s);

// ---- Reading the file, still locked ----

/** pdf-lib's reader with the parts it keeps to itself (their names are the same at run time). */
interface Inside {
  bytes: { offset(): number; moveTo(n: number): void; slice(a: number, b: number): Uint8Array };
  context: PDFContext;
  parseDocument(): Promise<PDFContext>;
  parseObject(): PDFObject;
  parseIndirectObjectHeader(): PDFRef;
  parseIndirectObject(): Promise<PDFRef>;
  skipWhitespaceAndComments(): void;
  parseDictOrStream(): PDFObject;
  findEndOfStreamFallback(start: unknown): number;
  maybeRecoverRoot(): void;
}
const Base = PDFParser as unknown as new (b: Uint8Array) => Inside;

/** Reads every object as it stands, in the file's order. Object streams are left packed, for they are locked too. */
class LockedReader extends Base {
  readonly found: [PDFRef, PDFObject][] = [];
  /** where the lock is described: said by any of the file's trailers */
  lock: PDFObject | undefined;
  private looseAt = -1;
  private readonly loose: [PDFRawStream, number][] = [];

  override async parseIndirectObject(): Promise<PDFRef> {
    const at = this.bytes.offset(), ref = this.parseIndirectObjectHeader();
    this.skipWhitespaceAndComments();
    const object = this.parseObject();
    if (object instanceof PDFRawStream && object.dict.lookup(N('Type')) === N('XRef')) {
      this.bytes.moveTo(at);
      await super.parseIndirectObject();
      this.lock = this.context.trailerInfo.Encrypt ?? this.lock;
      return ref;
    }
    this.skipWhitespaceAndComments();
    const end = this.bytes.offset();
    if (bin(this.bytes.slice(end, end + 6)) === 'endobj') this.bytes.moveTo(end + 6);
    this.found.push([ref, object]);
    this.context.assign(ref, object);
    return ref;
  }
  /* A stream whose length is written elsewhere is cut at the word "endstream", and a line end before it is taken off:
     in locked bytes that line end can be the last byte of the content. Such streams are cut again by their length. */
  override findEndOfStreamFallback(start: unknown): number { this.looseAt = this.bytes.offset(); return super.findEndOfStreamFallback(start); }
  override parseDictOrStream(): PDFObject {
    const o = super.parseDictOrStream();
    if (this.looseAt >= 0 && o instanceof PDFRawStream) this.loose.push([o, this.looseAt]);
    this.looseAt = -1;
    return o;
  }
  /** The page list's root may still be packed away: it is looked for once everything is open. */
  override maybeRecoverRoot(): void { /* see recover() */ }
  recover() { super.maybeRecoverRoot(); }

  async read(): Promise<PDFDict | undefined> {
    await this.parseDocument();
    this.lock = this.context.trailerInfo.Encrypt ?? this.lock;
    for (const [s, at] of this.loose) {
      const n = this.context.lookup(s.dict.get(N('Length')));
      if (!(n instanceof PDFNumber)) continue;
      const end = at + n.asNumber();
      if (end > at && /^\s*endstream/.test(bin(this.bytes.slice(end, end + 16)))) (s as { contents: Uint8Array }).contents = this.bytes.slice(at, end);
    }
    const lock = this.context.lookup(this.lock);
    return lock instanceof PDFDict ? lock : undefined;
  }
}

const nameIn = (d: PDFDict, key: string) => { const v = d.lookup(N(key)); return v instanceof PDFName ? v.decodeText() : undefined; };
const numberIn = (d: PDFDict, key: string) => { const v = d.lookup(N(key)); return v instanceof PDFNumber ? v.asNumber() : undefined; };
const flagIn = (d: PDFDict, key: string) => { const v = d.lookup(N(key)); return v instanceof PDFBool ? v.asBoolean() : undefined; };
export const isText = (o: unknown): o is PDFString | PDFHexString => o instanceof PDFString || o instanceof PDFHexString;

/** Whether the bytes name this lock at all: nearly every file does not, and is then not read a second time. */
function mentions(b: Uint8Array): boolean {
  const latin1 = new TextDecoder('latin1'), step = 8 * 1024 * 1024;
  for (let at = 0; at < b.length; at += step) if (latin1.decode(b.subarray(at, at + step + 16)).includes('Adobe.PubSec')) return true;
  return false;
}

/** Whether a PDF is locked for certificate holders (and not with a password, or by a publisher's DRM). */
export async function certLocked(bytes: Uint8Array): Promise<boolean> {
  if (!mentions(bytes)) return false;
  try { const lock = await new LockedReader(bytes).read(); return !!lock && nameIn(lock, 'Filter') === 'Adobe.PubSec'; } catch { return false; }
}

// ---- The envelopes ----

const { asn1 } = forge;
type Asn1 = forge.asn1.Asn1;
const kids = (a: Asn1 | undefined) => (Array.isArray(a?.value) ? a.value as Asn1[] : []);
const isOid = (a: Asn1 | undefined) => a?.type === asn1.Type.OID && a.tagClass === asn1.Class.UNIVERSAL;
const oidOf = (a: Asn1 | undefined) => (isOid(a) ? asn1.derToOid(a!.value as string) : '');
/** An octet string's bytes: some programs write it in several parts. */
const octets = (a: Asn1 | undefined): string => (Array.isArray(a?.value) ? a.value.map(octets).join('') : String(a?.value ?? ''));
const hex = (s: string) => forge.util.bytesToHex(s).replace(/^(00)+(?=.)/, '');

const RSA = '1.2.840.113549.1.1.1', ENVELOPED = '1.2.840.113549.1.7.3';
const CIPHERS: Record<string, [forge.cipher.Algorithm, number]> = {
  '2.16.840.1.101.3.4.1.2': ['AES-CBC', 16], '2.16.840.1.101.3.4.1.22': ['AES-CBC', 24], '2.16.840.1.101.3.4.1.42': ['AES-CBC', 32],
  '1.2.840.113549.3.7': ['3DES-CBC', 24],
};

/** What an envelope holds, or null when it was not made for this person. */
function openEnvelope(der: Uint8Array, ids: Identity[]): string | null {
  let body: Asn1[];
  try {
    const all = kids((asn1.fromDer as unknown as (b: string, o: object) => Asn1)(bin(der), { strict: false, parseAllBytes: false, decodeBitStrings: false }));
    if (oidOf(all[0]) !== ENVELOPED) throw new Error();
    body = kids(kids(all[1])[0]);
  } catch { throw damaged(); }
  const U = asn1.Class.UNIVERSAL;
  const people = body.find(x => x.tagClass === U && x.type === asn1.Type.SET), at = people ? body.indexOf(people) : -1;
  const [, how, sealed] = kids(body[at + 1]);
  if (!people || !how || !sealed) throw damaged();
  let odd = '';
  for (const person of kids(people)) {
    /* (a tagged one is for an elliptic-curve key or a shared secret: another person's) */
    if (person.tagClass !== U || person.type !== asn1.Type.SEQUENCE) continue;
    const [, who, alg, locked] = kids(person);
    if (!who || !locked || (who.tagClass === U && kids(who).length !== 2)) continue;
    /* named by issuer and serial number, or by the key's identifier */
    const id = ids.find(id => who.tagClass === U
      ? hex(String(kids(who)[1]?.value ?? '')) === hex(fromHex(id.info.serial)) && asn1.toDer(kids(who)[0]).getBytes() === id.info.issuerDer
      : !!id.info.keyId && forge.util.bytesToHex(octets(who)) === id.info.keyId);
    if (!id) continue;
    const kind = oidOf(kids(alg)[0]);
    if (kind !== RSA) { odd = kind; continue; }
    const content = oidOf(kids(how)[0]), cipher = CIPHERS[content];
    if (!cipher) throw unsupported(content);
    try {
      const key = id.key.decrypt(octets(locked));
      if (key.length !== cipher[1]) throw new Error();
      const d = forge.cipher.createDecipher(cipher[0], key);
      d.start({ iv: octets(kids(how)[1]) });
      d.update(forge.util.createBuffer(octets(sealed)));
      if (!d.finish()) throw new Error();
      const out = d.output.getBytes();
      if (out.length < 20) throw new Error();
      return out;
    } catch { throw damaged(); }
  }
  if (odd) throw unsupported(odd);
  return null;
}
const fromHex = (s: string) => forge.util.hexToBytes(s);

/** The permissions, as the number /P holds in a password lock. The PDF reference says the lowest byte comes first; the
 *  programs that make these files write the highest first. The bits no one uses are all 1, which tells the two apart. */
function permissionsOf(s: string): number | null {
  if (s.length < 24) return null;
  const [a, b, c, d] = [...s.slice(20, 24)].map(x => x.charCodeAt(0));
  const lowFirst = a !== 0xff && (a & 0xc0) === 0xc0 && b >= 0xf0 && c === 0xff && d === 0xff;
  return lowFirst ? (d << 24) | (c << 16) | (b << 8) | a : (a << 24) | (b << 16) | (c << 8) | d;
}

// ---- The keys ----

interface Way { kind: 'none' | 'rc4' | 'aes128' | 'aes256'; key: Uint8Array; subtle?: Promise<CryptoKey>; words?: number[] }
const PLAIN: Way = { kind: 'none', key: new Uint8Array() };

/** The lock's settings: how strings, streams and attached files were each locked. */
class Lock {
  readonly metadata: boolean;
  permissions: number | null = null;
  /** what the pages' key is made from, to lock a changed copy for the same people (cert-lock.ts, lockAgain) */
  kept: { seed: Uint8Array; envelopes: Uint8Array[] } | null = null;
  private readonly ways = new Map<string, Promise<Way>>();
  readonly strings: string; readonly streams: string; readonly files: string;
  private readonly version: number;
  private readonly filters: PDFDict | undefined;

  constructor(private readonly dict: PDFDict, private readonly ids: Identity[]) {
    const sub = nameIn(dict, 'SubFilter');
    if (sub !== undefined && sub !== 'adbe.pkcs7.s4' && sub !== 'adbe.pkcs7.s5') throw unsupported(sub);
    this.version = numberIn(dict, 'V') ?? 0;
    const cf = dict.lookup(N('CF'));
    this.filters = cf instanceof PDFDict ? cf : undefined;
    if (!this.filters && this.version > 3) throw unsupported(`V ${this.version}`);
    this.streams = this.filters ? nameIn(dict, 'StmF') ?? 'Identity' : '';
    this.strings = this.filters ? nameIn(dict, 'StrF') ?? 'Identity' : '';
    this.files = this.filters ? nameIn(dict, 'EFF') ?? this.streams : '';
    const main = this.filters?.lookup(N(this.streams));
    this.metadata = !this.filters || ((main instanceof PDFDict ? flagIn(main, 'EncryptMetadata') : undefined) ?? flagIn(dict, 'EncryptMetadata') ?? true);
  }

  /** How the filter of this name locks ('' : the only way there is, in a file without filters). */
  way(name: string): Promise<Way> {
    let w = this.ways.get(name);
    if (!w) this.ways.set(name, w = this.make(name));
    return w;
  }
  private async make(name: string): Promise<Way> {
    if (name === 'Identity') return PLAIN;
    let from = this.dict, kind: Way['kind'] = 'rc4', size: number;
    if (!name) size = this.version === 1 ? 5 : (numberIn(this.dict, 'Length') ?? 40) / 8;
    else {
      const cf = this.filters?.lookup(N(name));
      if (!(cf instanceof PDFDict)) throw damaged();
      from = cf;
      const cfm = nameIn(cf, 'CFM') ?? 'None';
      if (cfm === 'AESV2') { kind = 'aes128'; size = 16; }
      else if (cfm === 'AESV3') { kind = 'aes256'; size = 32; }
      else if (cfm === 'V2') { const n = numberIn(cf, 'Length') || numberIn(this.dict, 'Length') || 128; size = n < 40 ? n : n / 8; }
      else throw unsupported(cfm);
    }
    if (!Number.isInteger(size) || size < 5 || size > 32 || (kind === 'rc4' && size > 16)) throw unsupported(`${size * 8} bit`);

    const said = from.lookup(N('Recipients')), list = (said instanceof PDFArray ? said.asArray().map(o => from.context.lookup(o)) : [said]).filter(isText).map(o => o.asBytes());
    let inside: string | null = null, broken = !list.length;
    /* (one that cannot be read does not stand in the way of the person's own) */
    for (const der of list) try { if ((inside = openEnvelope(der, this.ids)) !== null) break; } catch (e) { if (!(e instanceof CertUnlockError) || e.code !== 'damaged') throw e; broken = true; }
    if (inside === null && broken) throw new CertUnlockError('damaged', t('The list of people this document is locked for could not be read. The file may be damaged'));
    if (inside === null) throw new CertUnlockError('not-recipient', t('This document was not locked for this certificate. Choose the certificate of a person it was made for'));

    const main = !name || name === this.streams || name === this.strings;
    if (main) { const p = permissionsOf(inside); if (p !== null) this.permissions = this.permissions === null ? p : this.permissions & p; }
    const parts = [fromBin(inside.slice(0, 20)), ...list];
    if (main) this.kept ??= { seed: parts[0], envelopes: list };
    if (name && main && !(flagIn(from, 'EncryptMetadata') ?? flagIn(this.dict, 'EncryptMetadata') ?? true)) parts.push(new Uint8Array([255, 255, 255, 255]));
    return { kind, key: (await digest(kind === 'aes256' || this.version >= 5 ? 'SHA-256' : 'SHA-1', parts)).slice(0, size) };
  }
}

// ---- Unlocking the bytes ----

function rc4(key: Uint8Array, data: Uint8Array): Uint8Array {
  const s = new Uint8Array(256), out = new Uint8Array(data.length);
  for (let i = 0; i < 256; i++) s[i] = i;
  for (let i = 0, j = 0; i < 256; i++) { const x = s[i]; j = (j + x + key[i % key.length]) & 255; s[i] = s[j]; s[j] = x; }
  for (let n = 0, i = 0, j = 0; n < data.length; n++) {
    i = (i + 1) & 255; const x = s[i]; j = (j + x) & 255; const y = s[j];
    s[i] = y; s[j] = x; out[n] = data[n] ^ s[(x + y) & 255];
  }
  return out;
}

/** forge's AES by the block, on numbers: its own way in goes through text, far too slow for thousands of strings. */
const { aes: blocks } = forge as unknown as { aes: { _expandKey(key: number[], decrypt: boolean): number[]; _updateBlock(w: number[], input: number[], output: number[], decrypt: boolean): void } };
function aesSmall(way: Way, key: Uint8Array, data: Uint8Array): Uint8Array {
  const words = (u: Uint8Array) => { const v = new DataView(u.buffer, u.byteOffset, u.length); return Array.from({ length: u.length / 4 }, (_, i) => v.getInt32(i * 4)); };
  const w = way.kind === 'aes256' ? way.words ??= blocks._expandKey(words(key), true) : blocks._expandKey(words(key), true);
  const from = new DataView(data.buffer, data.byteOffset, data.length), out = new Uint8Array(data.length - 16), to = new DataView(out.buffer);
  const input = [0, 0, 0, 0], output = [0, 0, 0, 0];
  for (let at = 0; at < out.length; at += 16) {
    for (let i = 0; i < 4; i++) input[i] = from.getInt32(at + 16 + i * 4);
    blocks._updateBlock(w, input, output, true);
    for (let i = 0; i < 4; i++) to.setInt32(at + i * 4, output[i] ^ from.getInt32(at + i * 4));
  }
  return out;
}
/** Pieces this small are done here: handing each to the browser would take longer than the work. */
const SMALL = 2048;
/** What was wrong with a locked piece: cut short (no program locks one so, and part of it is lost), or with another ending
 *  than it should have (some programs write one, and all of it is there; bytes that were never locked have one too). */
type Wrong = (how: 'cut' | 'ending') => void;
const own = (u: Uint8Array) => u as Uint8Array<ArrayBuffer>;
async function aes(way: Way, key: Uint8Array, data: Uint8Array, wrong: Wrong): Promise<Uint8Array> {
  /* the first block starts the chain; a last block cut short cannot be read by anyone */
  const whole = data.length - data.length % 16;
  if (whole < 32 || whole < data.length) wrong('cut');
  if (whole < 32) return new Uint8Array();
  const iv = data.subarray(0, 16), body = data.subarray(16, whole);
  if (body.length <= SMALL) {
    const all = aesSmall(way, key, data.subarray(0, whole)), plain = unpadded(all);
    if (plain === all) wrong('ending');
    return plain;
  }
  const load = () => crypto.subtle.importKey('raw', own(key), 'AES-CBC', false, ['encrypt', 'decrypt']);
  const k = await (way.kind === 'aes256' ? way.subtle ??= load() : load());
  try { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: own(iv) }, k, own(body))); }
  catch {
    /* Its ending is not as it should be, and the browser then gives nothing. One more block with a right ending is put
       after it, so that everything before it is given. */
    wrong('ending');
    const end = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv: own(body.subarray(body.length - 16)) }, k, new Uint8Array()));
    const more = new Uint8Array(body.length + 16); more.set(body); more.set(end, body.length);
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: own(iv) }, k, more));
  }
}
function unpadded(b: Uint8Array): Uint8Array {
  const n = b[b.length - 1];
  return n >= 1 && n <= 16 && b.subarray(b.length - n).every(x => x === n) ? b.subarray(0, b.length - n) : b;
}

async function unlock(way: Way, ref: PDFRef, data: Uint8Array, wrong: Wrong): Promise<Uint8Array> {
  if (way.kind === 'none' || !data.length) return data;
  if (way.kind === 'aes256') return aes(way, way.key, data, wrong);
  const { objectNumber: n, generationNumber: g } = ref, salt = way.kind === 'aes128' ? 'sAlT' : '';
  const md = forge.md.md5.create().update(bin(way.key) + String.fromCharCode(n & 255, (n >> 8) & 255, (n >> 16) & 255, g & 255, (g >> 8) & 255) + salt);
  const key = fromBin(md.digest().getBytes()).subarray(0, Math.min(16, way.key.length + 5));
  return way.kind === 'rc4' ? rc4(key, data) : aes(way, key, data, wrong);
}

const ESCAPED: Record<string, string> = { '\\': '\\\\', '(': '\\(', ')': '\\)', '\r': '\\r', '\n': '\\n' };
async function unlockText(way: Way, ref: PDFRef, s: PDFString | PDFHexString, wrong: Wrong) {
  /* (a line broken off with a backslash is no part of the text; pdf-lib keeps half of such a break when it is two letters long) */
  const whole = s instanceof PDFString && /\\\r\n/.test(s.asString()) ? PDFString.of(s.asString().replace(/\\(\r\n|[\s\S])/g, (m, c: string) => (c === '\r\n' ? '' : m))) : s;
  const plain = bin(await unlock(way, ref, whole.asBytes(), wrong));
  return s instanceof PDFHexString ? PDFHexString.of(forge.util.bytesToHex(plain)) : PDFString.of(plain.replace(/[\\()\r\n]/g, c => ESCAPED[c]));
}
/** A text that PDFBrick once left as it was when it locked a file (one that is an object of its own, or beside a /ByteRange
 *  that is no signature's): unlocked when it was locked, and as it stands when it was not. */
async function unlockMaybe(way: Way, ref: PDFRef, s: PDFString | PDFHexString) {
  let not = false; const plain = await unlockText(way, ref, s, () => { not = true; });
  return not ? s : plain;
}
/** Whether it is a signature, whose own bytes are never locked: a /ByteRange alone, in a note or a program's own data, does
 *  not make it one, and what such a one says is locked like any other text. */
const isSignature = (d: PDFDict) => d.has(N('ByteRange')) && (/^\/(Sig|DocTimeStamp)$/.test(String(d.lookup(N('Type')))) || (!d.has(N('Type')) && d.lookup(N('Filter')) instanceof PDFName));
/** Every string in an object, wherever it is in it, put through `change`. */
export async function changeStrings(o: PDFObject, change: (s: PDFString | PDFHexString, /** beside a /ByteRange that is no signature's */ odd?: boolean) => Promise<PDFObject>): Promise<void> {
  if (o instanceof PDFArray) {
    for (let i = 0; i < o.size(); i++) { const v = o.get(i); if (isText(v)) o.set(i, await change(v)); else if (v instanceof PDFArray || v instanceof PDFDict) await changeStrings(v, change); }
  } else if (o instanceof PDFDict) {
    /* (a signature's own bytes are never locked) */
    const signature = isSignature(o), odd = !signature && o.has(N('ByteRange'));
    for (const [k, v] of o.entries()) {
      if (isText(v)) { if (!(signature && k === N('Contents'))) o.set(k, await change(v, odd && k === N('Contents'))); }
      else if (v instanceof PDFArray || v instanceof PDFDict) await changeStrings(v, change);
    }
  }
}
/** The objects that hold a signature's own bytes, where the signature names them instead of holding them: never locked. */
export function signatureBytes(objects: Iterable<PDFObject>): Set<PDFRef> {
  const out = new Set<PDFRef>();
  const look = (o: PDFObject) => {
    const d = o instanceof PDFRawStream ? o.dict : o;
    if (d instanceof PDFDict) { const c = isSignature(d) ? d.get(N('Contents')) : undefined; if (c instanceof PDFRef) out.add(c); d.values().forEach(look); }
    else if (d instanceof PDFArray) d.asArray().forEach(look);
  };
  for (const o of objects) look(o);
  return out;
}
const unlockStrings = async (way: Way, ref: PDFRef, o: PDFObject, wrong: Wrong) => { if (way.kind !== 'none') await changeStrings(o, (s, odd) => (odd ? unlockMaybe(way, ref, s) : unlockText(way, ref, s, wrong))); };

/** The name of the filter a stream says it was locked with, which is then taken off it: undefined when it says none. */
export function ownFilter(d: PDFDict): string | undefined {
  const f = d.lookup(N('Filter')), p = d.lookup(N('DecodeParms')) ?? d.lookup(N('DP'));
  const nameOf = (o: unknown) => (o instanceof PDFDict ? nameIn(o, 'Name') : undefined) ?? 'Identity';
  if (f === N('Crypt')) { for (const k of ['Filter', 'DecodeParms', 'DP']) d.delete(N(k)); return nameOf(p); }
  if (!(f instanceof PDFArray)) return undefined;
  const at = f.asArray().findIndex(x => d.context.lookup(x) === N('Crypt'));
  if (at < 0) return undefined;
  const drop = (a: PDFArray) => d.context.obj(a.asArray().filter((_, i) => i !== at));
  const name = nameOf(p instanceof PDFArray ? d.context.lookup(p.asArray()[at]) : p);
  d.set(N('Filter'), drop(f));
  d.delete(N('DP')); d.delete(N('DecodeParms'));
  if (p instanceof PDFArray) d.set(N('DecodeParms'), drop(p));
  /* (written once instead of in a list, and not the lock's own: it belongs to the one filter that is left) */
  else if (p instanceof PDFDict && !p.has(N('Name')) && f.size() === 2) d.set(N('DecodeParms'), d.context.obj([p]));
  return name;
}

async function unlockObject(lock: Lock, ref: PDFRef, o: PDFObject, wrong: Wrong): Promise<void> {
  const strings = await lock.way(lock.strings);
  if (!(o instanceof PDFRawStream)) return unlockStrings(strings, ref, o, wrong);
  await unlockStrings(strings, ref, o.dict, wrong);
  const type = o.dict.lookup(N('Type')), said = ownFilter(o.dict);
  const name = said ?? (type === N('Metadata') && !lock.metadata ? 'Identity' : type === N('EmbeddedFile') ? lock.files : lock.streams);
  (o as { contents: Uint8Array }).contents = await unlock(await lock.way(name), ref, o.contents, wrong);
}

/** The person's certificate file. What it says of signing is said here of opening. */
function identitiesOf(p12: Uint8Array, password: string): Identity[] {
  try { return readIdentities(p12, password); }
  catch (e) {
    const said = (e as Error).message;
    const instead = said === t('This certificate uses an elliptic-curve key. PDFBrick can sign with RSA certificates for now (it can check both kinds)') ? t('This certificate uses an elliptic-curve key. PDFBrick can open documents with RSA certificates only, for now')
      : said === t('There is no private key in this file, so it cannot sign') ? t('There is no private key in this file, so it cannot open the document')
      : said === t('The certificate in this file does not belong to its private key, so it cannot sign') ? t('The certificate in this file does not belong to its private key, so it cannot open the document') : said;
    throw new CertUnlockError('certificate-file', instead);
  }
}

/** A plain copy of a PDF locked for certificate holders, opened with one's own certificate file, and what its author allows
 *  (the 32 bits of /P, signed; null when the file does not say). Throws a CertUnlockError, whose message is for the person. */
export async function openWithCertificate(bytes: Uint8Array, p12: Uint8Array, password: string): Promise<{ bytes: Uint8Array; permissions: number | null; /** null: only its attachments were locked, so there is no lock for the whole of it */ lock: { seed: Uint8Array; envelopes: Uint8Array[] } | null; /** texts and parts that were cut short in the file, so that some of what they held is lost */ cut: number }> {
  const reader = new LockedReader(bytes);
  let dict: PDFDict | undefined;
  try { dict = await reader.read(); } catch { throw new CertUnlockError('damaged', t('The file is damaged')); }
  if (!dict || nameIn(dict, 'Filter') !== 'Adobe.PubSec') throw new CertUnlockError('not-certificate-lock', t('This document is not locked with a certificate, so a certificate does not open it'));
  const lock = new Lock(dict, identitiesOf(p12, password)), { context } = reader;
  for (const name of [lock.streams, lock.strings]) await lock.way(name);
  /* (attachments may be for other people: that counts only when there are any) */
  if ([...reader.found].some(([, o]) => o instanceof PDFRawStream && o.dict.lookup(N('Type')) === N('EmbeddedFile'))) await lock.way(lock.files);

  const lockAt = reader.lock instanceof PDFRef ? reader.lock : undefined;
  let packed = false, cut = 0;
  const wrong: Wrong = how => { if (how === 'cut') cut++; };
  const signed = signatureBytes([...reader.found].map(([, o]) => o));
  /* In the file's order: where an object was saved twice, the later one counts, packed away or not. */
  for (const [ref, o] of reader.found) {
    if (ref === lockAt || o === dict) continue;
    /* (a text that is an object of its own is locked like any other) */
    if (isText(o)) { const way = await lock.way(lock.strings); context.assign(ref, way.kind === 'none' || signed.has(ref) ? o : await unlockMaybe(way, ref, o)); continue; }
    await unlockObject(lock, ref, o, wrong);
    if (o instanceof PDFRawStream && o.dict.lookup(N('Type')) === N('ObjStm')) {
      packed = true;
      context.delete(ref);
      try { await PDFObjectStreamParser.forStream(o).parseIntoContext(); } catch { throw damaged(); }
    } else context.assign(ref, o);
  }
  if (lockAt) context.delete(lockAt);
  context.trailerInfo.Encrypt = undefined;
  context.delete(PDFRef.of(0));
  reader.recover();
  const root = context.lookup(context.trailerInfo.Root);
  if (!(root instanceof PDFDict) || !(root.lookup(N('Pages')) instanceof PDFDict)) throw damaged();
  const writer = packed ? PDFStreamWriter.forContext(context, Infinity) : PDFWriter.forContext(context, Infinity);
  return { bytes: await writer.serializeToBuffer(), permissions: lock.permissions, lock: lock.kept, cut };
}
