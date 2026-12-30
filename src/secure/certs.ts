// Certificates and CMS for PDF signatures, read with node-forge's ASN.1 parser and checked with the browser's own
// cryptography (WebCrypto), so RSA and elliptic-curve signatures can both be checked. Everything runs offline.
import forge from 'node-forge';
import { t } from '../i18n/i18n';

const { asn1 } = forge;
type Asn1 = forge.asn1.Asn1;

export const OID = {
  sha1: '1.3.14.3.2.26', sha256: '2.16.840.1.101.3.4.2.1', sha384: '2.16.840.1.101.3.4.2.2', sha512: '2.16.840.1.101.3.4.2.3',
  rsa: '1.2.840.113549.1.1.1', rsaPss: '1.2.840.113549.1.1.10', ec: '1.2.840.10045.2.1',
  sha256Rsa: '1.2.840.113549.1.1.11', sha384Rsa: '1.2.840.113549.1.1.12', sha512Rsa: '1.2.840.113549.1.1.13', sha1Rsa: '1.2.840.113549.1.1.5',
  ecdsaSha256: '1.2.840.10045.4.3.2', ecdsaSha384: '1.2.840.10045.4.3.3', ecdsaSha512: '1.2.840.10045.4.3.4',
  p256: '1.2.840.10045.3.1.7', p384: '1.3.132.0.34', p521: '1.3.132.0.35',
  signedData: '1.2.840.113549.1.7.2', contentType: '1.2.840.113549.1.9.3', messageDigest: '1.2.840.113549.1.9.4', signingTime: '1.2.840.113549.1.9.5',
  cn: '2.5.4.3', o: '2.5.4.10', email: '1.2.840.113549.1.9.1',
};
const HASH: Record<string, string> = { [OID.sha1]: 'SHA-1', [OID.sha256]: 'SHA-256', [OID.sha384]: 'SHA-384', [OID.sha512]: 'SHA-512' };
const SIG_HASH: Record<string, string> = { [OID.sha256Rsa]: 'SHA-256', [OID.sha384Rsa]: 'SHA-384', [OID.sha512Rsa]: 'SHA-512', [OID.sha1Rsa]: 'SHA-1', [OID.ecdsaSha256]: 'SHA-256', [OID.ecdsaSha384]: 'SHA-384', [OID.ecdsaSha512]: 'SHA-512', '1.2.840.10045.4.1': 'SHA-1', '1.2.840.10040.4.3': 'SHA-1' };
/** Signature methods with a hash broken long ago (MD2, MD5): a certificate made with one can be forged. */
const BROKEN_SIG: Record<string, string> = { '1.2.840.113549.1.1.2': 'MD2', '1.2.840.113549.1.1.4': 'MD5' };

export const bin = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return s; };
export const bytes = (s: string) => Uint8Array.from(s, c => c.charCodeAt(0));
const oidOf = (a: Asn1) => asn1.derToOid(a.value as string);
/** DER to ASN.1, keeping BIT STRINGs as raw bytes (signatures and keys must not be guessed into structures) and
 *  allowing the zero padding that follows a signature in a PDF. */
const parse = (u: Uint8Array) => (asn1.fromDer as unknown as (b: string, o: object) => Asn1)(bin(u), { strict: false, parseAllBytes: false, decodeBitStrings: false });
const kids = (a: Asn1) => a.value as Asn1[];
/** A part that is only extra: one that cannot be read does not make the rest unreadable. */
const quiet = <T>(f: () => T, other: T): T => { try { return f(); } catch { return other; } };

/** A certificate's parts that matter here, for any key type. */
export interface Cert {
  der: Uint8Array; subject: string; issuer: string; org: string; email: string;
  notBefore: Date; notAfter: Date; serial: string;
  spki: Uint8Array; keyAlg: string; curve: string;
  tbs: Uint8Array; sigAlg: string; sig: Uint8Array;
  subjectDer: string; issuerDer: string;
  /** its key's identifier (hex), when the certificate gives one: some signatures name their signer by it */ keyId: string;
  /** how it was signed, when by RSA-PSS */ pss: Pss | null;
}
/** RSA-PSS settings: the hash, and how long its salt is. Hash '' : settings that cannot be checked here. */
export interface Pss { hash: string; salt: number }

function nameOf(n: Asn1) {
  const out: Record<string, string> = {};
  for (const rdn of kids(n)) for (const atv of kids(rdn)) { const [t, v] = kids(atv); out[oidOf(t)] = said(v); }
  return out;
}
/** A name's letters by the kind of string it is kept in: UTF-8 (12) and four bytes a letter (28) are read here, two bytes
 *  a letter (30) forge has read, and the older kinds (Printable, T61, IA5) are a byte a letter. */
function said(v: Asn1): string {
  const s = String(v.value), type = v.type as number;
  if (type === 12) { try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes(s)); } catch { return s; } }
  if (type === 28) return (s.match(/[\s\S]{4}/g) ?? []).map(q => { const c = [...q].reduce((n, x) => n * 256 + x.charCodeAt(0), 0); return c <= 0x10ffff ? String.fromCodePoint(c) : '\ufffd'; }).join('');
  return s;
}
/** All of a name, for comparing: its parts in order, whatever kind of string each is kept in. */
const lettersOf = (n: Asn1) => JSON.stringify(kids(n).flatMap(r => kids(r).map(a => { const [k, v] = kids(a), s = said(v); let x = s; try { x = new TextDecoder('utf-8', { fatal: true }).decode(bytes(s)); } catch { /* not kept as bytes */ } return [oidOf(k), [...s].some(c => c > '\xff') ? s : x]; })));
const time = (t: Asn1) => (t.type === asn1.Type.UTCTIME ? asn1.utcTimeToDate(t.value as string) : asn1.generalizedTimeToDate(t.value as string));

/** The settings beside an RSA-PSS signature (SHA-1 and 20 where they are left out), or null for another kind. */
function pssOf(alg: Asn1): Pss | null {
  if (oidOf(kids(alg)[0]) !== OID.rsaPss) return null;
  const p = kids(alg)[1], part = (n: number) => (p && Array.isArray(p.value) ? kids(p).find(x => x.tagClass === asn1.Class.CONTEXT_SPECIFIC && x.type === n) : undefined);
  const h = part(0), g = part(1), s = part(2), hash = h ? HASH[oidOf(kids(kids(h)[0])[0])] ?? '' : 'SHA-1';
  /* (the mask made with another hash than the text is not something the browser can check) */
  const mask = g ? HASH[oidOf(kids(kids(kids(g)[0])[1])[0])] ?? '' : 'SHA-1';
  return { hash: hash === mask ? hash : '', salt: s ? parseInt(forge.util.bytesToHex(kids(s)[0].value as string), 16) : 20 };
}
/** The certificate's own key identifier (its extension 2.5.29.14), in hex. */
function keyIdOf(tbs: Asn1[]): string {
  const ext = tbs.find(x => x.tagClass === asn1.Class.CONTEXT_SPECIFIC && x.type === 3);
  if (!ext) return '';
  for (const e of kids(kids(ext)[0])) {
    const p = kids(e); if (oidOf(p[0]) !== '2.5.29.14') continue;
    const v = p[p.length - 1].value, inner = typeof v === 'string' ? parse(bytes(v)) : v[0];
    return typeof inner?.value === 'string' ? forge.util.bytesToHex(inner.value) : '';
  }
  return '';
}
/** A certificate's size in a signature. */
export const certSize = (c: forge.pki.Certificate) => asn1.toDer(forge.pki.certificateToAsn1(c)).length();

export function readCert(der: Uint8Array): Cert {
  const c = parse(der), [tbs, alg, sig] = kids(c);
  let i = 0;
  const t = kids(tbs);
  if (t[0].tagClass === asn1.Class.CONTEXT_SPECIFIC) i++; /* version */
  const serial = forge.util.bytesToHex(t[i].value as string), issuer = t[i + 2], validity = t[i + 3], subject = t[i + 4], spki = t[i + 5];
  const sn = nameOf(subject), isn = nameOf(issuer);
  const [kalg] = kids(spki), kparts = kids(kalg);
  return {
    der, serial,
    subject: sn[OID.cn] ?? sn[OID.o] ?? '(no name)', issuer: isn[OID.cn] ?? isn[OID.o] ?? '(no name)', org: sn[OID.o] ?? '', email: sn[OID.email] ?? '',
    notBefore: time(kids(validity)[0]), notAfter: time(kids(validity)[1]),
    spki: bytes(asn1.toDer(spki).getBytes()), keyAlg: oidOf(kparts[0]), curve: kparts[1]?.type === asn1.Type.OID ? oidOf(kparts[1]) : '',
    tbs: bytes(asn1.toDer(tbs).getBytes()), sigAlg: oidOf(kids(alg)[0]), sig: bytes((sig.value as string).slice(1)),
    subjectDer: asn1.toDer(subject).getBytes(), issuerDer: asn1.toDer(issuer).getBytes(),
    keyId: quiet(() => keyIdOf(t), ''), pss: quiet(() => pssOf(alg), { hash: '', salt: 0 }),
  };
}

/** Checks a signature with WebCrypto. Returns null when the kind of key or signature is not one it can check. */
export async function verifyWith(cert: Cert, hash: string, sig: Uint8Array, data: Uint8Array, sigAlg = '', pss: Pss | null = null): Promise<boolean | null> {
  const b = (u: Uint8Array) => u.slice().buffer as ArrayBuffer;
  try {
    if ((cert.keyAlg === OID.rsa || cert.keyAlg === OID.rsaPss) && sigAlg === OID.rsaPss) {
      if (!pss?.hash) return null;
      /* (a key marked as for PSS only is the same RSA key: browsers read it under RSA's own name) */
      let spki = cert.spki;
      if (cert.keyAlg === OID.rsaPss) { const k = parse(spki), U = asn1.Class.UNIVERSAL; spki = bytes(asn1.toDer(asn1.create(U, asn1.Type.SEQUENCE, true, [asn1.create(U, asn1.Type.SEQUENCE, true, [asn1.create(U, asn1.Type.OID, false, asn1.oidToDer(OID.rsa).getBytes()), asn1.create(U, asn1.Type.NULL, false, '')]), kids(k)[1]])).getBytes()); }
      const k = await crypto.subtle.importKey('spki', b(spki), { name: 'RSA-PSS', hash: pss.hash }, false, ['verify']);
      return crypto.subtle.verify({ name: 'RSA-PSS', saltLength: pss.salt }, k, b(sig), b(data));
    }
    if (cert.keyAlg === OID.rsa && sigAlg !== OID.rsaPss) {
      const k = await crypto.subtle.importKey('spki', b(cert.spki), { name: 'RSASSA-PKCS1-v1_5', hash }, false, ['verify']);
      return crypto.subtle.verify('RSASSA-PKCS1-v1_5', k, b(sig), b(data));
    }
    if (cert.keyAlg === OID.ec) {
      const named = { [OID.p256]: ['P-256', 32], [OID.p384]: ['P-384', 48], [OID.p521]: ['P-521', 66] }[cert.curve] as [string, number] | undefined;
      if (!named) return null;
      const k = await crypto.subtle.importKey('spki', b(cert.spki), { name: 'ECDSA', namedCurve: named[0] }, false, ['verify']);
      return crypto.subtle.verify({ name: 'ECDSA', hash }, k, b(ecdsaRaw(sig, named[1])), b(data));
    }
  } catch { return false; }
  return null;
}

/** ECDSA signatures in CMS are DER (r, s); WebCrypto wants r and s side by side, each padded to the curve size. */
function ecdsaRaw(der: Uint8Array, n: number) {
  const [r, s] = kids(parse(der)).map(x => bytes(x.value as string));
  const fit = (v: Uint8Array) => { const t = v.subarray(Math.max(0, v.length - n)); const o = new Uint8Array(n); o.set(t, n - t.length); return o; };
  const out = new Uint8Array(2 * n); out.set(fit(r)); out.set(fit(s), n);
  return out;
}

export const digest = async (hash: string, parts: Uint8Array[]) => {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  return new Uint8Array(await crypto.subtle.digest(hash, all));
};

/** What one CMS signature says, checked against the signed bytes. */
export interface CmsCheck {
  hash: string; signer: Cert | null; chain: Cert[];
  digestOk: boolean; signatureOk: boolean | null; signingTime: Date | null;
  issuedByIncluded: boolean | null; selfSigned: boolean; problem?: string;
  /** a broken hash (SHA-1) somewhere in the signature or the signer's certificate: the signature is not trusted */
  weak?: string;
  /** the certificate itself says it is for something else */
  notForSigning?: boolean;
}

export async function checkCms(cms: Uint8Array, signed: Uint8Array[]): Promise<CmsCheck> {
  const ci = parse(cms);
  const [type, wrapped] = kids(ci);
  if (oidOf(type) !== OID.signedData) throw new Error(t('This is not a CMS signature'));
  const sd = kids(kids(wrapped)[0]);
  const certsTagged = sd.find(x => x.tagClass === asn1.Class.CONTEXT_SPECIFIC && x.type === 0);
  const chain = certsTagged ? kids(certsTagged).filter(x => x.type === asn1.Type.SEQUENCE).map(x => readCert(bytes(asn1.toDer(x).getBytes()))) : [];
  const si = kids(sd[sd.length - 1])[0], f = kids(si);
  // SignerInfo: version, sid, digestAlgorithm, [0] signedAttrs?, signatureAlgorithm, signature, [1]?
  let i = 2;
  const hashOid = oidOf(kids(f[i++])[0]), hash = HASH[hashOid] ?? '';
  const attrs = f[i].tagClass === asn1.Class.CONTEXT_SPECIFIC && f[i].type === 0 ? f[i++] : null;
  const algOf = f[i++], sigAlg = oidOf(kids(algOf)[0]), pss = quiet(() => pssOf(algOf), { hash: '', salt: 0 }), sig = bytes(f[i].value as string);
  const sid = f[1];
  // the signer's certificate: the one the signature names, by issuer and serial number
  let signer: Cert | null = null;
  if (sid.type === asn1.Type.SEQUENCE) {
    const [iss, ser] = kids(sid), want = forge.util.bytesToHex(ser.value as string), issDer = asn1.toDer(iss).getBytes();
    signer = chain.find(c => c.serial === want && c.issuerDer === issDer)
      /* (some programs write the same name with another kind of letters than the certificate has) */
      ?? chain.find(c => c.serial === want && lettersOf(iss) === lettersOf(asn1.fromDer(c.issuerDer))) ?? null;
  }
  /* (the other way to name the signer: the key identifier in the certificate; the only one there may not give its own) */
  else if (sid.tagClass === asn1.Class.CONTEXT_SPECIFIC && sid.type === 0 && typeof sid.value === 'string') { const want = forge.util.bytesToHex(sid.value); signer = chain.find(c => c.keyId && c.keyId === want) ?? (chain.length === 1 && !chain[0].keyId ? chain[0] : null); }
  const out: CmsCheck = { hash, signer, chain, digestOk: false, signatureOk: null, signingTime: null, issuedByIncluded: null, selfSigned: false };
  if (hashOid === '1.2.840.113549.2.5') { out.problem = t('It uses MD5, a broken hash anyone can forge, so it cannot be trusted'); out.weak = 'MD5'; return out; }
  if (!hash) { out.problem = t('It uses a digest PDFBrick does not know'); return out; }
  const md = await digest(hash, signed);
  let toVerify: Uint8Array;
  if (attrs) {
    const list = kids(attrs).map(a => ({ oid: oidOf(kids(a)[0]), v: kids(kids(a)[1])[0] }));
    const m = list.find(a => a.oid === OID.messageDigest);
    out.digestOk = !!m && bin(md) === m.v.value;
    const st = list.find(a => a.oid === OID.signingTime);
    /* (a date that cannot be read is no date; the rest is still checked) */
    const at = st ? quiet(() => time(st.v), null) : null;
    if (at && Number.isFinite(at.getTime())) out.signingTime = at;
    // the signature covers the attributes as a SET (the [0] tag swapped for SET OF)
    const set = asn1.create(asn1.Class.UNIVERSAL, asn1.Type.SET, true, kids(attrs));
    toVerify = bytes(asn1.toDer(set).getBytes());
  } else {
    out.digestOk = true; /* checked by the signature itself */
    toVerify = new Uint8Array(signed.reduce((n, p) => n + p.length, 0));
    let o = 0; for (const p of signed) { toVerify.set(p, o); o += p.length; }
  }
  if (!signer) { out.problem = t('The signer’s certificate is not in the file'); return out; }
  out.signatureOk = await verifyWith(signer, SIG_HASH[sigAlg] ?? hash, sig, toVerify, sigAlg, pss);
  if (!attrs && out.signatureOk === false) out.digestOk = false;
  out.selfSigned = signer.subjectDer === signer.issuerDer;
  if (!mayUse(signer, 0xc0)) out.notForSigning = true;
  // SHA-1 can be forged: a signature (or signer certificate) made with it is checked, but never shown as trusted
  const weak = [hash === 'SHA-1' && t('the document hash'), (SIG_HASH[sigAlg] === 'SHA-1' || pss?.hash === 'SHA-1') && t('the signature'), (SIG_HASH[signer.sigAlg] === 'SHA-1' || signer.pss?.hash === 'SHA-1') && t('the signer\u2019s certificate')].filter(Boolean);
  if (weak.length) out.weak = t('SHA-1 in {parts}', { parts: weak.join(', ') });
  if (BROKEN_SIG[signer.sigAlg] || BROKEN_SIG[sigAlg]) out.weak = BROKEN_SIG[signer.sigAlg] ?? BROKEN_SIG[sigAlg];
  const parent = chain.find(c => c !== signer && c.subjectDer === signer!.issuerDer);
  if (parent) out.issuedByIncluded = await verifyWith(parent, SIG_HASH[signer.sigAlg] ?? 'SHA-256', signer.sig, signer.tbs, signer.sigAlg, signer.pss);
  return out;
}

/** A signing identity from a .p12 or .pfx file. */
export interface Identity { key: forge.pki.rsa.PrivateKey; cert: forge.pki.Certificate; chain: forge.pki.Certificate[]; info: Cert }

/** Whether a certificate's own words let its key do this (0x80: sign, 0x20: open documents); one that says nothing may do both. */
export function mayUse(cert: Cert, bits: number): boolean {
  const use = /\x06\x03\x55\x1d\x0f(?:\x01\x01\xff)?\x04[\x04\x05]\x03[\x02\x03][\0-\x07]([\0-\xff])/.exec(bin(cert.tbs));
  return !use || !!(use[1].charCodeAt(0) & bits);
}

/** The one to sign with. */
export function readIdentity(p12: Uint8Array, password: string): Identity { const all = readIdentities(p12, password); const one = all.find(i => mayUse(i.info, 0xc0)); if (!one) throw new Error(t('The certificate in this file is not made for signing, so it cannot sign')); return one; }
/** Every key in the file with its certificate: some hold one for signing and another for opening documents. */
export function readIdentities(p12: Uint8Array, password: string): Identity[] {
  let parsed: forge.pkcs12.Pkcs12Pfx;
  try { parsed = forge.pkcs12.pkcs12FromAsn1(asn1.fromDer(bin(p12)), false, password); }
  catch (e) {
    const m = String((e as Error).message);
    if (/mac|password|decrypt|Invalid/i.test(m)) throw new Error(t('The password is wrong, or this is not a certificate file'));
    throw new Error(t('The certificate file could not be read ({why})', { why: m }));
  }
  const keyBags = [...(parsed.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? []), ...(parsed.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? [])];
  const certBags = parsed.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [];
  const keys = keyBags.map(b => b.key).filter(Boolean) as forge.pki.rsa.PrivateKey[];
  if (!keys.length) {
    // forge reads RSA keys only: an elliptic-curve key comes back without one
    if (keyBags.length || certBags.some(b => !b.cert)) throw new Error(t('This certificate uses an elliptic-curve key. PDFBrick can sign with RSA certificates for now (it can check both kinds)'));
    throw new Error(t('There is no private key in this file, so it cannot sign'));
  }
  const certs = certBags.map(b => b.cert).filter((c): c is forge.pki.Certificate => !!c);
  if (!certs.length) throw new Error(t('There is no certificate in this file'));
  /* (signed with another key's certificate, every signature would be found false) */
  const ids = keys.flatMap(key => {
    const cert = certs.find(c => (c.publicKey as forge.pki.rsa.PublicKey).n?.equals(key.n)); if (!cert) return [];
    /* (another key's own certificate is no part of this one's chain) */
    const others = certs.filter(c => c !== cert && !keys.some(k => k !== key && (c.publicKey as forge.pki.rsa.PublicKey).n?.equals(k.n)));
    return [{ key, cert, chain: others, info: readCert(bytes(asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes())) }];
  });
  if (!ids.length) throw new Error(t('The certificate in this file does not belong to its private key, so it cannot sign'));
  return ids;
}

/** A detached CMS signature (adbe.pkcs7.detached) over the given bytes, with the signer's chain included. */
export function signCms(id: Identity, data: Uint8Array, when: Date): Uint8Array {
  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(bin(data));
  p7.addCertificate(id.cert);
  for (const c of id.chain) p7.addCertificate(c);
  p7.addSigner({
    key: id.key, certificate: id.cert, digestAlgorithm: forge.pki.oids.sha256,
    authenticatedAttributes: [
      { type: forge.pki.oids.contentType, value: forge.pki.oids.data },
      { type: forge.pki.oids.messageDigest },
      { type: forge.pki.oids.signingTime, value: when as unknown as string },
    ],
  });
  p7.sign({ detached: true });
  return bytes(asn1.toDer(p7.toAsn1()).getBytes());
}
