// The bricks a flow can stack. Workflow Studio's PDF steps are bricks as they are (per file, PDFs only); bricks that
// read and build other kinds of file are added beside them (builders.ts).
import { SECRET, STEPS, type StepDef } from '../workflow/steps';
import type { Field } from '../app/form';
import type { Renderer } from '../engine/pdfium';
import { t } from '../i18n/i18n';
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
  /** Asked by a brick between files and pages: throws when Stop was pressed or the run is over its time (set by the
   *  runner for each run of a brick). */
  check?(): void;
}

export interface Brick {
  id: string;
  label: string;
  /** The kinds it works on; everything else passes through untouched. */
  takes: Kind[];
  /** On each file, or once on the whole basket. */
  mode: 'each' | 'all';
  defaults: Params;
  fields(p: Params): Field[];
  /** Runs on the items it took and returns what replaces them. */
  run(items: Item[], p: Params, c: BrickCtx): Promise<Item[]>;
  /** Its settings cannot come from a file (a password): a flow file using it is refused. */
  sessionOnly?: boolean;
  /** A person chooses files in its settings: a model that writes flows is not offered it. */
  byHand?: boolean;
  /** What comes out, for the dry run: the same kinds (default) or one kind. */
  gives?: (p: Params) => Kind;
}

const byId = new Map<string, Brick>();
export const register = (b: Brick) => {
  if (byId.has(b.id) && !import.meta.hot) throw new Error(`two bricks are called ${b.id}`);
  byId.set(b.id, b);
};
export const brick = (id: string) => byId.get(id);
export const bricks = () => [...byId.values()];

/** A PDF step as a brick: each PDF in, the same PDF changed out, its sources and losses kept. */
function fromStep(s: StepDef): Brick {
  return {
    id: s.id, label: s.label, takes: ['pdf'], mode: 'each', defaults: s.defaults, fields: s.fields, sessionOnly: SECRET.has(s.id), byHand: s.id === 'cert-lock',
    async run(items, p, c) {
      const out: Item[] = [];
      for (const it of items) {
        const bytes = await s.run!(await it.read(), p, { renderer: c.renderer!, name: it.name, log: c.log, flowId: c.flowId, check: c.check });
        out.push({ ...it, id: c.id(), size: bytes.length, read: async () => bytes });
      }
      return out;
    },
  };
}
for (const s of STEPS) if (s.run) register(fromStep(s));

/** Settings from a file, checked the way the brick's own window would: a choice from its list, a number in range.
 *  `loose`: a setting an earlier version had is left out, not refused (workflows kept on this computer). */
export function checkParams(b: Brick, raw: unknown, where: string, loose = false): Params {
  const p: Params = { ...b.defaults };
  if (raw !== undefined && (!raw || typeof raw !== 'object' || Array.isArray(raw))) throw new Error(t('{where}: its settings are not a list of settings', { where }));
  if (raw) for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    /* (a second language of OCR is a field, not a default) */
    const known = Object.hasOwn(b.defaults, k) || b.fields(b.defaults).some(fd => 'id' in fd && fd.id === k && fd.id !== 'pw');
    if (!known && loose) continue;
    if (!known) throw new Error(t('{where}: "{setting}" is not a setting of {brick}', { where, setting: k.slice(0, 40), brick: t(b.label) }));
    if (typeof v === 'string' ? v.length <= (k === 'certs' ? 400_000 : 2000) : typeof v === 'number' ? Number.isFinite(v) : typeof v === 'boolean') p[k] = v as string | number | boolean;
    else throw new Error(t('{where}: {setting} has a value {brick} cannot use', { where, setting: k, brick: t(b.label) }));
  }
  for (const fd of b.fields(p)) {
    if (!('id' in fd) || !(fd.id in p)) continue;
    const v = p[fd.id], bad = (what: string) => new Error(t('{where} ({brick}): {setting} cannot be {value}; {what}', { where, brick: t(b.label), setting: t(fd.label), value: JSON.stringify(v), what }));
    if (fd.k === 'select' && !fd.options.some(([o]) => o === String(v))) throw bad(t('choose {list}', { list: fd.options.map(([o]) => o).join(', ') }));
    if ((fd.k === 'number' || fd.k === 'range') && (typeof v !== 'number' || (fd.min !== undefined && v < fd.min) || (fd.max !== undefined && v > fd.max))) throw bad(t('it is out of range'));
    if (fd.k === 'color' && !/^#[0-9a-f]{6}$/i.test(String(v))) throw bad(t('it is a colour like #E5484D'));
    if (fd.k === 'check' && typeof v !== 'boolean') throw bad(t('it is true or false'));
    /* a setting typed in one line has no line ends or control characters in it, here either */
    if (fd.k === 'text' && (typeof v !== 'string' || /[\x00-\x08\x0a-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(v))) throw bad(t('it is one line of text'));
  }
  return p;
}
