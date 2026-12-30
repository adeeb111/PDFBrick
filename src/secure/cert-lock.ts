// Locks a PDF for certain people's certificates: the standard "Adobe.PubSec" lock (adbe.pkcs7.s5) with AES-256. Only the
// people's certificates are needed, which are public; each opens the file with the private key that belongs to theirs, in
// any reader that knows this lock (PDFBrick: cert-unlock.ts). There is no password. Everything runs offline.
import forge from 'node-forge';
import { PDFDict, PDFDocument, PDFHexString, PDFInvalidObject, PDFName, PDFObject, PDFRawStream, PDFWriter } from 'pdf-lib';
import { t } from '../i18n/i18n';
import { bin, bytes as fromBin, digest, mayUse, OID, readCert, type Cert } from './certs';
import { changeStrings, isText, ownFilter, signatureBytes } from './cert-unlock';

const { asn1 } = forge;
type Asn1 = forge.asn1.Asn1;
const N = (s: string) => PDFName.of(s);
const hexOf = (u: Uint8Array) => PDFHexString.of(forge.util.bytesToHex(bin(u)));
const own = (u: Uint8Array) => u as Uint8Array<ArrayBuffer>;
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** Every certificate in a file: one alone, several one after another (.pem), or a bundle (.p7b). */
function certsIn(file: Uint8Array): Cert[] {
  const pem = [...bin(file).matchAll(/-----BEGIN ((?:X509 |TRUSTED )?CERTIFICATE|PKCS7)-----([A-Za-z0-9+/=\s]+)-----END/g)];
  const parts = pem.length ? pem.map(m => fromBin(forge.util.decode64(m[2].replace(/\s/g, '')))) : [file];
  return parts.flatMap(der => {
    const kids = (a: Asn1 | undefined) => (Array.isArray(a?.value) ? a.value as Asn1[] : []);
    const top = kids(asn1.fromDer(bin(der), { strict: false, parseAllBytes: false } as never));
    if (top[0]?.type !== asn1.Type.OID || asn1.derToOid(top[0].value as string) !== '1.2.840.113549.1.7.2') return [readCert(der)];
    return kids(kids(kids(top[1])[0]).find(x => x.tagClass === asn1.Class.CONTEXT_SPECIFIC && (x.type as number) === 0)).map(c => readCert(fromBin(asn1.toDer(c).getBytes())));
  });
}
/** The person's own among them: the one that issued none of the others, whatever their order. When the person has one for
 *  signing and one for locking, the one for locking. */
const personIn = (all: Cert[]): Cert => {
  const ends = all.filter(c => !all.some(o => o !== c && o.issuerDer === c.subjectDer)), own = ends[0] ?? all[0]; if (!own) throw new Error('none');
  return signsOnly(own) ? ends.find(c => c.subjectDer === own.subjectDer && c.keyAlg === OID.rsa && !signsOnly(c)) ?? own : own;
};
/** RSA keys shorter than this have been broken with ordinary computers: a lock for one keeps nobody out. */
const LEAST_BITS = 1024;
const bitsOf = (c: Cert) => (forge.pki.publicKeyFromAsn1(asn1.fromDer(bin(c.spki))) as forge.pki.rsa.PublicKey).n.bitLength();

/** A person's certificate, from a .cer, .crt, .pem or .p7b file, when a document can
 *  be locked for it today. Throws, in plain words, when not. */
export function recipientOf(file: Uint8Array, today = new Date()): Cert {
  let cert: Cert;
  try { cert = personIn(certsIn(file)); } catch { throw new Error(t('This is not a certificate file PDFBrick can read. Choose the person’s certificate (.cer, .crt, .pem or .p7b)')); }
  const who = cert.subject, day = (d: Date) => d.toISOString().slice(0, 10);
  if (cert.keyAlg !== OID.rsa) throw new Error(t('The certificate of {who} does not have an RSA key. PDFBrick can lock documents for RSA certificates only, for now', { who }));
  if (bitsOf(cert) < LEAST_BITS) throw new Error(t('The key of {who} is too short to be safe: anyone could work it out and open the document. Ask them for a new certificate', { who }));
  if (cert.notAfter < today) throw new Error(t('The certificate of {who} expired on {date}. Ask them for their new one', { who, date: day(cert.notAfter) }));
  if (cert.notBefore > today) throw new Error(t('The certificate of {who} is not valid until {date}', { who, date: day(cert.notBefore) }));
  return cert;
}

/** Whether the certificate says its key is only for signing: some readers then do not open a document locked for it. */
export function signsOnly(cert: Cert): boolean {
  return !mayUse(cert, 0x30);
}

/** forge's AES by the block, for the many short pieces: handing each to the browser takes longer than the work. */
const { aes: blocks } = forge as unknown as { aes: { _expandKey(key: number[], decrypt: boolean): number[]; _updateBlock(w: number[], input: number[], output: number[], decrypt: boolean): void } };
const SMALL = 2048;
function sealSmall(w: number[], data: Uint8Array): Uint8Array {
  const pad = 16 - data.length % 16, out = new Uint8Array(16 + data.length + pad), to = new DataView(out.buffer);
  out.set(random(16)); out.set(data, 16); out.fill(pad, 16 + data.length);
  const input = [0, 0, 0, 0], output = [0, 0, 0, 0];
  for (let at = 16; at < out.length; at += 16) {
    for (let i = 0; i < 4; i++) input[i] = to.getInt32(at + i * 4) ^ to.getInt32(at - 16 + i * 4);
    blocks._updateBlock(w, input, output, false);
    for (let i = 0; i < 4; i++) to.setInt32(at + i * 4, output[i]);
  }
  return out;
}
async function sealed(key: Uint8Array): Promise<(data: Uint8Array) => Promise<Uint8Array>> {
  const v = new DataView(key.buffer, key.byteOffset, key.length), words = blocks._expandKey(Array.from({ length: key.length / 4 }, (_, i) => v.getInt32(i * 4)), false);
  const k = await crypto.subtle.importKey('raw', own(key), 'AES-CBC', false, ['encrypt']);
  return async data => {
    if (data.length <= SMALL) return sealSmall(words, data);
    const iv = random(16), body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-CBC', iv }, k, own(data)));
    const out = new Uint8Array(16 + body.length); out.set(iv); out.set(body, 16);
    return out;
  };
}

/** The envelope (CMS EnvelopedData): what is inside, and the key to it once for each person. */
async function envelope(inside: Uint8Array, people: Cert[]): Promise<Uint8Array> {
  const U = asn1.Class.UNIVERSAL, T = asn1.Type;
  const seq = (...v: Asn1[]) => asn1.create(U, T.SEQUENCE, true, v), oid = (s: string) => asn1.create(U, T.OID, false, asn1.oidToDer(s).getBytes());
  const int = (s: string) => asn1.create(U, T.INTEGER, false, s), octets = (u: Uint8Array | string) => asn1.create(U, T.OCTETSTRING, false, typeof u === 'string' ? u : bin(u));
  const key = random(32), body = await (await sealed(key))(inside);
  const each = people.map(p => {
    const rsa = forge.pki.publicKeyFromAsn1(asn1.fromDer(bin(p.spki))) as forge.pki.rsa.PublicKey;
    /* (issuer and number are copied as the certificate has them, so that every reader finds its owner) */
    return seq(int('\0'), seq(asn1.fromDer(p.issuerDer), int(forge.util.hexToBytes(p.serial))), seq(oid(OID.rsa), asn1.create(U, T.NULL, false, '')), octets(rsa.encrypt(bin(key), 'RSAES-PKCS1-V1_5')));
  });
  const C = asn1.Class.CONTEXT_SPECIFIC;
  const content = seq(oid('1.2.840.113549.1.7.1'), seq(oid('2.16.840.1.101.3.4.1.42'), octets(body.subarray(0, 16))), asn1.create(C, 0 as forge.asn1.Type, false, bin(body.subarray(16))));
  const all = seq(oid('1.2.840.113549.1.7.3'), asn1.create(C, 0 as forge.asn1.Type, true, [seq(int('\0'), asn1.create(U, T.SET, true, each), content)]));
  return fromBin(asn1.toDer(all).getBytes());
}

/** The bits a reader looks at (table 24 of the PDF standard); every other one is 1, as the standard has it. */
const USED = 0x0f3e;

/** A copy of a PDF that only the holders of these certificates can open. `permissions`: what they may do with it, in the
 *  bits of /P, the same for all of them; -1 allows everything, taking the lock off included (bit 2, which a password's /P
 *  does not have). Throws, in plain words, when a certificate cannot be used or the document is locked already. */
export async function lockForCertificates(pdf: Uint8Array, recipients: Uint8Array[], permissions: number): Promise<Uint8Array> {
  const people = recipients.map(r => recipientOf(r)).filter((c, i, all) => all.findIndex(o => bin(o.der) === bin(c.der)) === i);
  if (!people.length) throw new Error(t('Choose at least one certificate to lock the document for'));
  const p = (permissions & USED) | ~USED, seed = random(20), inside = new Uint8Array(24);
  inside.set(seed); new DataView(inside.buffer).setInt32(20, p);
  return lockAgain(pdf, { seed, envelopes: [await envelope(inside, people)] });
}

/** The document locked with envelopes made before: for the same people, each with the same permissions as they had. */
export async function lockAgain(pdf: Uint8Array, { seed, envelopes }: { seed: Uint8Array; envelopes: Uint8Array[] }): Promise<Uint8Array> {
  let doc: PDFDocument;
  try { doc = await PDFDocument.load(pdf, { ignoreEncryption: true, updateMetadata: false, parseSpeed: Infinity }); if (!doc.isEncrypted) doc.getPageCount(); } catch { throw new Error(t('The file is damaged')); }
  if (doc.isEncrypted) throw new Error(t('This document is locked already. Use Remove password on it first'));
  /* (a part the reader cannot make sense of would be copied out as it is, readable by anyone) */
  if (doc.context.enumerateIndirectObjects().some(([, o]) => o instanceof PDFInvalidObject)) throw new Error(t('Part of this file is damaged, so not all of it could be locked. Repair it first with Repair PDF, then lock the repaired copy'));
  const { context } = doc, trailer = context.trailerInfo;
  const seal = await sealed(await digest('SHA-256', [seed, ...envelopes]));

  /* What stands in the trailer itself is never locked: the title and author are moved out of it. */
  if (trailer.Info instanceof PDFDict) trailer.Info = context.register(trailer.Info);
  const id = context.lookup(trailer.ID);
  trailer.ID = id ? id.clone(context) : context.obj([hexOf(random(16)), hexOf(random(16))]);
  if (!doc.catalog.has(N('Extensions'))) doc.catalog.set(N('Extensions'), context.obj({ ADBE: { BaseVersion: N('1.7'), ExtensionLevel: 3 } }));

  const text = async (s: { asBytes(): Uint8Array }): Promise<PDFObject> => hexOf(await seal(s.asBytes()));
  const objects = context.enumerateIndirectObjects(), signed = signatureBytes(objects.map(([, o]) => o));
  for (const [ref, o] of objects) {
    /* (a text that is an object of its own: a title or a note can be kept so) */
    if (isText(o)) { if (!signed.has(ref)) context.assign(ref, await text(o)); continue; }
    if (!(o instanceof PDFRawStream)) { await changeStrings(o, text); continue; }
    ownFilter(o.dict);
    await changeStrings(o.dict, text);
    (o as { contents: Uint8Array }).contents = await seal(o.contents);
  }
  trailer.Encrypt = context.register(context.obj({
    Filter: N('Adobe.PubSec'), SubFilter: N('adbe.pkcs7.s5'), V: 5, Length: 256,
    CF: { DefaultCryptFilter: { Type: 'CryptFilter', CFM: 'AESV3', AuthEvent: 'DocOpen', Length: 256, EncryptMetadata: true, Recipients: envelopes.map(hexOf) } },
    StmF: 'DefaultCryptFilter', StrF: 'DefaultCryptFilter',
  }));
  /* (written without object streams, which would have to be locked as a whole) */
  return PDFWriter.forContext(context, Infinity).serializeToBuffer();
}
