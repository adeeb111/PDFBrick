// Views (AdeeboMeter's view selection, Adeeb 2026-11-28): one switch at the top changes PDFBrick for the work you do -
// which packs are on, which start tiles show and in what order, and the order of the workspace tabs. The start screen
// shows a view's `first` tiles; the rest wait under More, one click away, so nothing is ever out of reach. Each view keeps your own changes: turn a pack on in the Network
// engineer view, switch to Office and back, and it is as you left it.
import type { Prefs } from './settings';
import { t } from '../i18n/i18n';

export type PackKey = 'packNetwork' | 'packDev' | 'packOffice' | 'packFinance' | 'packMaps' | 'packResearch' | 'packMedia';
export const PACK_KEYS: PackKey[] = ['packNetwork', 'packDev', 'packOffice', 'packFinance', 'packMaps', 'packResearch', 'packMedia'];

export interface View { id: string; name: string; hint: string; packs: PackKey[]; tiles: string[]; tabs: string[]; /** the tiles the start screen shows; the rest go under More */ first: string[] }
const T = { home: 'home', edit: 'edit', research: 'research', publish: 'publish', database: 'database', draw: 'draw', tools: 'tools', inspect: 'inspect' };
const TABS_STD = [T.home, T.edit, T.research, T.publish, T.database, T.draw, T.tools, T.inspect];

// a view's name and hint show in the chosen language (read each time, so a change of language shows at once)
const named = (v: View): View => {
  const { name, hint } = v;
  return Object.defineProperties(v, { name: { get: () => t(name), enumerable: true }, hint: { get: () => t(hint), enumerable: true } });
};

export const VIEWS: View[] = ([
  { id: 'everything', name: 'Everything', hint: 'All tools, formats and icons', packs: [...PACK_KEYS],
    tiles: ['pdf', 'write', 'sheets', 'slides', 'templates', 'draw', 'web', 'vnotes', 'story', 'scan', 'flow', 'inspect', 'collect', 'database', 'charts'], first: ['pdf', 'write', 'sheets', 'slides', 'notes', 'draw', 'scan', 'templates', 'web', 'vnotes', 'story', 'flow', 'inspect', 'collect', 'database', 'charts'], tabs: TABS_STD },
  { id: 'everyday', name: 'Everyday', hint: 'PDFs, documents and scans', packs: [],
    tiles: ['pdf', 'write', 'scan', 'sheets', 'slides', 'templates', 'draw', 'web', 'vnotes', 'story', 'flow', 'inspect', 'collect', 'database', 'charts'], first: ['pdf', 'write', 'sheets', 'slides', 'notes', 'draw', 'scan'], tabs: TABS_STD },
  { id: 'office', name: 'Office', hint: 'Write, Sheets and Slides first', packs: ['packOffice', 'packFinance'],
    tiles: ['write', 'sheets', 'slides', 'templates', 'pdf', 'scan', 'draw', 'web', 'vnotes', 'flow', 'story', 'inspect', 'collect', 'database', 'charts'], first: ['write', 'sheets', 'slides', 'pdf', 'notes', 'scan', 'flow'], tabs: TABS_STD },
  { id: 'engineer', name: 'Network engineer', hint: 'Draw, Inspect and packet captures', packs: ['packNetwork', 'packDev'],
    tiles: ['draw', 'web', 'vnotes', 'pdf', 'write', 'inspect', 'collect', 'database', 'charts', 'sheets', 'slides', 'templates', 'scan', 'flow', 'story'], first: ['draw', 'pdf', 'write', 'inspect', 'sheets', 'notes', 'charts'], tabs: [T.home, T.draw, T.edit, T.research, T.publish, T.database, T.inspect, T.tools] },
  { id: 'developer', name: 'Developer', hint: 'Code, Markdown and notebooks', packs: ['packDev'],
    tiles: ['write', 'pdf', 'inspect', 'collect', 'database', 'charts', 'draw', 'web', 'vnotes', 'sheets', 'slides', 'templates', 'flow', 'scan', 'story'], first: ['write', 'pdf', 'inspect', 'web', 'database', 'flow', 'notes'], tabs: [T.home, T.edit, T.research, T.publish, T.database, T.inspect, T.draw, T.tools] },
  { id: 'research', name: 'Student and research', hint: 'References, maps and data', packs: ['packResearch', 'packOffice', 'packMaps'],
    tiles: ['write', 'pdf', 'sheets', 'slides', 'templates', 'scan', 'draw', 'web', 'vnotes', 'story', 'inspect', 'collect', 'database', 'charts', 'flow'], first: ['write', 'pdf', 'notes', 'slides', 'sheets', 'scan', 'vnotes'], tabs: TABS_STD },
  { id: 'creator', name: 'Media and design', hint: 'Story, Draw, 3D and photos', packs: ['packMedia'],
    tiles: ['story', 'draw', 'web', 'vnotes', 'slides', 'templates', 'pdf', 'write', 'scan', 'sheets', 'flow', 'inspect', 'collect', 'database', 'charts'], first: ['story', 'draw', 'web', 'vnotes', 'slides', 'pdf', 'scan'], tabs: [T.home, T.draw, T.edit, T.research, T.publish, T.database, T.tools, T.inspect] },
] as View[]).map(named);

/** Each view's icon in the menus and cards (names from ui/rows.ts). */
export const VIEW_ICON: Record<string, string> = { everything: 'everything', everyday: 'everyday', office: 'office', engineer: 'network', developer: 'code', research: 'research', creator: 'media' };
export const viewOf = (id: string | undefined) => VIEWS.find(v => v.id === id) ?? VIEWS.find(v => v.id === 'everyday')!;
export type PackState = Partial<Record<PackKey, 'on' | 'off'>>;
export const packsOf = (p: Prefs): PackState => Object.fromEntries(PACK_KEYS.map(k => [k, p[k]])) as PackState;
/** A view's packs as it starts, before any change of yours. */
export const defaultPacks = (v: View): PackState => Object.fromEntries(PACK_KEYS.map(k => [k, v.packs.includes(k) ? 'on' : 'off'])) as PackState;

/** Prefs with another view chosen: its packs as you left them (or as it starts), the old view's kept for next time. */
export function switchView(p: Prefs, id: string): Prefs {
  const v = viewOf(id), saved = { ...(p.viewPacks ?? {}), [p.view]: packsOf(p) };
  return { ...p, ...defaultPacks(v), ...(saved[v.id] ?? {}), view: v.id, viewPacks: saved };
}

/** Back to how the view starts (forgets your pack changes in it). */
export function resetView(p: Prefs): Prefs {
  const v = viewOf(p.view), saved = { ...(p.viewPacks ?? {}) };
  delete saved[v.id];
  return { ...p, ...defaultPacks(v), viewPacks: saved };
}

/** Whether the packs differ from how this view starts (Settings then offers to put them back). */
export const changed = (p: Prefs) => PACK_KEYS.some(k => p[k] !== defaultPacks(viewOf(p.view))[k]);

export const ordered = <T extends { id: string }>(items: T[], order: string[]) =>
  [...items].sort((a, b) => (order.indexOf(a.id) + 1 || 99) - (order.indexOf(b.id) + 1 || 99));
