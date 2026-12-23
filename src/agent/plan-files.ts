// Which files a plan is for, and whether a request goes on from the plan before it. The files open in the app count as
// much as indexed ones: "compress this file" is the file on screen, "merge these two files" the ones open. A plan before
// is added to only while it is the last thing said, not yet run, not old, and no other files came: a step left over from
// another request (Keep pages) would change files it was never meant for.
import type { Cite, Msg, Reply } from './chat';
import type { WorkStep } from '../workflow/steps';
import { TAB, tabOf } from './open-tabs';

type Plan = Extract<Reply, { kind: 'plan' }>;
/** A file open in a tab, by the name shown for it. */
export interface OpenFile { id: string; name: string }

/** How long a plan can still be added to. */
const FRESH = 10 * 60_000;

/** The plan a new message may go on from, or null. `msgs`: the chat, the new message last. */
export function planBefore(msgs: Msg[], o: { now: number; /** files came with the new message */ newFiles: boolean; open: OpenFile[]; front: string | null }): { id: string; plan: Plan } | null {
  if (o.newFiles) return null;
  const m = msgs.slice(0, -1).at(-1), r = m?.reply;
  if (!m || m.who !== 'pb' || m.ran || o.now - m.at > FRESH) return null;
  const at = r?.kind === 'multi' ? r.parts.findIndex(x => x.reply.kind === 'plan') : -1;
  const plan = r?.kind === 'plan' ? r : r?.kind === 'multi' ? r.parts[at]?.reply : undefined;
  if (plan?.kind !== 'plan' || !plan.steps.length) return null;
  /* it was for files open here: another one is in front now, or one of them is closed */
  const inTabs = plan.files.filter(f => tabOf(f.path)), tabs = inTabs.map(f => tabOf(f.path)!);
  if (inTabs.some(x => !o.open.some(f => f.id === tabOf(x.path) && f.name === x.name)) || (tabs.length === 1 && o.front !== null && tabs[0] !== o.front && o.open.length > 1)) return null;
  return { id: r!.kind === 'multi' ? `${m.id}#${at}` : m.id, plan };
}

/** The steps of a plan that the request itself did not ask for (from the plan before, or a flow run earlier). */
export const notAsked = (steps: WorkStep[], own: WorkStep[]): WorkStep[] => steps.filter(s => !own.some(x => x.step === s.step));

const plain = (s: string) => ` ${s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
const stem = (n: string) => plain(n.replace(/\.[a-z0-9]{1,6}$/i, ''));
const KIND = '(?:files?|pdfs?|documents?|docs?|invoices?|receipts?|contracts?|leases?|scans?|photos?|pictures?|images?|reports?|statements?|letters?|spreadsheets?|sheets?|slides?|decks?|bills?|forms?)';

/** The open files named in a request: all the words of the name are in it ("the lease and the amendment"). */
export function namedOpen(text: string, open: OpenFile[]): OpenFile[] {
  const t = plain(text), whole = open.filter(f => stem(f.name).trim() && t.includes(stem(f.name)));
  /* "lease 2026" is that file, not also the one called "lease" */
  return whole.filter(f => !whole.some(g => g !== f && stem(g.name) !== stem(f.name) && stem(g.name).includes(stem(f.name)) && !plain(t.replace(stem(g.name), ' ')).includes(stem(f.name))));
}

/** True when a request names an open file the plan before was not for ("also number the lease"). */
export const namesAnother = (text: string, was: Plan, open: OpenFile[]): boolean => namedOpen(text, open).some(f => !was.files.some(x => x.name === f.name));

/** True when a request names files by something else than being open ("the March invoices", "everything from Northwind"). */
export function namesOthers(text: string): boolean {
  const t = text.toLowerCase().replace(/["“][^"”]*["”]/g, ' ');
  const m = new RegExp(`\\b(?:the|my|our|all|every|each|any)\\s+((?:[\\p{L}\\p{N}'’&-]+\\s+){1,4}?)${KIND}\\b`, 'u').exec(t);
  const words = (m?.[1] ?? '').split(/\s+/).filter(w => w && !/^(?:the|of|my|our|these|those|this|open|opened|current|whole|entire|two|three|four|five|both|all|other|pdf|word|excel|to|into|one|single|a|an|on|in)$/.test(w));
  if (m && words.length) return true;
  return new RegExp(`\\b(?:${KIND}|everything|anything|ones)\\s+(?:from|by|about|named|called|dated|over|under|since|before|after)\\s+(?!this\\b|here\\b)\\p{L}`, 'u').test(t);
}

/** The open files a request with no other files is for: those it names, else all of them ("these files", "merge
 *  them"), else the one in front. Empty when it names others, or when which one is meant cannot be known. */
export function openFor(text: string, open: OpenFile[], front: string | null, /** the plan puts files together */ joins = false): OpenFile[] {
  if (!open.length) return [];
  const named = namedOpen(text, open);
  if (named.length) return named;
  if (namesOthers(text)) return [];
  const t = text.toLowerCase(), one = open.find(f => f.id === front);
  const many = new RegExp(`\\b(?:these|those|both|all|the\\s+(?:two|three|four|five|\\d+))\\s+(?:of\\s+)?(?:the\\s+|my\\s+)?(?:open\\s+)?(?:two\\s+|three\\s+|four\\s+|five\\s+|\\d+\\s+)?(?:files|pdfs|documents|docs|tabs)\\b|\\b(?:these|both|all)\\s+(?:of\\s+them|together|into|in\\s+one)\\b|\\bopen\\s+(?:files|pdfs|documents|tabs)\\b`).test(t);
  const single = new RegExp(`\\b(?:this|the\\s+(?:open|current))\\s+(?:\\p{L}+\\s+)?${KIND}\\b|\\b(?:this|it)\\b`, 'u').test(t);
  if (many || (joins && !single)) return open;
  /* (none in front: the start page is shown, and only one open file can be meant) */
  return one ? [one] : open.length === 1 ? open : [];
}

export const openCite = (f: OpenFile): Cite => ({ path: TAB + f.id, name: f.name, where: 'File name' });
/** The engine's lines for a plan with no files: not said once the files are known. */
export const asksWhich = (q: string) => q.startsWith('Which files?') || q.startsWith('No file in your indexed folders fits that.');
