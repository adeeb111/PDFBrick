// TopoDraw page model, ported from Topogram's TopoDraw (data model in the TopoDraw feature spec).
// The JSON shape matches TopoDraw's ED.dg page so drawings can move between the two apps.
// Units are PDF points of the displayed page, origin top left.

export type Shape = 'box' | 'circle' | 'router' | 'server' | 'switch' | 'cloud' | 'stamp';
export interface Port { u: number; v: number }           // spot on a box edge, -1..1 across and down

export interface DBox {
  id: string; text: string; shape: Shape;
  x: number; y: number; w: number; h: number;              // centre and size
  color?: string; fill?: string; fs?: number;
  b?: boolean; i?: boolean;
  props?: Record<string, string>;                          // object fields: interfaces, addresses, part numbers…
  lock?: boolean; layer?: 'drawing' | 'notes';
}
export interface DText { id: string; text: string; x: number; y: number; size?: number; color?: string; b?: boolean; mono?: boolean; layer?: 'drawing' | 'notes' }
export interface DNote { id: string; text: string; x: number; y: number }
export interface DLink {
  id: string; a: string; b: string; label?: string; color?: string; width?: number;
  dash?: '' | 'dash' | 'dot'; arrow?: '' | 'to' | 'from' | 'both'; curve?: '' | 'elbow';
  em?: number;                                             // right-angle middle shift
  ja?: Port; jb?: Port;
}
export interface DInk {
  id: string; col: string; kind: 'pen' | 'marker' | 'hl' | 'arrow';
  pts: [number, number, number][];                         // x, y, width
  layer?: 'drawing' | 'notes';
}
export interface DPage { boxes: DBox[]; texts: DText[]; notes: DNote[]; links: DLink[]; ink: DInk[] }

export const emptyPage = (): DPage => ({ boxes: [], texts: [], notes: [], links: [], ink: [] });

let seq = 0;
export const uid = (prefix: 'DB:' | 'DT:' | 'DN:' | 'DL:' | 'K:') => `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}`;

export interface BB { left: number; right: number; top: number; bottom: number }
export const bbOf = (b: DBox): BB => ({ left: b.x - b.w / 2, right: b.x + b.w / 2, top: b.y - b.h / 2, bottom: b.y + b.h / 2 });

export function isEmpty(p: DPage) {
  return !p.boxes.length && !p.texts.length && !p.notes.length && !p.links.length && !p.ink.length;
}

/** Light validation of JSON read from a file, so a damaged drawing cannot break the editor. */
export function sanitizePage(raw: unknown): DPage {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const arr = <T>(k: string, ok: (x: Record<string, unknown>) => boolean) =>
    (Array.isArray(r[k]) ? (r[k] as unknown[]) : []).filter((x): x is T => !!x && typeof x === 'object' && ok(x as Record<string, unknown>)) as T[];
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  const str = (v: unknown) => typeof v === 'string';
  const boxes = arr<DBox>('boxes', x => str(x.id) && num(x.x) && num(x.y) && num(x.w) && num(x.h));
  const ids = new Set(boxes.map(b => b.id));
  return {
    boxes: boxes.map(b => ({ ...b, text: String(b.text ?? ''), shape: (b.shape || 'box') as Shape })),
    texts: arr<DText>('texts', x => str(x.id) && num(x.x) && num(x.y)).map(t => ({ ...t, text: String(t.text ?? '') })),
    notes: arr<DNote>('notes', x => str(x.id) && num(x.x) && num(x.y)).map(n => ({ ...n, text: String(n.text ?? '') })),
    links: arr<DLink>('links', x => str(x.id) && ids.has(x.a as string) && ids.has(x.b as string)),
    ink: arr<DInk>('ink', x => str(x.id) && Array.isArray(x.pts)).map(k => ({ ...k, pts: k.pts.filter(p => Array.isArray(p) && p.length >= 2 && p.every(Number.isFinite)).map(p => [p[0], p[1], p[2] ?? 2] as [number, number, number]) })),
  };
}
