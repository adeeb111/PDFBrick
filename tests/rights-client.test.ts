// @vitest-environment happy-dom
/* PDFBrick's side of a rights server, against a small stand-in that signs as the real one does (pdfbrick-rights has its own
   tests): opening, permissions, reading offline, access taken away, a clock set back, changed files, a false server. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PDFDocument } from 'pdf-lib';
const io = vi.hoisted(() => ({ up: true, refuse: '', kept: new Map<string, string>(), calls: [] as string[], answer: null as null | ((path: string, body: Record<string, unknown>) => Promise<Record<string, unknown>>) }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (c: string, a: Record<string, never>) => {
  if (c === 'rights_device') return 'Desk';
  if (c === 'rights_kept') return io.kept.get(a.name) ?? null;
  if (c === 'rights_keep') { if (a.value === null) io.kept.delete(a.name); else io.kept.set(a.name, a.value); return true; }
  io.calls.push(a.path);
  if (!io.up) return { status: 0, body: { code: 'unreachable' } };
  if (io.refuse && a.path !== 'login') return { status: 403, body: { code: io.refuse } };
  const body = await io.answer!(a.path, a.body); return body.refused ? { status: 401, body: { code: body.refused } } : { status: 200, body };
} }));
import * as C from '../src/rights/client';
import { seal, sealedIn, b64 } from '../src/rights/format';
import { rightsOfLicence } from '../src/rights/licence';

const SERVER = 'https://rights.example', DOC = '11111111-1111-1111-1111-111111111111', HOUR = 3_600_000, REAL = Date.UTC(2030, 0, 1);
let clock = REAL, serverClock = REAL, key = '', grant: { rights: string[]; until: number | null; offline: number }, pair: CryptoKeyPair, signKey = '', pdf: Uint8Array;
const now = () => clock, yes: C.Asks = { trust: async () => true, signIn: async () => ({ name: 'Ben', password: 'x' }) }, never: C.Asks = { trust: async () => { throw new Error('asked'); }, signIn: async () => { throw new Error('asked'); } };
const signedLicence = async (device: { id: string }, by = pair) => {
  const licence = JSON.stringify({ v: 1, doc: DOC, title: 'Plan', user: 'u', name: 'Ben', device: device.id, rights: grant.rights, issued: serverClock, until: grant.until, offlineUntil: grant.offline ? serverClock + grant.offline * HOUR : null, recheck: 300 });
  return { licence, signature: b64(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, by.privateKey, new TextEncoder().encode(licence)))) };
};
const newPair = () => crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as Promise<CryptoKeyPair>;
const code = (p: Promise<unknown>) => p.then(() => 'opened', (e: C.RightsError) => e.code);
let file: Uint8Array;

const beforeAgain = async () => {
  localStorage.clear(); clock = serverClock = REAL; grant = { rights: ['print'], until: null, offline: 0 }; io.up = true; io.refuse = ''; io.calls = [];
  for (const k of [...io.kept.keys()]) if (k !== 'device') io.kept.delete(k);
  pair ??= await newPair(); signKey ||= b64(new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey)));
  io.answer = async (path, body) => path === 'about' ? { signKey } : path === 'login' ? { token: 'T', name: 'Ben', role: 'author' } : path === 'docs' ? (key = body.key as string, { id: DOC })
    : path.endsWith('/open') ? { key, ...await signedLicence(body.device as { id: string }) } : path.endsWith('/check') ? await signedLicence(body.device as { id: string }) : {};
  const d = await PDFDocument.create(); d.addPage([200, 300]); d.setTitle('Secret words'); pdf = await d.save();
  await C.signOut(SERVER); await C.signIn(SERVER, yes); file = await C.protectFor(pdf, SERVER, 'Plan', []);
};
beforeEach(beforeAgain);
const sealed = async (b = file) => (await sealedIn(b))!;

describe('a rights file', () => {
  it('shows a plain page to any reader, holds nothing of the document in the clear, and never the key', async () => {
    const d = await PDFDocument.load(file), raw = Buffer.from(file).toString('latin1');
    expect(d.getPageCount()).toBe(1); expect(raw).not.toContain('Secret words'); expect(raw).not.toContain(key); expect(raw).toContain(SERVER);
    expect(await sealedIn(pdf)).toBeNull();
  });
  it('opens as it was, with the rights the server gave', async () => {
    const o = (await C.openSealed(await sealed(), yes, now))!;
    expect(o.bytes).toEqual(pdf); expect(o.rights).toMatchObject({ print: true, copy: false, edit: false, fill: false, source: 'server' }); expect(io.kept.has(DOC)).toBe(false);
  });
  it('is not opened when a byte, the server\'s name or the document\'s number in it was changed', async () => {
    const s = await sealed(), body = s.body.slice(); body[9] ^= 1;
    expect(await code(C.openSealed({ ...s, body }, yes, now))).toBe('changed');
    expect(await code(C.openSealed({ ...s, head: new TextEncoder().encode(JSON.stringify({ ...s.header, server: 'https://other.example' })) }, yes, now))).toBe('changed');
  });
  it('takes no licence from another server, or one that was changed', async () => {
    const other = await newPair(), was = io.answer!;
    io.answer = async (p, b) => p.endsWith('/open') ? { key, ...await signedLicence(b.device as { id: string }, other) } : was(p, b);
    expect(await code(C.openSealed(await sealed(), yes, now))).toBe('not-the-server');
    io.answer = async (p, b) => { const r = await was(p, b); return p.endsWith('/open') ? { ...r, licence: (r.licence as string).replace('["print"]', '["print","edit"]') } : r; };
    expect(await code(C.openSealed(await sealed(), yes, now))).toBe('not-the-server');
  });
  it('asks before a server it does not know is reached; no means nothing was sent', async () => {
    C.forgetServer(SERVER); io.calls = [];
    expect(await C.openSealed(await sealed(), { trust: async () => false, signIn: never.signIn }, now)).toBeNull(); expect(io.calls).toEqual([]);
  });
  it('keeps its protection when it is saved again', async () => {
    const o = (await C.openSealed(await sealed(), yes, now))!, again = await C.sealAgain(o, new Uint8Array([...pdf, 10]));
    expect((await C.openSealed(await sealed(again), yes, now))!.bytes.length).toBe(pdf.length + 1);
  });
});

describe('an account with a second step', () => {
  const server = (after: (code: unknown, password: unknown) => string | Record<string, unknown>) => { const was = io.answer!; io.answer = async (p, b) => { if (p !== 'login') return was(p, b); const r = after(b.code, b.password); return typeof r === 'string' ? { refused: r } : r; }; };
  const T = { token: 'T', name: 'Ben', role: 'author' };
  it('is asked for the code only after the password, and again after a wrong one', async () => {
    await C.signOut(SERVER); const said: string[] = [], codes = ['111111', '222222']; let passwords = 0;
    server((c, p) => (p !== 'x' ? 'wrong-password' : c === undefined ? 'code-needed' : c === '222222' ? T : 'wrong-code'));
    expect(await C.signIn(SERVER, { trust: yes.trust, signIn: async () => { passwords++; return { name: 'Ben', password: passwords === 1 ? 'typo' : 'x' }; }, code: async (_s, w) => { said.push(w); return codes.shift()!; } })).toBe(true);
    expect(passwords).toBe(2); expect(said[0]).toBe(''); expect(said[1]).toMatch(/wrong or was used/); expect(C.signedInAs(SERVER)?.name).toBe('Ben');
  });
  it('giving up at the code signs nobody in; too many tries go back to the password', async () => {
    await C.signOut(SERVER); server(c => (c === undefined ? 'code-needed' : 'wait')); const said: string[] = [];
    expect(await C.signIn(SERVER, { ...yes, code: async () => null })).toBe(false);
    expect(await C.signIn(SERVER, { trust: yes.trust, signIn: async (_s, w) => { said.push(w); return said.length === 1 ? { name: 'Ben', password: 'x' } : null; }, code: async () => '1' })).toBe(false);
    expect(said[1]).toMatch(/15 minutes/); expect(C.signedInAs(SERVER)).toBeFalsy();
  });
  it('one that still has to set it up is told where, and is not signed in', async () => {
    await C.signOut(SERVER); server(() => ({ ...T, setUp: true })); expect(await code(C.signIn(SERVER, yes))).toBe('code-setup'); expect(C.signedInAs(SERVER)).toBeFalsy();
  });
});

describe('without the server', () => {
  it('opens only with an offline licence, and only while it lasts', async () => {
    await C.openSealed(await sealed(), yes, now); io.up = false; expect(await code(C.openSealed(await sealed(), yes, now))).toBe('unreachable');
    io.up = true; grant.offline = 24; await C.openSealed(await sealed(), yes, now); io.up = false;
    clock += 23 * HOUR; expect(await C.openSealed(await sealed(), yes, now)).toMatchObject({ offline: true, rights: { print: true, edit: false } });
    clock += 2 * HOUR; expect(await code(C.openSealed(await sealed(), yes, now))).toBe('unreachable');
  });
  it('a clock set back does not make it last longer', async () => {
    grant.offline = 24; await C.openSealed(await sealed(), yes, now); io.up = false;
    clock += 20 * HOUR; await C.openSealed(await sealed(), yes, now); clock -= 10 * HOUR; expect(await code(C.openSealed(await sealed(), yes, now))).toBe('clock');
  });
  it('counts by the server\'s clock when this one is wrong', async () => {
    clock = REAL + 100 * HOUR; grant.offline = 1; grant.until = REAL + HOUR; const o = (await C.openSealed(await sealed(), yes, now))!;
    expect(o.rights.until).toBe(clock + HOUR); io.up = false; clock += 0.5 * HOUR; expect((await C.openSealed(await sealed(), yes, now))!.offline).toBe(true); clock += HOUR; expect(await code(C.openSealed(await sealed(), yes, now))).toBe('unreachable');
  });
  it('a licence for another device does not open it', async () => {
    grant.offline = 24; await C.openSealed(await sealed(), yes, now); io.up = false;
    io.kept.set(DOC, io.kept.get(DOC)!.replace(/device\\":\\"[^\\]+/, 'device\\":\\"another-device-0001')); expect(await code(C.openSealed(await sealed(), yes, now))).toBe('unreachable');
  });
});

describe('whose licence it is, and where it came from', () => {
  it('never sends anyone to an address that is not written plainly', async () => {
    const { header } = await sealed(), at = async (server: string) => sealedIn(await seal(pdf, { ...header, server }, crypto.getRandomValues(new Uint8Array(32)), { title: 'Plan', text: 'Protected' }));
    expect(await at(SERVER)).not.toBeNull();
    for (const bad of ['https://good.example@evil.example', 'http://rights.example', 'https://rights.example/x', 'https://RIGHTS.example']) expect(await at(bad), bad).toBeNull();
  });
  it('a kept licence is not used after signing out, nor for someone else', async () => {
    grant.offline = 24; await C.openSealed(await sealed(), yes, now); await C.signOut(SERVER); io.up = false;
    /* (it asks for signing in instead; the person gives up) */
    expect(await C.openSealed(await sealed(), { trust: yes.trust, signIn: async () => null }, now)).toBeNull();
    io.up = true; const was = io.answer!; io.answer = async (p, b) => p === 'login' ? { token: 'T2', name: 'Dana', role: 'reader' } : was(p, b); await C.signIn(SERVER, yes); io.up = false;
    expect(await code(C.openSealed(await sealed(), yes, now))).toBe('unreachable');
  });
  it('online but not signed in, access taken away counts at once', async () => {
    grant.offline = 24; await C.openSealed(await sealed(), yes, now); const kept = io.kept.get(DOC)!;
    vi.resetModules(); const F = await import('../src/rights/client'), again = async () => F.openSealed(await sealed(), never, now);
    io.answer = async p => { if (p !== 'still') throw new Error(p); return {}; }; expect(await again()).toMatchObject({ offline: true });
    io.refuse = 'revoked'; io.kept.set(DOC, kept); expect(await again().then(() => 'opened', e => e.code)).toBe('revoked'); expect(io.kept.has(DOC)).toBe(false);
  });
  describe('online but not signed in, less allowed than before', () => {
    /* the server's answer to 'still': what is granted now, signed, with the time offline counted from the first licence */
    const less = async (F: typeof C) => { const id = (await F.device()).id, from = REAL; io.answer = async p => { if (p !== 'still') throw new Error(p); const was = serverClock; serverClock = from; try { return await signedLicence({ id }); } finally { serverClock = was; } }; };
    const start = async () => { grant = { rights: ['print', 'copy'], until: null, offline: 24 }; await C.openSealed(await sealed(), yes, now); vi.resetModules(); return import('../src/rights/client'); };
    it('a kept licence opens with the permissions of today, and stays cut down without the server', async () => {
      const F = await start(); grant.rights = ['print']; await less(F);
      expect((await F.openSealed(await sealed(), never, now))!.rights).toMatchObject({ print: true, copy: false });
      io.up = false; expect((await F.openSealed(await sealed(), never, now))!.rights).toMatchObject({ print: true, copy: false });
    });
    it('a shorter time offline, or none, ends the kept licence and asks for signing in', async () => {
      for (const offline of [1, 0]) {
        const F = await start(); clock = REAL + 2 * HOUR; grant.offline = offline; await less(F);
        expect(await F.openSealed(await sealed(), { trust: yes.trust, signIn: async () => null }, now)).toBeNull(); expect(io.kept.has(DOC)).toBe(false);
        clock = REAL; await beforeAgain();
      }
    });
    it('an open document is cut down too, and one no longer allowed offline waits for signing in', async () => {
      const F = await start(); await less(F); const o = (await F.openSealed(await sealed(), never, now))!; expect(o.rights.copy).toBe(true);
      grant.rights = []; expect(await F.askAgain(o, clock, now)).toMatchObject({ then: 'stay', rights: { print: false, copy: false } }); expect(io.kept.get(DOC)).toContain(o.signed.signature);
      grant.offline = 0; expect(await F.askAgain(o, clock, now)).toMatchObject({ then: 'stay', signIn: true, rights: { print: false } }); expect(io.kept.has(DOC)).toBe(false);
    });
    it('an answer the server did not sign changes nothing', async () => {
      const F = await start(); grant.rights = []; const other = await newPair(), id = (await F.device()).id; io.answer = async () => signedLicence({ id }, other);
      expect((await F.openSealed(await sealed(), never, now))!.rights).toMatchObject({ copy: true });
    });
  });
  it('a session that ended asks for signing in and keeps the document open meanwhile', async () => {
    const o = (await C.openSealed(await sealed(), yes, now))!, last = clock; io.refuse = 'sign-in';
    expect(await C.askAgain(o, last, now)).toMatchObject({ then: 'stay', signIn: true });
    clock += 20 * 60_000; expect(await C.askAgain(o, last, now)).toMatchObject({ then: 'end', why: expect.stringContaining('signed out') });
  });
});

describe('while it is open', () => {
  it('access taken away closes it and ends the kept licence; new rights count at once', async () => {
    grant.offline = 24; const o = (await C.openSealed(await sealed(), yes, now))!; expect(io.kept.has(DOC)).toBe(true);
    grant.rights = []; expect(await C.askAgain(o, clock, now)).toMatchObject({ then: 'stay', yes: true, rights: { print: false } });
    io.refuse = 'revoked'; expect(await C.askAgain(o, clock, now)).toMatchObject({ then: 'end', why: 'Access to this document was taken away.' }); expect(io.kept.has(DOC)).toBe(false);
  });
  it('an account turned off closes it at the first look, with or without time offline', async () => {
    for (const offline of [24, 0]) {
      grant.offline = offline; const o = (await C.openSealed(await sealed(), yes, now))!, was = io.answer!;
      /* what a server answers then: the session is gone, and the licence no longer counts */
      io.answer = async (p, b) => (p.endsWith('/check') ? { refused: 'sign-in' } : p === 'still' ? { refused: 'account-off' } : was(p, b));
      const r = await C.askAgain(o, clock, now); io.answer = was;
      expect(r).toMatchObject({ then: 'end' }); expect(io.kept.has(DOC)).toBe(false);
    }
  });
  it('a short break in the network is waited out, a long one closes it; an offline licence goes on to its end', async () => {
    const o = (await C.openSealed(await sealed(), yes, now))!, last = clock; io.up = false;
    clock += 5 * 60_000; expect((await C.askAgain(o, last, now)).then).toBe('stay'); clock += 10 * 60_000; expect((await C.askAgain(o, last, now)).then).toBe('end');
    io.up = true; serverClock = clock; grant.offline = 1; const p = (await C.openSealed(await sealed(), yes, now))!, from = clock; io.up = false;
    clock += 50 * 60_000; expect((await C.askAgain(p, from, now)).then).toBe('stay'); clock += 11 * 60_000; expect((await C.askAgain(p, from, now)).then).toBe('end');
  });
});
it('takes only safe addresses', () => {
  expect(['rights.example', 'https://rights.example/', 'http://127.0.0.1:8750', 'http://rights.example', 'https://a:b@rights.example', 'https://rights.example/x', 'nonsense here'].map(C.plainAddress)).toEqual([SERVER, SERVER, 'http://127.0.0.1:8750', null, null, null, null]);
});

describe('signing in with a company account', () => {
  const company = (over: Partial<C.Asks> = {}) => { const seen: string[] = []; let asked = 0; const was = io.answer!;
    io.answer = async (p, b) => p === 'about' ? { signKey, sso: 'Our company' } : p === 'sso/app' ? { id: 'i', ask: 'secret', code: 'ABCD-2345', url: `${SERVER}/sso/start?app=i` } : p === 'sso/wait' ? (b.ask === 'secret' && ++asked > 1 ? { token: 'T', name: 'Ben', role: 'reader' } : { waiting: true }) : was(p, b);
    return { seen, asks: { ...never, how: async () => 'company' as const, compare: async (url: string, c: string, again: boolean) => { seen.push(`${url} ${c} ${again}`); return true; }, ...over } }; };
  it('shows the code, opens the browser once and never asks for a password here', async () => {
    await C.signOut(SERVER); io.calls = []; const { seen, asks } = company(); expect(await C.signIn(SERVER, asks)).toBe(true);
    expect(seen).toEqual([`${SERVER}/sso/start?app=i ABCD-2345 false`, `${SERVER}/sso/start?app=i ABCD-2345 true`]); expect(io.calls).not.toContain('login');
  });
  it('can be given up, and sends the browser nowhere but to that server', async () => {
    await C.signOut(SERVER); expect(await C.signIn(SERVER, company({ compare: async () => false }).asks)).toBe(false);
    const { seen, asks } = company(), was = io.answer!; io.answer = async (p, b) => p === 'sso/app' ? { id: 'i', ask: 'secret', code: 'X', url: 'https://other.example/' } : was(p, b);
    expect(await code(C.signIn(SERVER, asks))).toBe('not-the-server'); expect(seen).toEqual([]);
  });
});

it('gives a whole group access, and carries the reader\'s name and the AI choice', async () => {
  const was = io.answer!; let sent: Record<string, unknown> = {};
  io.answer = async (p, b) => { if (p === 'docs') sent = b; return was(p, b); };
  file = await C.protectFor(pdf, SERVER, 'Plan', [{ group: 'Team', rights: ['ai'] }], true); expect(sent).toMatchObject({ people: [{ group: 'Team', rights: ['ai'] }], watermark: true });
  grant.rights = ['ai']; expect((await C.openSealed(await sealed(), yes, now))!.rights).toMatchObject({ ai: true, copy: false });
  const l = { v: 1 as const, doc: DOC, title: '', user: 'u', name: 'Ben', device: 'd', rights: [], issued: 0, until: null, offlineUntil: null, recheck: 1 };
  expect(rightsOfLicence({ ...l, watermark: true }, 0).mark).toBe('Ben'); expect(rightsOfLicence(l, 0).mark).toBeUndefined();
});

it('makes no copy with a key no licence could be checked with, and tells the server nothing of it', async () => {
  const was = io.answer!; io.calls = [];
  io.answer = async (p, b) => p === 'about' ? { signKey: 'AAAA' } : was(p, b);
  expect(await code(C.protectFor(pdf, SERVER, 'Plan', []))).toBe('not-the-server'); expect(io.calls).not.toContain('docs');
});
it('a person who may read only online does not end another person\'s offline time on the same computer', async () => {
  grant.offline = 48; await C.openSealed(await sealed(), yes, now); expect(io.kept.has(DOC)).toBe(true);
  /* (Cleo signs in here, and may read only while online) */
  const was = io.answer!; grant.offline = 0;
  io.answer = async (p, b) => { const r = await was(p, b); if (typeof r.licence !== 'string') return p === 'login' ? { ...r, name: 'Cleo' } : r; const licence = r.licence.replace('"user":"u","name":"Ben"', '"user":"c","name":"Cleo"'); return { ...r, licence, signature: b64(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(licence)))) }; };
  await C.signOut(SERVER); const kept = io.kept.get(DOC); await C.signIn(SERVER, { trust: async () => true, signIn: async () => ({ name: 'Cleo', password: 'x' }) });
  const o = (await C.openSealed(await sealed(), yes, now))!; expect(o.licence.name).toBe('Cleo'); expect(io.kept.get(DOC)).toBe(kept);
  expect((await C.askAgain(o, clock, now)).then).toBe('stay'); expect(io.kept.get(DOC)).toBe(kept);
});
