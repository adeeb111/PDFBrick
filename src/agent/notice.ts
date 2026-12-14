// What Ask notices by itself: it connects the files you have (an invoice and its receipt, two bills from one company,
// two versions of one file) and, at most once every 4 hours, says the one thing worth saying, or nothing. Every note
// names the files it comes from; none is a guess. It looks at what changed in the last 48 hours, and at dates coming
// up (a bill due, a contract ending) whatever changed. Nothing leaves this computer.
import type { Doc } from './find';
import { factsOf, sameName, versionKey, showMoney, type Facts } from './ontology';
import { linesAddUp } from './facts';
import { buildGraph, staleWhy } from './graph';
import { pins } from './memory';

export type Rule = 'twice' | 'sum' | 'due' | 'stale' | 'ending' | 'rise' | 'newer';
export interface Note { id: string; rule: Rule; text: string; files: { path: string; name: string }[]; at: number }

const DAY = 86_400_000, RECENT = 48 * 3_600_000, EVERY = 4 * 3_600_000;
/** How much each kind of note matters: money paid twice first, a new version of a file last. */
const RANK: Record<Rule, number> = { twice: 6, sum: 5, due: 4, stale: 3.5, ending: 3, rise: 2, newer: 1 };
export const RULE_LABEL: Record<Rule, string> = { twice: 'Paid twice', sum: 'Totals that do not add up', due: 'Bills due', stale: 'Pinned answers out of date', ending: 'Contracts ending', rise: 'Price rises', newer: 'New versions' };

const day = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const inDays = (n: number) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days`);
const file = (d: Doc) => ({ path: d.path, name: d.name });

/** Every note the files support now, most important first. */
export function findNotes(docs: Doc[], now = Date.now()): Note[] {
  const own = docs.filter(d => d.path && !/^(pack|pin|open):/.test(d.path));
  const fresh = (d: Doc) => (d.modified ?? 0) >= now - RECENT;
  const rows = own.map(d => ({ d, f: factsOf(d) }));
  const out: Note[] = [];
  /* how the files connect: which receipt pays which bill, each bill's story (graph.ts) */
  const g = buildGraph(own, now), paysBill = new Map(g.pays);
  const party = (f: Facts) => (f.parties[0] ? sameName(f.parties[0]) : '');
  const when = (f: Facts) => f.dates[0];
  const money = rows.filter(r => (r.f.kind === 'invoice' || r.f.kind === 'receipt') && r.f.total && party(r.f));
  const paid = money.filter(r => r.f.kind === 'receipt' || r.f.status === 'paid' || r.f.status === 'partly');
  const copies = (a: { d: Doc; f: Facts }, b: { d: Doc; f: Facts }) => versionKey(a.d.name) === versionKey(b.d.name) || a.f.ids.some(i => b.f.ids.includes(i));

  /* the same amount paid to the same company twice within 3 days, in two different documents (a second copy of one
     receipt, with its name or reference number, is not a second payment) */
  /* (compared only within one company, currency and amount: not every receipt with every other) */
  const sameAmount = new Map<string, typeof paid>();
  for (const r of paid) { const k = `${party(r.f)}|${r.f.total!.currency}|${r.f.total!.value}`; (sameAmount.get(k) ?? sameAmount.set(k, []).get(k)!).push(r); }
  for (const group of sameAmount.values()) for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
    const a = group[i], b = group[j];
    if (!fresh(a.d) && !fresh(b.d)) continue;
    if (party(a.f) !== party(b.f) || a.f.total!.currency !== b.f.total!.currency || a.f.total!.value !== b.f.total!.value || copies(a, b)) continue;
    /* (two payments of two different bills are not one bill paid twice) */
    const pa = paysBill.get(a.d.path), pb = paysBill.get(b.d.path);
    if (pa && pb && pa !== pb) continue;
    const ta = when(a.f), tb = when(b.f);
    if (ta === undefined || tb === undefined || Math.abs(ta - tb) > 3 * DAY) continue;
    const gap = Math.round(Math.abs(ta - tb) / DAY);
    out.push({ id: `twice:${[a.d.path, b.d.path].sort().join('|')}`, rule: 'twice', at: now, files: [file(a.d), file(b.d)],
      text: `This may have been paid twice: ${showMoney(a.f.total!)} to ${a.f.parties[0]}, in ${a.d.name} and ${b.d.name}, ${gap ? `${gap} day${gap > 1 ? 's' : ''} apart` : 'on the same day'}.` });
  }

  /* a new or changed bill whose lines do not add up to the total it states */
  for (const r of money.filter(x => fresh(x.d))) {
    const c = r.d.ask ? r.d.ask.adds : linesAddUp(r.d.units.slice(0, 3).map(u => u.text).join('\n'));
    if (!c || c.ok || c.stated === undefined) continue;
    const cur = r.f.total!.currency;
    out.push({ id: `sum:${r.d.path}:${r.d.modified ?? ''}`, rule: 'sum', at: now, files: [file(r.d)],
      text: `The lines in ${r.d.name} add up to ${showMoney({ value: c.sum, currency: cur })}, but it says ${showMoney({ value: c.stated, currency: cur })}.` });
  }

  /* an unpaid bill due in the next 14 days (or up to 30 days late) with no receipt for it: a payment to the same
     company, of what it bills or still owes, dated after the bill */
  for (const r of money) {
    if (r.f.kind !== 'invoice' || (r.f.status !== 'unpaid' && r.f.status !== 'partly') || r.f.due === undefined) continue;
    const left = Math.round((r.f.due - now) / DAY);
    if (left > 14 || left < -30) continue;
    const owe = r.f.owed && r.f.owed.value > 0 ? r.f.owed : r.f.total!;
    const life = g.life[r.d.path];
    if (!life) continue; /* (a reminder: told with its bill) */
    if (['paid', 'cancelled', 'refunded'].includes(life.stage)) continue;
    const reminder = life?.steps.filter(x => x.stage === 'reminded').pop();
    const also = reminder ? ` A reminder came too (${reminder.name}).` : '';
    out.push({ id: `due:${r.d.path}:${r.f.due}`, rule: 'due', at: now, files: [file(r.d), ...(reminder ? [{ path: reminder.path, name: reminder.name }] : [])],
      text: (left >= 0 ? `${showMoney(owe)} to ${r.f.parties[0]} is due ${inDays(left)} (${day(r.f.due)}), and I found no receipt for it.`
        : `${showMoney(owe)} to ${r.f.parties[0]} was due ${-left} day${left === -1 ? '' : 's'} ago (${day(r.f.due)}), and I found no receipt for it.`) + also });
  }

  /* a pinned answer whose file changed, was replaced or is gone since you pinned it */
  for (const p of pins()) {
    const w = staleWhy(p, own, g);
    if (!w) continue;
    const said = { changed: `${w.name} changed`, replaced: `${w.name} has a newer version`, gone: `${w.name} is no longer in your folders` }[w.why];
    out.push({ id: `stale:${p.at}:${w.why}`, rule: 'stale', at: now, files: p.cites.filter(c => !c.path.startsWith('pack:')).map(c => ({ path: c.path, name: c.name })),
      text: `Your pinned answer to "${p.q}" may be out of date: ${said} since. I won't use it until you pin it again.` });
  }

  /* a contract or policy that ends, expires or renews in the next 30 days */
  for (const r of rows) {
    if (r.f.kind === 'invoice' || r.f.kind === 'receipt' || r.f.kind === 'quote' || r.f.due === undefined) continue;
    if (r.f.kind !== 'contract' && !/\b(polic(y|ies)|insurance|lease|agreement|contract|warranty|licen[cs]e|subscription|membership)\b/i.test(r.d.name)) continue;
    const left = Math.round((r.f.due - now) / DAY);
    if (left < 0 || left > 30) continue;
    out.push({ id: `ending:${r.d.path}:${r.f.due}`, rule: 'ending', at: now, files: [file(r.d)], text: `${r.d.name} ends ${inDays(left)}, on ${day(r.f.due)}.` });
  }

  /* a new bill from a company, 10% or more above its bill before (same currency) */
  const byParty = new Map<string, typeof money>();
  for (const r of money) if (r.f.kind === 'invoice' && when(r.f) !== undefined) { const k = `${party(r.f)}|${r.f.total!.currency}`; byParty.set(k, [...byParty.get(k) ?? [], r]); }
  for (const list of byParty.values()) {
    if (list.length < 2) continue;
    const s = [...list].sort((a, b) => when(a.f)! - when(b.f)!), last = s[s.length - 1];
    const before = [...s].reverse().find(x => x !== last && !copies(x, last) && when(x.f)! < when(last.f)!);
    if (!before || !fresh(last.d) || before.f.total!.value <= 0) continue;
    const up = Math.round(((last.f.total!.value - before.f.total!.value) / before.f.total!.value) * 100);
    if (up < 10) continue;
    out.push({ id: `rise:${last.d.path}`, rule: 'rise', at: now, files: [file(last.d), file(before.d)],
      text: `${last.f.parties[0]}'s latest bill is ${showMoney(last.f.total!)}, ${up}% more than the one before (${showMoney(before.f.total!)}).` });
  }

  /* a new version of a file you had: from now on Ask answers from the new one, and the old one is kept as the past */
  const byKey = new Map<string, Doc[]>();
  for (const d of own) { const k = versionKey(d.name); if (k.length >= 3 && d.modified) byKey.set(k, [...byKey.get(k) ?? [], d]); }
  for (const list of byKey.values()) {
    if (list.length < 2) continue;
    const s = [...list].sort((a, b) => b.modified! - a.modified!), [newest, older] = s;
    if (!fresh(newest) || newest.modified === older.modified) continue;
    out.push({ id: `newer:${newest.path}:${newest.modified}`, rule: 'newer', at: now, files: [file(newest), file(older)],
      text: `${newest.name} looks like a new version of ${older.name}. I'll answer from the new one.` });
  }

  return out.sort((a, b) => RANK[b.rule] - RANK[a.rule]);
}

// ---- what was said, what you said about it

interface State { said: Note[]; last: number; dull: Partial<Record<Rule, number>>; good: Partial<Record<Rule, number>>; muted: Rule[]; gone: string[] }
const KEY = 'pdfbrick.ask.noticed';
function state(): State {
  try { const s = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<State>; return { said: s.said ?? [], last: s.last ?? 0, dull: s.dull ?? {}, good: s.good ?? {}, muted: s.muted ?? [], gone: s.gone ?? [] }; }
  catch { return { said: [], last: 0, dull: {}, good: {}, muted: [], gone: [] }; }
}
function save(s: State) { try { localStorage.setItem(KEY, JSON.stringify({ ...s, said: s.said.slice(-50), gone: s.gone.slice(-300) })); } catch { /* kept for this session */ } }

/** The notes said so far, newest last (Memory lists them; each can be removed). */
export const noticed = () => state().said;
export const mutedRules = () => state().muted;
/** Removes a note from the list; it is never said again. */
export function forgetNote(id: string) { const s = state(); save({ ...s, said: s.said.filter(n => n.id !== id), gone: [...s.gone, id] }); }
/** "Useful": its kind counts for more from now on. "Not useful": that note never again, and its kind counts for less.
 *  Undo takes either back (a tap by mistake). */
export function rate(id: string, rule: Rule, how: 'useful' | 'dull', undo = false) {
  const s = state(), by = undo ? -1 : 1, part = how === 'useful' ? 'good' : 'dull';
  const n = Math.max(0, (s[part][rule] ?? 0) + by);
  save({ ...s, [part]: { ...s[part], [rule]: n }, gone: how === 'dull' ? (undo ? s.gone.filter(g => g !== id) : [...s.gone, id]) : s.gone });
}
export const notUseful = (id: string, rule: Rule) => rate(id, rule, 'dull');
/** How you have rated each kind so far (Memory shows it, with Reset). */
export const ratings = () => { const s = state(); return (Object.keys(RANK) as Rule[]).map(r => ({ rule: r, good: s.good[r] ?? 0, dull: s.dull[r] ?? 0 })).filter(x => x.good || x.dull); };
/** Forgets your ratings of a kind. */
export function resetRule(rule: Rule) { const s = state(); save({ ...s, good: { ...s.good, [rule]: 0 }, dull: { ...s.dull, [rule]: 0 } }); }
/** "Mute this kind", and back. */
export function mute(rule: Rule, on = true) { const s = state(); save({ ...s, muted: on ? [...new Set([...s.muted, rule])] : s.muted.filter(r => r !== rule) }); }

/** The one note worth saying now, or null: not said before, not removed, its kind not muted, and still worth more than
 *  the times you said its kind was not useful. */
export function pick(docs: Doc[], now = Date.now()): Note | null {
  const s = state(), done = new Set([...s.said.map(n => n.id), ...s.gone]);
  return findNotes(docs, now)
    .filter(n => !done.has(n.id) && !s.muted.includes(n.rule))
    .map(n => ({ n, w: RANK[n.rule] + 0.5 * Math.min(4, s.good[n.rule] ?? 0) - 0.5 * (s.dull[n.rule] ?? 0) }))
    .filter(x => x.w > 0)
    .sort((a, b) => b.w - a.w)[0]?.n ?? null;
}

/** Checks, at most once every 4 hours, and says one note when there is one worth saying. */
export function noticeNow(docs: Doc[], post: (n: Note) => void, now = Date.now()): Note | null {
  const s = state();
  if (now - s.last < EVERY) return null;
  const n = pick(docs, now);
  if (!n) return null;
  save({ ...s, said: [...s.said, n], last: now });
  post(n);
  return n;
}
