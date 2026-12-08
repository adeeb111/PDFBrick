// Workflow Studio's workflows as brick flows, and the folded bricks kept on this computer. Studio, watched folders
// and an exported .brickflow all run the same flow through the same engine.
import { mergeName, type Workflow } from '../workflow/steps';
import { flowFromText, flowToText, versionOf } from './flowfile';
import type { Flow, ModuleSource, Step } from './types';

export function studioFlow(w: Workflow): Flow {
  const steps: Step[] = w.steps.map(s => {
    if (s.module && s.version) return { module: s.module, version: s.version };
    // Merge (1.0's) is Combine into PDF
    if (s.step === 'merge') return { brick: 'combine', params: { into: 'pdf', name: mergeName(s.params), order: 'name', marks: !!s.params.marks } };
    const out: Step = { brick: s.step, params: { ...s.params } };
    for (const k of ['only', 'first', 'mode', 'required', 'mustPass'] as const) if (s[k] !== undefined) (out as unknown as Record<string, unknown>)[k] = s[k];
    return out;
  });
  return { kind: 'brickflow', schema: 1, name: w.name, steps };
}

/** A .brickflow file read back as a workflow for Studio (checked: flowfile.ts refuses anything it does not know). */
export function workflowFrom(text: string, id: string): Workflow {
  const f = flowFromText(text);
  return { id, name: f.name, steps: f.steps.map(s => ('module' in s ? { step: 'module', params: {}, module: s.module, version: s.version } : { step: s.brick, params: s.params, only: s.only, first: s.first, mode: s.mode, required: s.required, mustPass: s.mustPass })) };
}

const KEY = 'pdfbrick.bricks.modules';
export interface Kept { name: string; version: string; text: string; at: number }
export const keptModules = (): Kept[] => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

/** Folds a workflow into a brick: saved with its version (every version is kept, so flows pinned to an older one
 *  still run). Returns the new version. */
export async function foldModule(w: Workflow, name: string): Promise<Kept> {
  const flow = { ...studioFlow(w), kind: 'brickmodule' as const, name };
  const text = flowToText(flow), version = await versionOf(text);
  const all = keptModules();
  const k = { name, version, text, at: Date.now() };
  if (!all.some(m => m.name === name && m.version === version)) localStorage.setItem(KEY, JSON.stringify([...all, k]));
  return k;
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
