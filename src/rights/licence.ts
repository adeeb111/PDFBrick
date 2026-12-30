// A licence: what the server lets one person do with one document on one device, signed by the server. It is checked
// against the key that stands in the document itself. Pure checks, no screen and no network (client.ts has those).
import { FULL, type Rights, type What } from '../core/rights';
import { unb64, type Header } from './format';

export interface Licence { v: 1; doc: string; title: string; user: string; name: string; device: string; rights: What[]; issued: number; until: number | null; offlineUntil: number | null; recheck: number; /** the reader's name is shown on the pages */ watermark?: boolean }
export interface Signed { licence: string; signature: string }
/** An offline licence as it is kept. `skew`: the server's clock less this one's; `seen`: the latest time seen, by the server's clock. */
export interface Kept extends Signed { key: string; skew: number; seen: number }

const WHAT: What[] = ['print', 'copy', 'edit', 'annotate', 'fill', 'assemble', 'ai'], SLACK = 5 * 60_000;
/** The longest (seconds) between two questions to the server, whatever a licence says (servers say five minutes): what was
 *  taken away counts for people who are online, and a document does not stay open for years on one answer. */
const LONGEST = 3600;
const time = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x > 0;

const signerOf = (key: string) => crypto.subtle.importKey('spki', unb64(key), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
/** Whether a server's key is one its licences can be checked with. */
export const signsWith = (key: unknown): Promise<boolean> => (typeof key === 'string' ? signerOf(key).then(() => true, () => false) : Promise.resolve(false));

/** The licence in what the server signed, or null when the signature, the document or the device is not right. */
export async function verified(s: Signed, header: Header, device: string): Promise<Licence | null> {
  try {
    const key = await signerOf(header.signKey);
    if (!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64(s.signature), new TextEncoder().encode(s.licence))) return null;
    const l = JSON.parse(s.licence) as Licence;
    if (l.v !== 1 || l.doc !== header.doc || l.device !== device || typeof l.user !== 'string' || typeof l.name !== 'string' || !Array.isArray(l.rights) || !time(l.issued) || !(l.until === null || time(l.until)) || !(l.offlineUntil === null || time(l.offlineUntil)) || !time(l.recheck)) return null;
    return { ...l, recheck: Math.min(l.recheck, LONGEST) };
  } catch { return null; }
}

/** The document's rights for core/rights.ts; `skew` turns the server's end into this computer's time. */
export const rightsOfLicence = (l: Licence, skew: number): Rights => ({
  ...FULL, ...Object.fromEntries(WHAT.map(w => [w, l.rights.includes(w)])), source: 'server', ...(l.until === null ? {} : { until: l.until - skew }), ...(l.watermark ? { mark: l.name } : {}),
});

export type Offline = { ok: true; until: number } | { ok: false; why: 'none' | 'over' | 'clock' };
/** Whether a kept licence still opens its document without the server. A clock set back does not make it last longer. */
export function offlineNow(l: Licence, k: Pick<Kept, 'skew' | 'seen'>, now: number): Offline {
  if (l.offlineUntil === null) return { ok: false, why: 'none' };
  const at = now + k.skew;
  if (at < Math.max(l.issued, k.seen) - SLACK) return { ok: false, why: 'clock' };
  return at >= l.offlineUntil || (l.until !== null && at >= l.until) ? { ok: false, why: 'over' } : { ok: true, until: l.offlineUntil };
}
