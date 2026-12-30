// @vitest-environment happy-dom
// The smaller findings of the 1.4 hunt about locks, rights files, clean copies and what the checks say.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import forge from 'node-forge';
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNull, PDFRawStream, PDFRef, PDFString, type PDFContext } from 'pdf-lib';

const io = vi.hoisted(() => {
  (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; };
  return { up: true, kept: new Map<string, string>(), answer: null as null | ((path: string, body: Record<string, unknown>) => Promise<Record<string, unknown>>), files: [] as Uint8Array[], done: null as null | { code: number; out: string; err: string } };
});
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => true, invoke: async (c: string, a: Record<string, never>) => {
  if (c === 'cli_input') return io.files[a.index as number].slice().buffer;
  if (c === 'cli_done') { io.done = a as never; return null; }
  if (c === 'rights_device') return 'Desk';
  if (c === 'rights_kept') return io.kept.get(a.name) ?? null;
  if (c === 'rights_keep') { if (a.value === null) io.kept.delete(a.name); else io.kept.set(a.name, a.value); return true; }
  if (c !== 'rights_call') return null;
  return io.up ? { status: 200, body: await io.answer!(a.path, a.body) } : { status: 0, body: { code: 'unreachable' } };
} }));
vi.mock('../src/app/state', async orig => { const m = await orig<typeof import('../src/app/state')>(), { nodeRenderer } = await import('./helpers/node-pdfium'); return { ...m, renderer: Object.assign(Object.create(m.renderer), nodeRenderer(), { close: async () => {} }) }; });

import { accessibility } from '../src/inspect/a11y';
import { investigate } from '../src/inspect/detective';
import { preflight } from '../src/inspect/preflight';
import { compareText } from '../src/inspect/receipt';
import { checkPdf, readConditions } from '../src/terminal/check';
import { secureClean, CLEAN_DEFAULTS } from '../src/secure/clean';
import { lockForCertificates, recipientOf, signsOnly } from '../src/secure/cert-lock';
import { openWithCertificate } from '../src/secure/cert-unlock';
import * as C from '../src/rights/client';
import { b64, seal, sealedIn } from '../src/rights/format';
import { verified } from '../src/rights/licence';
import { run as unlockTool } from '../src/tools/protect/unlock';
import { PdfPermissionFlag as P } from '@embedpdf/models';
import { lockWithPassword } from '../src/secure/lock';
import { nodeRenderer } from './helpers/node-pdfium';

const N = PDFName.of, latin = (b: Uint8Array) => Buffer.from(b).toString('latin1'), raw = (s: string) => new Uint8Array(Buffer.from(s, 'latin1')), SLOW = 60_000;
const doc = async (f: (d: PDFDocument, ctx: PDFContext, page: PDFDict) => void) => { const d = await PDFDocument.create({ updateMetadata: false }); d.addPage([300, 300]); f(d, d.context, d.getPage(0).node); return d.save({ useObjectStreams: false }); };
const R = nodeRenderer() as never;
const noReader = { withDoc: async () => { throw new Error('locked'); } } as never, opens = { withDoc: async () => ({ scripts: [], attachments: [], opened: true }) } as never;

describe('the accessibility check', () => {
  const tagged = (d: PDFDocument, ctx: PDFContext, K: unknown) => { d.catalog.set(N('MarkInfo'), ctx.obj({ Marked: true })); d.catalog.set(N('StructTreeRoot'), ctx.obj({ Type: 'StructTreeRoot', K } as never)); };
  const look = async (b: Uint8Array) => Object.fromEntries((await accessibility(b, [50])).map(x => [x.check, x]));
  it('does not take blanks for a language, a title or alternate text, nor any word for a language', async () => {
    const at = (lang: string) => doc((d, ctx) => { d.catalog.set(N('Lang'), PDFString.of(lang)); d.setTitle(' '); tagged(d, ctx, [{ S: 'Figure', Alt: PDFString.of(' ') }]); });
    const r = await look(await at(' ')); expect([r.Language.level, r.Title.level, r.Pictures.level]).toEqual(['fail', 'fail', 'fail']);
    for (const [l, want] of [['en', 'ok'], ['fr-CA', 'ok'], ['zh-Hant-TW', 'ok'], ['en_US', 'ok'], ['English', 'warn'], ['?', 'warn']]) expect((await look(await at(l))).Language.level, l).toBe(want);
  });
  it('says pictures that no tag names, and finds a figure however deep it is', async () => {
    const pic = (ctx: PDFContext) => ctx.register(ctx.stream(new Uint8Array([0]), { Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1 }));
    expect((await look(await doc((d, ctx, p) => { tagged(d, ctx, []); p.set(N('Resources'), ctx.obj({ XObject: { I: pic(ctx) } })); }))).Pictures).toMatchObject({ level: 'manual', found: expect.stringMatching(/none is tagged/) });
    expect((await look(await doc((d, ctx) => tagged(d, ctx, [])))).Pictures.level).toBe('ok');
    expect((await look(await doc((d, ctx) => { let e: Record<string, unknown> = { S: 'Figure' }; for (let i = 0; i < 90; i++) e = { S: 'Div', K: e }; tagged(d, ctx, e); }))).Pictures.level).toBe('fail');
  });
  it('finds a font that is not in the file in a deep reused part, in a field\'s look, and behind an empty entry', async () => {
    const F = { Type: 'Font', Subtype: 'TrueType', BaseFont: 'Odd' };
    const deep = await doc((_d, ctx, p) => { let res = ctx.obj({ Font: { F } }); for (let i = 0; i < 12; i++) res = ctx.obj({ XObject: { X: ctx.register(ctx.stream('', { Type: 'XObject', Subtype: 'Form', Resources: res })) } }); p.set(N('Resources'), res); });
    const field = await doc((_d, ctx, p) => { p.set(N('Annots'), ctx.obj([{ Subtype: 'Widget', AP: { N: ctx.register(ctx.stream('', { Resources: { Font: { F } } })) } }])); });
    const empty = await doc((_d, ctx, p) => { p.set(N('Resources'), ctx.obj({ Font: { F: { ...F, FontDescriptor: { Type: 'FontDescriptor', FontFile2: PDFNull } } } })); });
    for (const b of [deep, field, empty]) expect((await look(b)).Fonts.level).toBe('warn');
    expect((await look(await doc(() => {}))).Fonts.level).toBe('ok');
  });
});

describe('the detective', () => {
  const part = async (b: Uint8Array, id: string, r = noReader) => (await investigate(b, r)).find(s => s.id === id)!;
  it('counts the layers that start off when the file says all do but a few', async () => {
    const at = (D: (a: PDFRef, b: PDFRef) => object) => doc((d, ctx) => { const [a, b] = ['A', 'B'].map(x => ctx.register(ctx.obj({ Type: 'OCG', Name: PDFString.of(x) }))); d.catalog.set(N('OCProperties'), ctx.obj({ OCGs: [a, b], D: D(a, b) } as never)); });
    expect((await part(await at(a => ({ BaseState: 'OFF', ON: [a] })), 'hidden')).findings[0].title).toBe('1 hidden layer');
    expect((await part(await at(a => ({ ON: [a] })), 'hidden')).findings[0].title).toBe('Has layers');
  });
  it('does not say that nothing can run beside actions that send or open, and says an unread form part beside a script', async () => {
    const link = await doc((_d, ctx, p) => { p.set(N('Annots'), ctx.obj([{ Subtype: 'Link', A: { S: 'SubmitForm' } }, { Subtype: 'Link', A: { S: 'GoToR' } }])); });
    expect((await part(link, 'active')).findings[0].detail).toMatch(/other actions are listed below/);
    const xfa = await doc((d, ctx) => { d.catalog.set(N('AcroForm'), ctx.obj({ Fields: [], XFA: [PDFString.of('a'), ctx.register(ctx.stream('<script>x()</script>')), PDFString.of('b'), ctx.register(ctx.stream('??', { Filter: 'NoSuchFilter' }))] } as never)); });
    const said = (await part(xfa, 'active')).findings.map(f => f.title); expect(said).toContain('Part of the form could not be read'); expect(said).toContain('JavaScript: 1 script');
  });
  it('lists fonts written inside a page\'s resources, and does not take an empty entry for a font\'s file', async () => {
    const b = await doc((_d, ctx, p) => { p.set(N('Resources'), ctx.obj({ Font: { A: { Type: 'Font', Subtype: 'TrueType', BaseFont: 'Inline' }, B: { Type: 'Font', Subtype: 'TrueType', BaseFont: 'Null', FontDescriptor: { FontFile2: PDFNull } } } })); });
    const f = await part(b, 'fonts'); expect(f.rows!.map(r => [r[0], r[2]])).toEqual([['Inline', 'Not embedded'], ['Null', 'Not embedded']]); expect(f.findings[0].level).toBe('note');
  });
  it('judges a lock by its cipher and by whether the file opens without a password', async () => {
    const at = async (V: number, CFM: string, r: never) => { const d = await PDFDocument.create({ updateMetadata: false }); d.addPage(); d.context.trailerInfo.Encrypt = d.context.register(d.context.obj({ Filter: 'Standard', V, CF: { StdCF: { CFM } }, StmF: 'StdCF' })); const f = (await part(await d.save({ useObjectStreams: false }), 'security', r)).findings[0]; return [f.level, f.title]; };
    expect(await at(5, 'AESV3', noReader)).toEqual(['ok', 'Encrypted (AES-256)']); expect(await at(5, 'AESV3', opens)).toEqual(['note', 'Encrypted (AES-256)']);
    expect(await at(4, 'V2', noReader)).toEqual(['warn', 'Encrypted (RC4-128)']); expect(await at(4, 'AESV2', noReader)).toEqual(['ok', 'Encrypted (AES-128)']);
  });
});

it('preflight does not take an empty list, a remark or a box of no size for the real thing', async () => {
  const xmp = (s: string) => (d: PDFDocument, ctx: PDFContext) => d.catalog.set(N('Metadata'), ctx.register(ctx.stream(s)));
  const level = async (b: Uint8Array, p: 'archive' | 'print', id: string) => (await preflight(b, p)).checks.find(c => c.id === id)!.level;
  const bad = await doc((d, ctx, p) => { d.catalog.set(N('OutputIntents'), ctx.obj([])); xmp('<!-- pdfaid:part="2" --><x pdfaid:part="9"/>')(d, ctx); p.set(N('TrimBox'), ctx.obj([0, 0, 0, 0])); });
  expect([await level(bad, 'archive', 'intent') === 'ok', await level(bad, 'archive', 'pdfaid'), await level(bad, 'print', 'trim')]).toEqual([false, 'warn', 'info']);
  for (const x of ['<x pdfaid:part="2"/>', "<x pdfaid:part = '3' />", '<pdfaid:part>1</pdfaid:part>']) {
    const good = await doc((d, ctx, p) => { d.catalog.set(N('OutputIntents'), ctx.obj([{ S: 'GTS_PDFA1', DestOutputProfile: ctx.register(ctx.stream('icc')) }])); xmp(x)(d, ctx); p.set(N('TrimBox'), ctx.obj([0, 0, 100, 100])); });
    expect([await level(good, 'archive', 'intent'), await level(good, 'archive', 'pdfaid'), await level(good, 'print', 'trim')]).toEqual(['ok', 'ok', 'ok']);
  }
});

it('a conversion\'s receipt counts every number that is missing or added, not each kind once', () => {
  const said = (a: string, b: string, pages: number) => compareText([{ where: 'Text', text: a }], [{ where: 'Page 1', text: b, page: 1 }] as never, pages);
  expect(said('1234 '.repeat(5), 'none', 1).find(c => c.id === 'numbers')).toMatchObject({ text: '5 numbers from the original are not in the PDF.', detail: ['1234 ×5'] });
  expect(said('99 99', '99 '.repeat(25), 10).find(c => c.id === 'added')).toMatchObject({ text: '5 numbers in the PDF are not in the original.', detail: ['99 ×5'] });
});

describe('check', () => {
  it('takes no value for a condition that has none', () => {
    expect(() => readConditions(['a.pdf', '--signed=false'])).toThrow(/takes no value/); expect(() => readConditions(['a.pdf', '--signed', '--json=false'])).toThrow(/takes no value/);
    expect(readConditions(['a.pdf', '--signed=true']).want.has('signed')).toBe(true);
  });
  it('--fonts-embedded fails a font that describes no file, or an empty one, and lets the standard ones be', async () => {
    const ok = async (font: object) => (await checkPdf(await doc((_d, ctx, p) => { p.set(N('Resources'), ctx.obj({ Font: { F: { Type: 'Font', Subtype: 'TrueType', ...font } } } as never)); }), new Map([['fonts-embedded', []]]), null as never))[0].ok;
    expect(await ok({ BaseFont: 'Odd' })).toBe(false); expect(await ok({ BaseFont: 'Odd', FontDescriptor: { Type: 'FontDescriptor', FontFile2: PDFNull } })).toBe(false); expect(await ok({ BaseFont: 'Odd', FontDescriptor: {} })).toBe(false);
    expect(await ok({ BaseFont: 'Helvetica', Subtype: 'Type1' })).toBe(true); expect(await ok({ Subtype: 'Type3' })).toBe(true);
  });
  it('--contains does not say whether words are in a file whose author does not allow copying them', async () => {
    const d = await PDFDocument.create(); d.addPage([300, 300]).drawText('hello there', { x: 20, y: 200 });
    const plain = await d.save(), locked = await lockWithPassword(R, plain, { user: '', flags: P.Print });
    const { runCli } = await import('../src/app/cli');
    const say = async (b: Uint8Array) => { io.files = [b]; io.done = null; await runCli({ mode: 'check', tool: '', flags: ['--contains', 'hello', '--pages', '1'], inputs: ['a.pdf'], withs: [] }); return io.done as unknown as { code: number; out: string }; };
    expect((await say(plain)).out).toMatch(/PASS {2}contains "hello": on page 1/);
    const r = await say(locked); expect(r.code).toBe(1); expect(r.out).toMatch(/FAIL {2}contains "hello": could not be looked at/); expect(r.out).toMatch(/PASS {2}exactly 1 page/);
  }, SLOW);
});

describe('a clean copy', () => {
  const off = { ...CLEAN_DEFAULTS, metadata: false, scripts: false, attachments: false, layers: false, hiddenText: false, pdfbrick: false };
  it('has no action written however deep', async () => {
    const b = await doc((d, ctx) => { let o: Record<string, unknown> = { A: { S: 'Launch', F: PDFString.of('calc.exe') } }; for (let i = 0; i < 70; i++) o = { K: o }; d.catalog.set(N('Deep'), ctx.obj(o as never)); });
    expect(latin(b)).toContain('calc.exe'); const d = await PDFDocument.load((await secureClean(b, { ...off, scripts: true })).out); expect(d.catalog.toString()).not.toContain('calc.exe');
  });
  it('names a reused part that could not be read, and a layer rule too deep to follow', async () => {
    const part = await doc((_d, ctx, p) => { p.set(N('Resources'), ctx.obj({ XObject: { X: ctx.register(ctx.stream('??', { Type: 'XObject', Subtype: 'Form', Filter: 'NoSuchFilter' })) } })); p.set(N('Contents'), ctx.register(ctx.stream('/X Do'))); });
    expect((await secureClean(part, { ...off, hiddenText: true })).left.join()).toMatch(/1 reused part of the pages that could not be read/);
    const rule = await doc((d, ctx) => { const a = ctx.register(ctx.obj({ Type: 'OCG', Name: PDFString.of('A') })); let VE: unknown = a; for (let i = 0; i < 25; i++) VE = ['Not', VE]; ctx.register(ctx.obj({ Type: 'OCMD', VE } as never)); d.catalog.set(N('OCProperties'), ctx.obj({ OCGs: [a], D: {} })); });
    expect((await secureClean(rule, { ...off, layers: true })).left.join()).toMatch(/too deep to follow/);
    expect((await secureClean(await doc(() => {}), CLEAN_DEFAULTS)).left).toEqual([]);
  });
});

describe('a lock for certificates', () => {
  const crt = new Uint8Array(readFileSync('tests/fixtures/sign/signer.crt')), mine = new Uint8Array(readFileSync('tests/fixtures/sign/signer-aes.p12')), PW = 'test-only';
  const cert = (name: string, n: string, bits: number, ext: object[] = []) => { const k = forge.pki.rsa.generateKeyPair(bits), c = forge.pki.createCertificate(); c.publicKey = k.publicKey; c.serialNumber = n; c.validity.notBefore = new Date('2020-01-01'); c.validity.notAfter = new Date('2090-01-01'); const who = [{ name: 'commonName', value: name }]; c.setSubject(who); c.setIssuer([{ name: 'commonName', value: 'Office' }]); c.setExtensions(ext as never); c.sign(k.privateKey, forge.md.sha256.create()); return forge.pki.certificateToPem(c); };
  it('is not made for a key anyone could work out, and is made for the certificate meant for it', () => {
    expect(() => recipientOf(raw(cert('Weak', '01', 512)))).toThrow(/too short/);
    const signs = cert('Reader', '02', 1024, [{ name: 'keyUsage', digitalSignature: true }]), locks = cert('Reader', '03', 1024, [{ name: 'keyUsage', keyEncipherment: true }]), other = cert('Someone', '04', 1024, [{ name: 'keyUsage', keyEncipherment: true }]);
    for (const f of [signs + locks, locks + signs]) expect(signsOnly(recipientOf(raw(f)))).toBe(false);
    expect(recipientOf(raw(signs + other)).subject).toBe('Reader');
  }, SLOW);
  it('keeps how a part is packed, locks what only looks like a signature, and says what was cut short', async () => {
    const b = await doc((d, ctx) => {
      d.catalog.set(N('Part'), ctx.register(PDFRawStream.of(ctx.obj({ Filter: ['Crypt', 'FlateDecode'], DecodeParms: { Predictor: 12, Columns: 4 } }), new Uint8Array([1, 2, 3]))));
      d.catalog.set(N('Note'), ctx.obj({ Type: 'Annot', ByteRange: [0, 0, 0, 0], Contents: PDFString.of('Quiet answer') }));
      d.catalog.set(N('Signed'), ctx.obj({ Type: 'Sig', ByteRange: [0, 0, 0, 0], Contents: PDFHexString.of('30820102') }));
    });
    const locked = await lockForCertificates(b, [crt], -1); expect(latin(locked)).not.toContain('Quiet answer'); expect(latin(locked)).toContain('30820102');
    const open = await openWithCertificate(locked, mine, PW), d = await PDFDocument.load(open.bytes); expect(open.cut).toBe(0);
    const part = d.catalog.lookup(N('Part')) as PDFRawStream; expect(part.dict.lookup(N('Filter'))!.toString()).toBe('[ /FlateDecode ]'); expect((part.dict.lookup(N('DecodeParms')) as PDFArray).lookup(0, PDFDict).toString()).toContain('/Predictor 12');
    expect(((d.catalog.lookup(N('Note')) as PDFDict).lookup(N('Contents')) as PDFHexString).decodeText()).toBe('Quiet answer');
    /* one text cut to its first 16 bytes, and one left plain as PDFBrick did before */
    const note = /\/Contents <([0-9A-Fa-f]{40,})>/.exec(latin(locked))![1], pages = (s: string) => raw(latin(locked).replace(`<${note}>`, s));
    const old = await PDFDocument.load((await openWithCertificate(pages('(Left plain, as an earlier version did)'), mine, PW)).bytes);
    expect(((old.catalog.lookup(N('Note')) as PDFDict).lookup(N('Contents')) as PDFString).decodeText()).toBe('Left plain, as an earlier version did');
    const title = await PDFDocument.create({ updateMetadata: false }); title.addPage(); title.setTitle('Plan of the garden');
    const t = latin(await lockForCertificates(await title.save({ useObjectStreams: false }), [crt], -1)), cut = t.replace(/(\/Title <[0-9A-Fa-f]{32})[0-9A-Fa-f]+>/, '$1>'); expect(cut).not.toBe(t);
    expect((await openWithCertificate(raw(cut), mine, PW)).cut).toBe(1);
  }, SLOW);
  it('keeps a text that is an object of its own as it stands when an earlier version did not lock it', async () => {
    const b = await doc((d, ctx) => { d.catalog.set(N('Own'), ctx.register(PDFHexString.fromText('Quiet words of their own'))); }), locked = latin(await lockForCertificates(b, [crt], -1));
    const at = /\d+ 0 obj\s*<([0-9A-Fa-f]{64,})>\s*endobj/.exec(locked)![1], says = async (s: string) => ((await PDFDocument.load((await openWithCertificate(raw(s), mine, PW)).bytes)).catalog.lookup(N('Own')) as PDFHexString).decodeText();
    expect(await says(locked)).toBe('Quiet words of their own'); expect(await says(locked.replace(`<${at}>`, '(Left plain, as an earlier version did)'))).toBe('Left plain, as an earlier version did');
  }, SLOW);
  it('leaves no old list of objects in the plain copy', async () => {
    for (const n of ['aes256-packed', 'aes128-packed']) expect(latin((await openWithCertificate(new Uint8Array(readFileSync(`tests/fixtures/cert-locked/${n}.pdf`)), mine, PW)).bytes)).not.toMatch(/\/Encrypt/);
  }, SLOW);
});

describe('a rights file', () => {
  const SERVER = 'https://rights.example', DOC = '11111111-1111-1111-1111-111111111111';
  const setUp = async (recheck: number) => {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair, key = crypto.getRandomValues(new Uint8Array(32));
    const signKey = b64(new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey))), header = { v: 1 as const, server: SERVER, doc: DOC, signKey };
    const signed = async (device: string, more = {}) => { const licence = JSON.stringify({ v: 1, doc: DOC, title: 'Plan', user: 'u', name: 'Ben', device, rights: ['print'], issued: Date.now(), until: null, offlineUntil: Date.now() + 3_600_000, recheck, ...more }); return { licence, signature: b64(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(licence)))) }; };
    const pdf = await doc(() => {}), file = await seal(pdf, header, key, { title: 'Plan', text: 'Protected' });
    return { header, signed, pdf, file, key: b64(key) };
  };
  it('is not left open for years because a licence says so', async () => {
    const { header, signed } = await setUp(1e9), s = await signed('d');
    expect((await verified(s, header, 'd'))!.recheck).toBe(3600); expect(await verified(await signed('d', { name: 7 }), header, 'd')).toBeNull();
    expect((await verified(await signed('d', { recheck: 300 }), header, 'd'))!.recheck).toBe(300);
  });
  it('is read from the kept licence when the server\'s answer has no usable key', async () => {
    const x = await setUp(300), asks: C.Asks = { trust: async () => true, signIn: async () => ({ name: 'Ben', password: 'x' }) }; let key: unknown = x.key;
    io.answer = async (path, body) => path === 'login' ? { token: 'T', name: 'Ben', role: 'reader' } : path.endsWith('/open') ? { key, ...await x.signed((body.device as { id: string }).id) } : {};
    const s = (await sealedIn(x.file))!; expect((await C.openSealed(s, asks))!.offline).toBe(false);
    for (key of ['!!!', undefined, 'AAAA']) { const o = (await C.openSealed(s, asks))!; expect(o.offline).toBe(true); expect(o.bytes).toEqual(x.pdf); }
    io.kept.delete(DOC); await expect(C.openSealed(s, asks)).rejects.toMatchObject({ code: 'server' });
  });
  it('is known again after another program wrote it its own way', async () => {
    const { file } = await setUp(300), d = await PDFDocument.load(file), spec = d.catalog.lookup(N('PDFBrickRights')) as PDFDict, ef = spec.lookup(N('EF')) as PDFDict, ref = ef.get(N('F')) as PDFRef;
    const packed = d.context.flateStream((d.context.lookup(ref) as PDFRawStream).contents); packed.dict.set(N('Filter'), d.context.obj(['FlateDecode'])); packed.dict.set(N('DecodeParms'), d.context.obj([PDFNull]));
    d.context.assign(ref, packed); ef.delete(N('F')); ef.set(N('UF'), ref);
    expect((await sealedIn(await d.save()))?.header.doc).toBe(DOC);
  });
});

it('Unlock asks for the author\'s password when only rough printing is allowed', async () => {
  const d = await PDFDocument.create(); d.addPage([200, 200]);
  const every = Object.values(P).filter((x): x is number => typeof x === 'number').reduce((a, b) => a | b, 0), b = await lockWithPassword(R, await d.save(), { user: '', flags: every & ~P.PrintHighQuality });
  const said: string[] = [], made: string[] = [];
  await unlockTool({ pickFiles: async () => [{ name: 'a.pdf', bytes: b }], unattended: true, form: async () => ({ pw: '' }), renderer: R, openAsNew: async (n: string) => { made.push(n); }, toast: (s: string) => { said.push(s); } } as never);
  expect(made).toEqual([]); expect(said.join()).toMatch(/its author limits/);
}, SLOW);
