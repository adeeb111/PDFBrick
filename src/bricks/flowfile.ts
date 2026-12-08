// The .brickflow and .brickmodule files. A file read back is checked word by word: every key must be one this
// version knows, every brick one of PDFBrick's own, every setting one its window offers. A file never carries
// folders, paths, passwords or code; the folders a flow works on are picked by the person on its first run.
import { KINDS, isModule, type Flow, type Kind, type ModuleSource, type Step } from './types';
import { brick, checkParams } from './registry';

export const SCHEMA = 1;
export const MAX_STEPS = 100, MAX_DEPTH = 4, MAX_EXPANDED = 300;
export const EXT = { flow: '.brickflow', module: '.brickmodule' } as const;

const TOP = new Set(['pdfbrick', 'schema', 'name', 'steps']);
const STEP = new Set(['brick', 'params', 'only', 'first', 'mode', 'required', 'mustPass']);
const MOD = new Set(['module', 'version']);

function onlyKeys(o: object, allowed: Set<string>, where: string) {
  for (const k of Object.keys(o)) if (!allowed.has(k)) throw new Error(`${where}: "${k.slice(0, 40)}" is not part of a PDFBrick flow`);
}

export function flowToText(f: Flow): string {
  return JSON.stringify({ pdfbrick: f.kind, schema: SCHEMA, name: f.name, steps: f.steps }, null, 2) + '\n';
}

/** A flow or folded-brick file as a flow; throws with a plain reason when it is not one PDFBrick can run. */
export function flowFromText(text: string): Flow {
  if (text.length > 2_000_000) throw new Error('the file is too large to be a flow');
  let o: unknown;
  try { o = JSON.parse(text); } catch { throw new Error('not a flow file (it is not JSON)'); }
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('not a PDFBrick flow file');
  const x = o as Record<string, unknown>;
  if (x.pdfbrick !== 'brickflow' && x.pdfbrick !== 'brickmodule') throw new Error('not a PDFBrick flow file');
  onlyKeys(x, TOP, 'the file');
  if (typeof x.schema !== 'number' || !Number.isInteger(x.schema) || x.schema < 1) throw new Error('the file has no schema version');
  if (x.schema > SCHEMA) throw new Error('this flow was made by a newer PDFBrick: update PDFBrick to run it');
  if (!Array.isArray(x.steps) || !x.steps.length) throw new Error('the flow has no bricks');
  if (x.steps.length > MAX_STEPS) throw new Error(`a flow has at most ${MAX_STEPS} bricks`);
  const steps: Step[] = x.steps.map((s: unknown, i: number) => {
    const where = `brick ${i + 1}`;
    if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error(`${where} is not a brick`);
    const st = s as Record<string, unknown>;
    if ('module' in st) {
      onlyKeys(st, MOD, where);
      if (typeof st.module !== 'string' || !st.module.trim() || st.module.length > 120) throw new Error(`${where}: the folded brick has no name`);
      if (typeof st.version !== 'string' || !/^[0-9a-f]{64}$/.test(st.version)) throw new Error(`${where}: the folded brick "${st.module}" is not pinned to a version`);
      return { module: st.module, version: st.version };
    }
    onlyKeys(st, STEP, where);
    const b = typeof st.brick === 'string' ? brick(st.brick) : undefined;
    if (!b) throw new Error(`${where} is not a PDFBrick brick (${String(st.brick).slice(0, 40)})`);
    if (b.sessionOnly) throw new Error(`${where} (${b.label}) cannot run from a flow file: its password is never saved`);
    const out: Step = { brick: b.id, params: checkParams(b, st.params, where) };
    if (st.only !== undefined) {
      if (!Array.isArray(st.only) || !st.only.every(k => KINDS.includes(k as Kind))) throw new Error(`${where}: "only" lists kinds of file (${KINDS.join(', ')})`);
      out.only = st.only as Kind[];
    }
    if (st.first !== undefined) {
      if (typeof st.first !== 'number' || !Number.isInteger(st.first) || st.first < 1 || st.first > 100_000) throw new Error(`${where}: "first" is a whole number of files`);
      out.first = st.first;
    }
    if (st.mode !== undefined) {
      if (b.mode !== 'both' || (st.mode !== 'each' && st.mode !== 'all')) throw new Error(`${where}: ${b.label} cannot switch between each file and all files`);
      out.mode = st.mode;
    }
    for (const k of ['required', 'mustPass'] as const) if (st[k] !== undefined) {
      if (typeof st[k] !== 'boolean') throw new Error(`${where}: ${k} is true or false`);
      out[k] = st[k] as boolean;
    }
    return out;
  });
  const name = typeof x.name === 'string' && x.name.trim() ? x.name.trim().slice(0, 120) : 'Flow';
  return { kind: x.pdfbrick, schema: x.schema, name, steps };
}

/** sha-256 of a folded brick's file: the version a flow pins. */
export async function versionOf(text: string): Promise<string> {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** The flow with every folded brick opened up, checked for loops, depth and size. */
export function expand(f: Flow, modules: ModuleSource): { steps: Exclude<Step, { module: string }>[]; from: string[] } {
  const steps: Exclude<Step, { module: string }>[] = [], from: string[] = [];
  const walk = (fl: Flow, chain: string[]) => {
    if (chain.length > MAX_DEPTH) throw new Error(`folded bricks go more than ${MAX_DEPTH} deep (${chain.join(' > ')})`);
    for (const s of fl.steps) {
      if (isModule(s)) {
        const key = `${s.module}@${s.version}`;
        if (chain.includes(key) || chain.some(c => c.startsWith(`${s.module}@`))) throw new Error(`the folded brick "${s.module}" contains itself`);
        const m = modules(s.module, s.version);
        if (!m) throw new Error(`the folded brick "${s.module}" (the version this flow was built with) is not on this PC`);
        walk(m, [...chain, key]);
      } else {
        steps.push(s); from.push(chain.map(c => c.split('@')[0]).join(' > '));
        if (steps.length > MAX_EXPANDED) throw new Error(`the flow opens up to more than ${MAX_EXPANDED} bricks`);
      }
    }
  };
  walk(f, []);
  return { steps, from };
}
