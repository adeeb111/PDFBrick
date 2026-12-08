// Bricks (automation engine, 1.1): a flow is a vertical stack of bricks run over a basket of items. Each brick does
// its part on the items it understands and passes the rest through. Nothing here touches a file on disk: reading and
// writing go through safe.ts, so the same engine runs in Studio, the command line and the tray runner.

export type Kind = 'pdf' | 'image' | 'word' | 'sheet' | 'slides' | 'text' | 'html' | 'other';
export const KINDS: Kind[] = ['pdf', 'image', 'word', 'sheet', 'slides', 'text', 'html', 'other'];
export type Params = Record<string, string | number | boolean>;

/** Where an item came from: kept from day one so any output can be traced back to its file, page or cell. */
export interface Source { file: string; page?: number; sheet?: string; cell?: string }

/** One thing in the basket. Its bytes are read only when a brick needs them (1,000 files are not held in memory). */
export interface Item {
  id: string;
  name: string;
  kind: Kind;
  size: number;
  read(): Promise<Uint8Array>;
  sources: Source[];
  /** What was lost on the way, in plain words ("text boxes in report.docx"). */
  losses: string[];
  /** A finished result kept aside: written out, but no later brick takes it (Combine into with "keep the files"). */
  final?: boolean;
}

/** How well a file can be read: fully, best effort (with what is lost), or not at all. */
export type Mark = 'full' | 'partial' | 'none';

/** One brick in a flow, as the .brickflow file stores it. */
export interface BrickStep {
  brick: string;
  params: Params;
  /** Narrow the brick to these kinds ("only images"). */
  only?: Kind[];
  /** At most this many items, after the fixed order (first N files). */
  first?: number;
  /** Per file or once on the whole basket, for bricks that can do both. */
  mode?: 'each' | 'all';
  /** Stop the run if this brick finds nothing to work on. */
  required?: boolean;
  /** Stop the run if this brick fails (validation bricks). */
  mustPass?: boolean;
}
/** A folded brick used in a flow: pinned to the exact version it was built with. */
export interface ModuleStep { module: string; version: string }
export type Step = BrickStep | ModuleStep;
export const isModule = (s: Step): s is ModuleStep => 'module' in s;

export interface Flow { kind: 'brickflow' | 'brickmodule'; schema: number; name: string; steps: Step[] }

/** Folded bricks by name and version (sha-256 of the module file), supplied by the app or a flow package. */
export type ModuleSource = (name: string, version: string) => Flow | undefined;

/** Ends a run. byYou: by the Stop button, so what is not done is simply run later. */
export class StopRun extends Error { constructor(m: string, readonly brick?: number, readonly byYou?: boolean) { super(m); } }
