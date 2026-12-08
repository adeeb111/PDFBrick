// Workflow Studio's workflows as brick flows, and the folded bricks kept on this computer. Studio, watched folders
// and an exported .brickflow all run the same flow through the same engine.
import { mergeName, type Workflow } from '../workflow/steps';
import { expand, flowFromText, flowToText, plainText, versionOf } from './flowfile';
import { brick, checkParams } from './registry';
import './builders';
import { t } from '../i18n/i18n';
import type { Flow, ModuleSource, Step } from './types';

/** Checked like a flow file: what was saved by another version, or changed by hand, is refused rather than run. */
export function studioFlow(w: Workflow): Flow {
  const steps: Step[] = w.steps.map(s => {
    if (s.module && s.version) return { module: s.module, version: s.version };
    // Merge (1.0's) is Combine into PDF
    if (s.step === 'merge') return { brick: 'combine', params: { into: 'pdf', name: mergeName(s.params), order: 'as-is', marks: !!s.params.marks } };
    const out: Step = { brick: s.step, params: { ...s.params } };
    for (const k of ['only', 'first', 'mode', 'required', 'mustPass'] as const) if (s[k] !== undefined) (out as unknown as Record<string, unknown>)[k] = s[k];
    return out;
  });
  steps.forEach((s, i) => { if ('module' in s) return; const b = brick(s.brick); if (b) s.params = checkParams(b, s.params, t('brick {n}', { n: i + 1 }), true); });
  return { kind: 'brickflow', schema: 1, name: w.name, steps };
}

/** A .brickflow file read back as a workflow for Studio (checked: flowfile.ts refuses anything it does not know). */
export function workflowFrom(text: string, id: string): Workflow {
  const f = flowFromText(text);
  return { id, name: f.name, steps: f.steps.map(s => ('module' in s ? { step: 'module', params: {}, module: s.module, version: s.version } : { step: s.brick, params: s.params, only: s.only, first: s.first, mode: s.mode, required: s.required, mustPass: s.mustPass })) };
}

const KEY = 'pdfbrick.bricks.modules';
export interface Kept { name: string; version: string; text: string; at: number; /** the workflow it was folded from */ from?: string }
const isKept = (m: Kept) => !!m && typeof m.name === 'string' && typeof m.version === 'string' && typeof m.text === 'string';
/** One entry that is damaged does not lose the others. */
export const keptModules = (): Kept[] => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v.filter(isKept) : []; } catch { return []; } };
function keep(k: Kept) {
  /* (a version folded again is the newest one again) */
  const all = keptModules().filter(m => m.name !== k.name || m.version !== k.version);
  try { localStorage.setItem(KEY, JSON.stringify([...all, k])); } catch { throw new Error(t('there is no room left to keep it on this computer')); }
}

/** Folds a workflow into a brick: saved with its version (every version is kept, so flows pinned to an older one
 *  still run). Returns the new version. */
export async function foldModule(w: Workflow, name: string): Promise<Kept> {
  return addModule(flowToText({ ...studioFlow(w), kind: 'brickmodule', name: plainText(name, 80) || t('Workflow') }), w.name);
}

/** Keeps a folded brick's file on this computer (one folded here, or a .brickmodule opened). */
export async function addModule(text: string, from?: string): Promise<Kept> {
  const f = flowFromText(text);
  if (f.kind !== 'brickmodule') throw new Error(t('this is a workflow, not a folded brick'));
  const k: Kept = { name: f.name, version: await versionOf(text), text, at: Date.now(), from };
  expand(f, (n, v) => (n === k.name && v === k.version ? f : moduleSource(n, v))); /* the bricks inside it are here, and it does not contain itself */
  keep(k);
  return k;
}

/** The folded bricks a workflow uses, and the ones inside those. */
export function modulesOf(w: Workflow): Kept[] {
  const all = keptModules(), out = new Set<Kept>();
  const add = (steps: { module?: string; version?: string }[]) => { for (const s of steps) { const m = s.module ? all.find(x => x.name === s.module && x.version === s.version) : undefined; if (m && !out.has(m)) { out.add(m); add(flowFromText(m.text).steps as { module?: string }[]); } } };
  add(w.steps);
  return [...out];
}

/** The newest version of each folded brick, for the Add list. */
export const latestModules = () => {
  const by = new Map<string, Kept>();
  for (const m of keptModules()) if (!by.has(m.name) || by.get(m.name)!.at < m.at) by.set(m.name, m);
  return [...by.values()];
};

export const moduleSource: ModuleSource = (name, version) => {
  const m = keptModules().find(x => x.name === name && x.version === version);
  return m ? flowFromText(m.text) : undefined;
};
