// PDFBrick and a rights server: signing in, protecting, opening, asking again while a document is open, and reading
// without the server while an offline licence lasts. Nothing here runs unless the person opens or makes such a file, and
// a server named by a file is asked only after the person said yes to its address: a file from anyone can name any server.
import { t } from '../i18n/i18n';
import { isTauri } from '../app/native';
import type { Rights, What } from '../core/rights';
import { b64, seal, sealedIn, unb64, unseal, type Header, type Sealed } from './format';
import { offlineNow, rightsOfLicence, signsWith, verified, type Kept, type Licence, type Signed } from './licence';

/** A refusal: `code` is the server's (revoked, expired, no-access, device-off, sign-in, wait…) or 'unreachable'. */
export class RightsError extends Error { constructor(readonly code: string, message: string) { super(message); } }
/** What the window asks the person; the tests answer for them. */
export interface Asks {
  /** whether this server may be asked (said once for each) */
  trust(server: string): Promise<boolean>;
  /** a name and password for it, or null */
  signIn(server: string, said: string): Promise<{ name: string; password: string } | null>;
  /** The second step, for an account that has one: the code from the person's phone, or one on paper. */
  code?(server: string, said: string): Promise<string | null>;
  /** the server also takes a company account: that ('company'), its own name and password ('own'), or null */
  how?(server: string, company: string): Promise<'company' | 'own' | null>;
  /** opens the address in the browser and shows the code to compare; false: given up, true: look whether it is done */
  compare?(url: string, code: string, again: boolean): Promise<boolean>;
}
/** Someone, or a whole group, who may open a document. */
export interface Person { name?: string; group?: string; rights: What[]; until?: number; offline?: number }
export interface Opened { /** the newest licence as the server signed it */ signed: Signed; bytes: Uint8Array; header: Header; key: Uint8Array<ArrayBuffer>; licence: Licence; rights: Rights; skew: number; offline: boolean; /** an offline licence was given, and could not be kept */ unkept?: boolean }

const invoke = async <T>(cmd: string, args?: Record<string, unknown>) => (await import('@tauri-apps/api/core')).invoke<T>(cmd, args);
const sessions = new Map<string, { token: string; name: string; role: string }>(), TRUSTED = 'pdfbrick.rights.servers', OUT = 'pdfbrick.rights.out';
const SLACK = 5 * 60_000, clockBack = () => t('The clock of this computer was set back, so the document opens only with the server.'), offlineOver = () => t('The time this document could be read without the server is over.');
export const signedInAs = (server: string) => sessions.get(server);

/** The server's own words in the person's language, by their code. */
function words(code: string, about?: unknown): string {
  /* (the name or group the server means, when it says so) */
  const named = typeof about === 'string' && about.length <= 80 ? about : '';
  switch (code) {
    case 'unreachable': return t('The rights server does not answer. Check the connection and try again.');
    case 'wrong-password': return t('The name or password is wrong.');
    case 'code-needed': return t('This account needs a code from your phone.');
    case 'wrong-code': return t('The code is wrong or was used already. Wait for the next one.');
    case 'code-setup': return t('This server needs a phone code for signing in. Open its page in a browser, sign in and set it up. Then sign in here.');
    case 'wait': return t('Too many wrong tries. Wait 15 minutes and try again.');
    case 'busy': return t('The rights server is busy. Try again in a moment.');
    case 'no-access': return t('You have no access to this document.');
    case 'revoked': return t('Access to this document was taken away.');
    case 'expired': return t('Your access to this document has ended.');
    case 'device-off': return t('This device was shut out. Ask the person who manages the server.');
    case 'devices': return t('This account has too many devices. Ask the person who manages the server.');
    case 'author-only': return t('Your account can open documents, not protect them.');
    case 'no-group': return named ? t('There is no group named {name} on this server.', { name: named }) : t('One of the groups is not on this server.');
    case 'account-off': return t('Your account is turned off.');
    case 'no-account': return t('You have no account here. Ask the person who manages the server.');
    case 'sso-failed': return t('The company sign-in was not finished or took too long. Start again.');
    case 'sso-down': return t('The company sign-in does not answer. Try again later.');
    case 'no-person': return named ? t('There is no account named {name} on this server.', { name: named }) : t('One of the names has no account on this server.');
    case 'sign-in': return t('Sign in first.');
    case 'not-the-server': return t('The answer did not come from the server that protected this document, so it was not used.');
    case 'changed': return t('The file was changed or is damaged, so it was not opened.');
    default: return t('The rights server had a problem. Try again later.');
  }
}
export const refusal = (code: string, about?: unknown) => new RightsError(code, words(code, about));

async function call<T>(server: string, method: string, path: string, body?: unknown): Promise<T> {
  const token = sessions.get(server)?.token ?? null;
  const r = await invoke<{ status: number; body: Record<string, unknown> }>('rights_call', { server, method, path, body: body ?? null, token });
  if (r.status === 200) return r.body as T;
  const code = r.status === 0 ? 'unreachable' : typeof r.body.code === 'string' ? r.body.code : 'server';
  if (code === 'sign-in') sessions.delete(server);
  throw refusal(code, r.body.about);
}

const listed = (key: string): string[] => { try { const v: unknown = JSON.parse(localStorage.getItem(key) ?? '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; } };
const trusted = () => listed(TRUSTED);
/** Servers the person signed out of: what was kept for reading offline is not used until someone signs in again. */
const setOut = (server: string, out: boolean) => { try { localStorage.setItem(OUT, JSON.stringify([...listed(OUT).filter(s => s !== server), ...(out ? [server] : [])])); } catch { /* the session is gone all the same */ } };
export const servers = trusted;
export function forgetServer(server: string) { sessions.delete(server); setOut(server, true); localStorage.setItem(TRUSTED, JSON.stringify(trusted().filter(s => s !== server))); }
export function plainAddress(address: string): string | null {
  try { const u = new URL(/^[a-z]+:\/\//i.test(address.trim()) ? address.trim() : `https://${address.trim()}`); return (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))) && u.pathname === '/' && !u.search && !u.hash && !u.username && !u.password ? u.origin : null; } catch { return null; }
}

interface Session { token: string; name: string; role: string }
/** Signs in with the company account, in the person's own browser. Null: given up. */
async function companySession(server: string, asks: Asks): Promise<Session | null> {
  const a = await call<{ id: string; ask: string; code: string; url: string }>(server, 'POST', 'sso/app', { label: (await device()).label });
  /* (the browser is sent only to the server the person said yes to) */
  let to = ''; try { to = new URL(a.url).origin; } catch { /* no address */ }
  if (to !== server) throw refusal('not-the-server');
  for (let again = false; ; again = true) {
    if (!await asks.compare!(a.url, a.code, again)) return null;
    const r = await call<Session & { waiting?: boolean }>(server, 'POST', 'sso/wait', { id: a.id, ask: a.ask });
    if (!r.waiting) return r;
  }
}

/** Signs in when needed. False when the person gave up. */
export async function signIn(server: string, asks: Asks, why = ''): Promise<boolean> {
  if (sessions.has(server)) return true;
  const begin = (s: Session) => { sessions.set(server, { token: s.token, name: s.name, role: s.role }); setOut(server, false); return true; };
  if (!trusted().includes(server)) { if (!await asks.trust(server)) return false; try { localStorage.setItem(TRUSTED, JSON.stringify([...trusted(), server])); } catch { /* it is asked again next time */ } }
  const company = asks.how && asks.compare ? (await call<{ sso?: string | null }>(server, 'GET', 'about').catch(() => null))?.sso : null;
  if (company) {
    const how = await asks.how!(server, company); if (!how) return false;
    if (how === 'company') { const s = await companySession(server, asks); return s ? begin(s) : false; }
  }
  for (let said = why; ;) {
    const v = await asks.signIn(server, said); if (!v) return false;
    /* (the code is asked for only after the password was right; a wrong code asks for the code again, not for everything) */
    for (let code: string | null = null, about = ''; ;) {
      try {
        const s = await call<Session & { setUp?: boolean }>(server, 'POST', 'login', code === null ? v : { ...v, code });
        /* (the server lets this account do nothing until its second step is set up, on the server's own page) */
        if (s.setUp) throw refusal('code-setup');
        return begin(s);
      } catch (e) {
        if (!(e instanceof RightsError)) throw e;
        if (asks.code && (e.code === 'code-needed' || (code !== null && ['wrong-code', 'busy', 'unreachable'].includes(e.code)))) about = e.code === 'code-needed' ? '' : e.message;
        else if (['wrong-password', 'wait', 'busy', 'unreachable'].includes(e.code)) { said = e.message; break; } else throw e;
      }
      code = await asks.code(server, about); if (code === null) return false;
    }
  }
}
export async function signOut(server: string) { if (sessions.has(server)) await call(server, 'POST', 'logout').catch(() => undefined); sessions.delete(server); setOut(server, true); await unlend(server); }

/** The sign-in a person lets the command line and AI apps use (Terminal: rights in ADDRESS), kept in the password store. It
 *  ends when the server ends it (half a day), or with rights out. */
const LENT = 'command-line';
export async function lend(server: string): Promise<boolean> {
  /* (one that ended meanwhile is not lent: this says so and forgets it) */
  await call(server, 'GET', 'me');
  const s = sessions.get(server); if (!s) return false;
  return invoke<boolean>('rights_keep', { name: LENT, value: JSON.stringify([server, s.token, s.name, s.role]) }).catch(() => false);
}
export async function lentTo(): Promise<{ server: string; name: string; token: string; role: string } | null> {
  try { const v: unknown = JSON.parse(await invoke<string | null>('rights_kept', { name: LENT }) ?? 'null'); return Array.isArray(v) && v.length === 4 && v.every(x => typeof x === 'string') ? { server: v[0] as string, token: v[1] as string, name: v[2] as string, role: v[3] as string } : null; } catch { return null; }
}
/** Takes the lent sign-in back (`server`: only when it is for that one). */
export async function unlend(server?: string) { const l = await lentTo(); if (l && (!server || l.server === server)) await invoke('rights_keep', { name: LENT, value: null }).catch(() => false); }
/** Signed in to the server without asking anyone: in this window, or by the sign-in lent to the command line. */
export async function signedIn(server: string): Promise<boolean> {
  if (sessions.has(server)) return true;
  const l = await lentTo(); if (l?.server !== server) return false;
  sessions.set(server, { token: l.token, name: l.name, role: l.role });
  return true;
}

/** This device's own number, made once and kept in the password store, and its name. */
let own: Promise<{ id: string; label: string }> | null = null;
export const device = () => own ??= (async () => {
  let id = await invoke<string | null>('rights_kept', { name: 'device' });
  if (!id || !/^[\w-]{16,64}$/.test(id)) { id = crypto.randomUUID(); await invoke('rights_keep', { name: 'device', value: id }).catch(() => false); }
  return { id, label: await invoke<string>('rights_device').catch(() => '') || 'Computer' };
})();

const keep = async (doc: string, k: Kept | null): Promise<boolean> => invoke<boolean>('rights_keep', { name: doc, value: k && JSON.stringify([k.licence, k.signature, k.key, k.skew, k.seen]) }).catch(() => false);
async function keptFor(doc: string): Promise<Kept | null> {
  try {
    const v: unknown = JSON.parse(await invoke<string | null>('rights_kept', { name: doc }) ?? 'null');
    return Array.isArray(v) && typeof v[0] === 'string' && typeof v[1] === 'string' && typeof v[2] === 'string' && Number.isFinite(v[3]) && Number.isFinite(v[4]) ? { licence: v[0], signature: v[1], key: v[2], skew: v[3] as number, seen: v[4] as number } : null;
  } catch { return null; }
}

/** The document's key in an answer; anything else there is a problem of the server's, not of the file's. */
function keyIn(said: unknown): Uint8Array<ArrayBuffer> { try { const k = unb64(said as string); if (typeof said === 'string' && k.length === 32) return k; } catch { /* no key */ } throw refusal('server'); }

async function checked(s: Signed, header: Header): Promise<Licence> {
  const l = await verified(s, header, (await device()).id);
  if (!l) throw refusal('not-the-server');
  return l;
}
/** Refusals that end a kept licence too: the server has spoken. */
const ENDS = new Set(['revoked', 'expired', 'no-access', 'device-off', 'account-off']);
/** Takes the kept licence away: only the one of this document on this server, and of the person who was refused. */
async function drop(header: Header, name: string | undefined) {
  const k = await keptFor(header.doc), l = k && await verified(k, header, (await device()).id);
  if (l && name === l.name) await keep(header.doc, null);
}
/** Asks the server whether a licence still counts, without signing in: the refusal's code; the licence cut down to what
 *  its author allows by now; or null (nothing changed, or no answer). */
async function stillGood(s: Signed, header: Header, most = 25_000): Promise<{ no: string } | { less: Signed; licence: Licence } | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const asked = call<Partial<Signed>>(header.server, 'POST', 'still', { licence: s.licence, signature: s.signature }).then(async r => {
    if (typeof r.licence !== 'string' || typeof r.signature !== 'string') return null;
    const less = { licence: r.licence, signature: r.signature }, licence = await verified(less, header, (await device()).id);
    return licence && licence.user === (JSON.parse(s.licence) as Licence).user ? { less, licence } : null;
  }).catch(e => (e instanceof RightsError && ENDS.has(e.code) ? { no: e.code } : null));
  try { return await Promise.race([asked, new Promise<null>(r => { timer = setTimeout(() => r(null), most); })]); } finally { clearTimeout(timer); }
}

/** Opens a rights file: from the server, or without it while a kept licence lasts. Null when the person gave up. */
export async function openSealed(s: Sealed, asks: Asks, now = () => Date.now()): Promise<Opened | null> {
  let why = '';
  const { header } = s, clear = async (key: Uint8Array<ArrayBuffer>) => { try { return await unseal(s, key); } catch { throw refusal('changed'); } };
  const fromKept = async (): Promise<Opened | null> => {
    let k = await keptFor(header.doc), l = k && await verified(k, header, (await device()).id);
    if (!k || !l) return null;
    /* (it is one person's: not for someone else who signed in here, nor after signing out) */
    const who = sessions.get(header.server)?.name; if (who === undefined ? listed(OUT).includes(header.server) : who !== l.name) return null;
    const o = offlineNow(l, k, now());
    if (!o.ok) { if (o.why === 'clock') throw new RightsError('clock', clockBack()); why = offlineOver(); await keep(header.doc, null); return null; }
    /* (not signed in, but perhaps online: what was taken away counts now, not when the offline time ends) */
    const news = who === undefined ? await stillGood(k, header, 3000) : null;
    if (news && 'no' in news) { await keep(header.doc, null); throw refusal(news.no); }
    if (news) {
      k = { ...k, ...news.less }; l = news.licence;
      if (!offlineNow(l, k, now()).ok) { why = offlineOver(); await keep(header.doc, null); return null; }
    }
    const seen = now() + k.skew;
    await keep(header.doc, { ...k, seen: Math.max(k.seen, seen) });
    const key = unb64(k.key);
    return { signed: { licence: k.licence, signature: k.signature }, bytes: await clear(key), header, key, licence: l, rights: rightsOfLicence(l, k.skew), skew: k.skew, offline: true };
  };
  /* (not signed in yet: a licence that still lasts opens the file without asking for a password; the server is asked for news once the person signs in) */
  if (!sessions.has(header.server)) { const o = await fromKept().catch(e => { if (e instanceof RightsError && e.code === 'clock') { why = e.message; return null; } throw e; }); if (o) return o; }
  for (;;) {
    if (!await signIn(header.server, asks, why)) return null;
    try {
      const at = now(), r = await call<Signed & { key: string }>(header.server, 'POST', `docs/${header.doc}/open`, { device: await device() }), l = await checked(r, header), key = keyIn(r.key), skew = l.issued - Math.round((at + now()) / 2);
      const bytes = await clear(key);
      const kept = l.offlineUntil !== null ? await keep(header.doc, { licence: r.licence, signature: r.signature, key: r.key, skew, seen: l.issued }) : (await drop(header, l.name), true);
      return { signed: { licence: r.licence, signature: r.signature }, bytes, header, key, licence: l, rights: rightsOfLicence(l, skew), skew, offline: false, ...(kept ? {} : { unkept: true }) };
    } catch (e) {
      if (!(e instanceof RightsError)) throw e;
      if (e.code === 'sign-in') continue;
      if (ENDS.has(e.code)) await drop(header, sessions.get(header.server)?.name);
      if (['unreachable', 'server', 'busy'].includes(e.code)) { const o = await fromKept(); if (o) return o; }
      throw e;
    }
  }
}

/** `signIn`: the server wants the person to sign in again; the document stays open for a while meanwhile. */
type Again = { then: 'stay'; rights: Rights; yes: boolean; signIn?: true } | { then: 'end'; why: string };
/** Asks whether an open document may stay open. 'end': close it now, `why` says it; 'stay': go on, with the newest rights. */
export async function askAgain(o: Opened, lastYes: number, now = () => Date.now()): Promise<Again> {
  const { header } = o, at = () => now() + o.skew;
  const late = async (out = false): Promise<Again> => {
    if (now() < lastYes - SLACK) return { then: 'end', why: clockBack() };
    if (o.licence.until !== null && at() >= o.licence.until) return { then: 'end', why: words('expired') };
    if (o.licence.offlineUntil !== null) {
      if (at() >= o.licence.offlineUntil) { await drop(header, o.licence.name); return { then: 'end', why: offlineOver() }; }
      /* (the time seen is kept, so a clock set back later does not make it last longer) */
      const k = await keptFor(header.doc); if (k && k.licence === o.signed.licence && at() > k.seen) await keep(header.doc, { ...k, seen: at() });
      return { then: 'stay', rights: o.rights, yes: false };
    }
    /* (a short break in the network does not close what is being read: two rounds are waited) */
    return now() - lastYes < o.licence.recheck * 2000 + 30_000 ? { then: 'stay', rights: o.rights, yes: false, ...(out ? { signIn: true as const } : {}) } : { then: 'end', why: out ? t('You were signed out, and this document may be read only while you are signed in.') : t('The rights server has not answered for a while, and this document may be read only with it.') };
  };
  /* (not signed in, or not any more: the server still says from the licence itself whether it counts, so a person whose
     account was turned off is not left reading for another round) */
  const signedOut = async (): Promise<Again> => {
    const news = await stillGood(o.signed, header);
    if (news && 'no' in news) { await drop(header, o.licence.name); return { then: 'end', why: words(news.no) }; }
    if (news) {
      const k = await keptFor(header.doc), was = o.signed.licence;
      o.signed = news.less; o.licence = news.licence; o.rights = rightsOfLicence(news.licence, o.skew);
      if (k?.licence === was) await keep(header.doc, news.licence.offlineUntil === null ? null : { ...k, ...news.less });
      /* (no longer to be read without the server: signing in is asked for, and the document waits for it a while) */
      if (news.licence.offlineUntil === null) return late(true);
    }
    return late(true);
  };
  if (!sessions.has(header.server)) return signedOut();
  try {
    const r = await call<Signed>(header.server, 'POST', `docs/${header.doc}/check`, { device: await device() }), l = await checked(r, header);
    /* (someone else signed in here meanwhile: this one stays the first person's) */
    if (l.user !== o.licence.user) return late(true);
    o.signed = { licence: r.licence, signature: r.signature }; o.licence = l; o.rights = rightsOfLicence(l, o.skew);
    if (l.offlineUntil === null) await drop(header, l.name); else await keep(header.doc, { ...r, key: b64(o.key), skew: o.skew, seen: l.issued });
    return { then: 'stay', rights: o.rights, yes: true };
  } catch (e) {
    if (e instanceof RightsError && ENDS.has(e.code)) { await drop(header, o.licence.name); return { then: 'end', why: e.message }; }
    return e instanceof RightsError && e.code === 'sign-in' ? signedOut() : late();
  }
}

/** What the page outside says. The standard fonts have Latin letters only, so it is in English for everyone. */
const OUTSIDE = { title: 'This document is protected', text: 'Open it in PDFBrick and sign in to read it.\nPDFBrick is free: https://pdfbrick.com' };

/** Protects a PDF for people on a server. The document is encrypted here; the server gets its title, its key and who may open it. */
export async function protectFor(pdf: Uint8Array, server: string, title: string, people: Person[], watermark = false): Promise<Uint8Array> {
  const key = crypto.getRandomValues(new Uint8Array(32));
  const { signKey } = await call<{ signKey: string }>(server, 'GET', 'about');
  /* (its licences are checked with this key: with one that is no such key, nobody could ever open the copy) */
  if (!await signsWith(signKey)) throw refusal('not-the-server');
  const { id } = await call<{ id: string }>(server, 'POST', 'docs', { title, key: b64(key), people, watermark });
  const out = await seal(pdf, { v: 1, server, doc: id, signKey }, key, OUTSIDE);
  /* (read back before it is handed over: a file nobody can open must not leave here) */
  const back = await sealedIn(out), same = back && await unseal(back, key);
  let equal = !!same && same.length === pdf.length; for (let i = 0; equal && i < pdf.length; i++) equal = same![i] === pdf[i];
  if (!equal) throw refusal('changed');
  return out;
}
/** An open rights document as it is now, protected again as it was, for saving. */
export const sealAgain = (o: Opened, pdf: Uint8Array) => seal(pdf, o.header, o.key, OUTSIDE);
export const canUse = () => isTauri();
export { sealedIn };
