// The bricks a flow can stack. Workflow Studio's PDF steps are bricks as they are (per file, PDFs only); bricks that
// read and build other kinds of file are added beside them (builders.ts).
import { STEPS, type StepDef } from '../workflow/steps';
import type { Field } from '../app/form';
import type { Renderer } from '../engine/pdfium';
import type { Item, Kind, Params } from './types';

export interface BrickCtx {
  log(s: string): void;
  renderer?: Renderer;
  flowId?: string;
  /** Set by the Stop button: the run ends after the current item, leaving originals and committed outputs as they are. */
  stop: { now: boolean };
  /** A new item id. */
  id(): string;
  /** A brick working on many files at once sets one aside that it cannot use: it goes to Review with the reason, and
   *  the brick carries on with the others (set by the runner for each run of a brick). */
  reject?(it: Item, why: string): void;
}

export interface Brick {
  id: string;
  label: string;
  /** The kinds it works on; everything else passes through untouched. */
  takes: Kind[];
  /** Per file, once on the whole basket, or either (a switch on the brick). */
  mode: 'each' | 'all' | 'both';
  defaults: Params;
  fields(p: Params): Field[];
  /** Runs on the items it took and returns what replaces them. */
  run(items: Item[], p: Params, c: BrickCtx): Promise<Item[]>;
  /** Its settings cannot come from a file (a password): a flow file using it is refused. */
  sessionOnly?: boolean;
  /** What comes out, for the dry run: the same kinds (default) or one kind. */
  gives?: (p: Params) => Kind;
}

const byId = new Map<string, Brick>();
export const register = (b: Brick) => { byId.set(b.id, b); };
export const brick = (id: string) => byId.get(id);
export const bricks = () => [...byId.values()];

/** A PDF step as a brick: each PDF in, the same PDF changed out, its sources and losses kept. */
function fromStep(s: StepDef): Brick {
  return {
    id: s.id, label: s.label, takes: ['pdf'], mode: 'each', defaults: s.defaults, fields: s.fields, sessionOnly: s.id === 'protect',
    async run(items, p, c) {
      const out: Item[] = [];
      for (const it of items) {
        const bytes = await s.run!(await it.read(), p, { renderer: c.renderer!, name: it.name, log: c.log, flowId: c.flowId });
        out.push({ ...it, id: c.id(), size: bytes.length, read: async () => bytes });
      }
      return out;
    },
  };
}
for (const s of STEPS) if (s.run) register(fromStep(s));

/** Settings from a file, checked the way the brick's own window would: a choice from its list, a number in range. */
export function checkParams(b: Brick, raw: unknown, where: string): Params {
  const p: Params = { ...b.defaults };
  if (raw && typeof raw === 'object') for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!(k in b.defaults)) throw new Error(`${where}: "${k.slice(0, 40)}" is not a setting of ${b.label}`);
    if (typeof v === 'string' ? v.length <= 2000 : typeof v === 'number' ? Number.isFinite(v) : typeof v === 'boolean') p[k] = v as string | number | boolean;
    else throw new Error(`${where}: ${k} has a value ${b.label} cannot use`);
  }
  for (const fd of b.fields(p)) {
    if (!('id' in fd) || !(fd.id in p)) continue;
    const v = p[fd.id], bad = (what: string) => new Error(`${where} (${b.label}): ${fd.label} cannot be ${JSON.stringify(v)}; ${what}`);
    if (fd.k === 'select' && !fd.options.some(([o]) => o === String(v))) throw bad(`choose ${fd.options.map(([o]) => o).join(', ')}`);
    if ((fd.k === 'number' || fd.k === 'range') && (typeof v !== 'number' || (fd.min !== undefined && v < fd.min) || (fd.max !== undefined && v > fd.max))) throw bad('it is out of range');
    if (fd.k === 'color' && !/^#[0-9a-f]{6}$/i.test(String(v))) throw bad('it is a colour like #E5484D');
    if (fd.k === 'check' && typeof v !== 'boolean') throw bad('it is true or false');
  }
  return p;
}
