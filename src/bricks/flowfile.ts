// The .brickflow and .brickmodule files. A file read back is checked word by word: every key must be one this
// version knows, every brick one of PDFBrick's own, every setting one its window offers. A file never carries
// folders, paths, passwords or code; the folders a flow works on are picked by the person on its first run.
import { KINDS, isModule, type Flow, type Kind, type ModuleSource, type Step } from './types';
import { brick, checkParams } from './registry';
import { sha256 } from './sha256';
import { t } from '../i18n/i18n';

export const SCHEMA = 1;
export const MAX_STEPS = 100, MAX_DEPTH = 4, MAX_EXPANDED = 300;
export const EXT = { flow: '.brickflow', module: '.brickmodule' } as const;

const TOP = new Set(['pdfbrick', 'schema', 'name', 'steps']);
const STEP = new Set(['brick', 'params', 'only', 'first', 'mode', 'required', 'mustPass']);
const MOD = new Set(['module', 'version']);

function onlyKeys(o: object, allowed: Set<string>, where: string) {
  for (const k of Object.keys(o)) if (!allowed.has(k)) throw new Error(t('{where}: "{key}" is not part of a PDFBrick flow', { where, key: k.slice(0, 40) }));
}

/** A name as one line of plain text: no line ends, control or direction signs. */
export const plainText = (s: string, max = 120) => s.replace(/[\x00-\x1f\x7f-\x9f\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').trim().slice(0, max);

export function flowToText(f: Flow): string {
  return JSON.stringify({ pdfbrick: f.kind, schema: SCHEMA, name: f.name, steps: f.steps }, null, 2) + '\n';
}

/** A flow or folded-brick file as a flow; throws with a plain reason when it is not one PDFBrick can run. */
export function flowFromText(text: string): Flow {
  if (text.length > 2_000_000) throw new Error(t('the file is too large to be a flow'));
  let o: unknown;
  try { o = JSON.parse(text); } catch { throw new Error(t('not a flow file (it is not JSON)')); }
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error(t('not a PDFBrick flow file'));
  const x = o as Record<string, unknown>;
  if (x.pdfbrick !== 'brickflow' && x.pdfbrick !== 'brickmodule') throw new Error(t('not a PDFBrick flow file'));
  onlyKeys(x, TOP, t('the file'));
  if (typeof x.schema !== 'number' || !Number.isInteger(x.schema) || x.schema < 1) throw new Error(t('the file has no schema version'));
  if (x.schema > SCHEMA) throw new Error(t('this flow was made by a newer PDFBrick: update PDFBrick to run it'));
  if (!Array.isArray(x.steps) || !x.steps.length) throw new Error(t('the flow has no bricks'));
  if (x.steps.length > MAX_STEPS) throw new Error(t('a flow has at most {n} bricks', { n: MAX_STEPS }));
  const steps: Step[] = x.steps.map((s: unknown, i: number) => {
    const where = t('brick {n}', { n: i + 1 });
    if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error(t('{where} is not a brick', { where }));
    const st = s as Record<string, unknown>;
    if ('module' in st) {
      onlyKeys(st, MOD, where);
      if (typeof st.module !== 'string' || !st.module.trim() || st.module.length > 120) throw new Error(t('{where}: the folded brick has no name', { where }));
      if (typeof st.version !== 'string' || !/^[0-9a-f]{64}$/.test(st.version)) throw new Error(t('{where}: the folded brick "{name}" is not pinned to a version', { where, name: st.module }));
      return { module: st.module, version: st.version };
    }
    onlyKeys(st, STEP, where);
    const b = typeof st.brick === 'string' ? brick(st.brick) : undefined;
    if (!b) throw new Error(t('{where} is not a PDFBrick brick ({name})', { where, name: String(st.brick).slice(0, 40) }));
    if (b.sessionOnly) throw new Error(t('{where} ({brick}) cannot run from a flow file: its password is never saved', { where, brick: t(b.label) }));
    const out: Step = { brick: b.id, params: checkParams(b, st.params, where) };
    if (st.only !== undefined) {
      if (!Array.isArray(st.only) || !st.only.length || !st.only.every(k => KINDS.includes(k as Kind))) throw new Error(t('{where}: "only" lists kinds of file ({list})', { where, list: KINDS.join(', ') }));
      out.only = [...new Set(st.only as Kind[])];
    }
    if (st.first !== undefined) {
      if (typeof st.first !== 'number' || !Number.isInteger(st.first) || st.first < 1 || st.first > 100_000) throw new Error(t('{where}: "first" is a whole number of files', { where }));
      out.first = st.first;
    }
    if (st.mode !== undefined) {
      if (b.mode !== 'both' || (st.mode !== 'each' && st.mode !== 'all')) throw new Error(t('{where}: {brick} cannot switch between each file and all files', { where, brick: t(b.label) }));
      out.mode = st.mode;
    }
    for (const k of ['required', 'mustPass'] as const) if (st[k] !== undefined) {
      if (typeof st[k] !== 'boolean') throw new Error(t('{where}: {setting} is true or false', { where, setting: k }));
      out[k] = st[k] as boolean;
    }
    return out;
  });
  if (x.name !== undefined && typeof x.name !== 'string') throw new Error(t('the flow\'s name is not text'));
  const name = plainText(x.name ?? '') || 'Flow';
  return { kind: x.pdfbrick, schema: x.schema, name, steps };
}

/** sha-256 of a folded brick's file: the version a flow pins. */
export async function versionOf(text: string): Promise<string> {
  return sha256(new TextEncoder().encode(text));
}

const names = (chain: string[]) => chain.map(c => c.slice(0, c.lastIndexOf('@'))).join(' > ');
/** The flow with every folded brick opened up, checked for loops, depth and size. */
export function expand(f: Flow, modules: ModuleSource): { steps: Exclude<Step, { module: string }>[]; from: string[] } {
  const steps: Exclude<Step, { module: string }>[] = [], from: string[] = [];
  const walk = (fl: Flow, chain: string[]) => {
    if (chain.length > MAX_DEPTH) throw new Error(t('folded bricks go more than {n} deep ({list})', { n: MAX_DEPTH, list: names(chain) }));
    for (const s of fl.steps) {
      if (isModule(s)) {
        const key = `${s.module}@${s.version}`;
        /* an older version of a brick inside a newer one of the same name is fine: it is not the same brick */
        if (chain.includes(key)) throw new Error(t('the folded brick "{name}" contains itself', { name: s.module }));
        const m = modules(s.module, s.version);
        if (!m) throw new Error(t('the folded brick "{name}" (the version this flow was built with) is not on this PC', { name: s.module }));
        walk(m, [...chain, key]);
      } else {
        steps.push(s); from.push(names(chain));
        if (steps.length > MAX_EXPANDED) throw new Error(t('the flow opens up to more than {n} bricks', { n: MAX_EXPANDED }));
      }
    }
  };
  walk(f, []);
  return { steps, from };
}
