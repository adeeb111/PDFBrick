export interface Prefs {
  theme: 'light' | 'dark' | 'system';
  accent: 'brick' | 'blue' | 'teal' | 'violet' | 'graphite';
  density: 'comfortable' | 'compact';
  textSize: 100 | 115 | 130;
  motion: 'system' | 'reduced' | 'off';
  pageBackground: 'grey' | 'white' | 'dark';
  touch: 'auto' | 'on' | 'off';
  explorerMenu: 'on' | 'off';
  /** The app's language: 'auto' follows Windows, else a code from i18n/i18n.ts (en, fr, es, ar, bn, zh). */
  lang: string;
  /** A PDF opened from disk starts in the reading view (Edit shows the tools) or with the tools out. */
  openPdf: 'read' | 'edit';
  /** After a file opens, a strip with the next things people usually do with that kind of file. */
  suggestions: 'on' | 'off';
  /** Undo history at the usual size, or half for a PC short of memory. */
  undoMemory: 'normal' | 'low';
  /** Packs: tools for one kind of work, shown only to people who turn them on. The core is the same for everyone. */
  packNetwork: 'on' | 'off';
  packDev: 'on' | 'off';
  packOffice: 'on' | 'off';
  packFinance: 'on' | 'off';
  packMaps: 'on' | 'off';
  packResearch: 'on' | 'off';
  packMedia: 'on' | 'off';
  /** The view (views.ts): what PDFBrick puts first for the work you do, and each view's packs as you left them. */
  view: string;
  viewPacks: Record<string, Partial<Record<string, 'on' | 'off'>>>;
  /** Intelligence: no AI (the default), a model on this PC or network, or the person's own provider account. */
  aiMode: 'offline' | 'local' | 'connected';
  aiProvider: 'anthropic' | 'openai' | 'gemini' | 'custom';
  /** the provider's model, the local model, their addresses ('' = the usual one) */
  aiModel: string;
  aiLocalModel: string;
  aiLocalUrl: string;
  aiCustomUrl: string;
}

const KEY = 'pdfbrick.prefs.v1', MIGRATED = 'pdfbrick.prefs.brick', THEME = 'pdfbrick.theme';
export const DEFAULT_PREFS: Prefs = { theme: 'light', accent: 'brick', density: 'comfortable', textSize: 100, motion: 'system', pageBackground: 'grey', touch: 'auto', explorerMenu: 'on', lang: 'auto', openPdf: 'read', suggestions: 'on', undoMemory: 'normal', packNetwork: 'off', packDev: 'off', packOffice: 'off', packFinance: 'off', packMaps: 'off', packResearch: 'off', packMedia: 'off', view: 'everyday', viewPacks: {}, aiMode: 'offline', aiProvider: 'anthropic', aiModel: '', aiLocalModel: '', aiLocalUrl: '', aiCustomUrl: '' };

/** The values each setting may take; a setting not listed here is a string (lang, view). */
const ALLOWED: Partial<Record<keyof Prefs, readonly unknown[]>> = {
  theme: ['light', 'dark', 'system'], accent: ['brick', 'blue', 'teal', 'violet', 'graphite'], density: ['comfortable', 'compact'],
  textSize: [100, 115, 130], motion: ['system', 'reduced', 'off'], pageBackground: ['grey', 'white', 'dark'], touch: ['auto', 'on', 'off'],
  openPdf: ['read', 'edit'], undoMemory: ['normal', 'low'],
  aiMode: ['offline', 'local', 'connected'], aiProvider: ['anthropic', 'openai', 'gemini', 'custom'],
};
const ONOFF = ['on', 'off'];

/** Stored settings checked one by one: a value of the wrong type or not allowed (storage edited by hand, written by a
 *  broken build) gives way to the default, instead of a text size of 0 px or a Tools screen with no tools. */
export function cleanPrefs(stored: unknown): Prefs {
  const p: Prefs = { ...DEFAULT_PREFS }, out = p as unknown as Record<string, unknown>;
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return p;
  const s = stored as Record<string, unknown>;
  for (const k of Object.keys(DEFAULT_PREFS) as (keyof Prefs)[]) {
    const v = s[k];
    if (k === 'viewPacks') {
      if (!v || typeof v !== 'object' || Array.isArray(v)) continue;
      const packs: Prefs['viewPacks'] = {};
      for (const [view, set] of Object.entries(v)) {
        if (!set || typeof set !== 'object' || Array.isArray(set)) continue;
        packs[view] = Object.fromEntries(Object.entries(set).filter(([, x]) => ONOFF.includes(x as string))) as Partial<Record<string, 'on' | 'off'>>;
      }
      p.viewPacks = packs;
      continue;
    }
    const allowed = ALLOWED[k] ?? (typeof DEFAULT_PREFS[k] === 'string' && ONOFF.includes(DEFAULT_PREFS[k] as string) ? ONOFF : null);
    if (allowed ? allowed.includes(v) : typeof v === 'string' && v !== '') out[k] = v;
  }
  return p;
}

export function loadPrefs(): Prefs {
  let p: Prefs = { ...DEFAULT_PREFS };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { try { p = cleanPrefs(JSON.parse(raw)); } catch { /* unreadable: the defaults */ } }
    // once: the old defaults (blue, following the system) become the new ones (brick, light), so the app matches the
    // website. Only for settings written by a version before the change: savePrefs marks its own, and a first start
    // has nothing to change, so a choice made in this version (Blue, Match Windows) is kept.
    if (!raw) localStorage.setItem(MIGRATED, '1');
    else if (localStorage.getItem(MIGRATED) !== '1') {
      if (p.accent === 'blue') p.accent = 'brick';
      if (p.theme === 'system') p.theme = 'light';
      localStorage.setItem(MIGRATED, '1'); localStorage.setItem(KEY, JSON.stringify(p));
    }
    // the Light/Dark switch is shared with the website and the tool pages: the last one pressed anywhere wins
    const shared = localStorage.getItem(THEME);
    if (shared === 'light' || shared === 'dark') p.theme = shared;
  } catch { /* storage unavailable: use defaults */ }
  return p;
}

export function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p)); localStorage.setItem(MIGRATED, '1');
    if (p.theme === 'system') localStorage.removeItem(THEME); else localStorage.setItem(THEME, p.theme);
  } catch { /* not fatal */ }
}

const media = window.matchMedia?.('(prefers-color-scheme: dark)');
const coarse = window.matchMedia?.('(pointer: coarse)');

export function applyPrefs(p: Prefs) {
  const root = document.documentElement;
  void import('../app/state').then(s => s.controller.setLowMemory(p.undoMemory === 'low'));
  const dark = p.theme === 'dark' || (p.theme === 'system' && !!media?.matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  // the phone browser's own bar (and an installed app's title bar) takes the page's colour, so the two read as one
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0E0E10' : '#F6F7F9');
  root.dataset.accent = p.accent;
  root.dataset.density = p.density;
  root.dataset.motion = p.motion === 'system' ? '' : p.motion;
  root.style.setProperty('--ui-scale', String(p.textSize / 100));
  // Touch mode: bigger buttons for fingers. "auto" turns it on when the main pointer is a finger.
  root.dataset.touch = String(p.touch === 'on' || (p.touch === 'auto' && !!coarse?.matches));
  for (const k of PACKS) root.dataset[k.key] = p[k.key];
  const canvas = { grey: '', white: dark ? '#2F333A' : '#FFFFFF', dark: '#2A2E35' }[p.pageBackground];
  if (canvas) root.style.setProperty('--canvas', canvas); else root.style.removeProperty('--canvas');
}

media?.addEventListener?.('change', () => applyPrefs(loadPrefs()));
coarse?.addEventListener?.('change', () => applyPrefs(loadPrefs()));

type Opt<T> = { v: T; label: string };
export const OPTIONS: { key: keyof Prefs; label: string; hint: string; opts: Opt<string | number>[] }[] = [
  { key: 'theme', label: 'Theme', hint: 'Changes apply right away. No restart needed.', opts: [{ v: 'light', label: 'Light' }, { v: 'dark', label: 'Dark' }, { v: 'system', label: 'Match Windows' }] },
  { key: 'density', label: 'Density', hint: 'Compact fits more tools on small screens.', opts: [{ v: 'comfortable', label: 'Comfortable' }, { v: 'compact', label: 'Compact' }] },
  { key: 'textSize', label: 'Text size', hint: 'Menus and panels; pages keep their own zoom.', opts: [{ v: 100, label: '100%' }, { v: 115, label: '115%' }, { v: 130, label: '130%' }] },
  { key: 'motion', label: 'Animations', hint: 'Reduced keeps fades and drops movement.', opts: [{ v: 'system', label: 'Follow Windows' }, { v: 'reduced', label: 'Reduced' }, { v: 'off', label: 'Off' }] },
  { key: 'touch', label: 'Touch mode', hint: 'Bigger buttons for fingers. Auto turns it on on a touch screen.', opts: [{ v: 'auto', label: 'Auto' }, { v: 'on', label: 'On' }, { v: 'off', label: 'Off' }] },
  { key: 'openPdf', label: 'Opening a PDF', hint: 'Reading view is clean, with one Edit button for the tools. Editing view shows the tools straight away.', opts: [{ v: 'read', label: 'Reading view' }, { v: 'edit', label: 'Editing view' }] },
  { key: 'explorerMenu', label: 'Right-click menu in File Explorer', hint: 'Open, Combine, Convert to PDF and Edit web pages with PDFBrick. Windows 11 shows them under Show more options.', opts: [{ v: 'on', label: 'Show' }, { v: 'off', label: 'Hide' }] },
  { key: 'suggestions', label: 'Suggestions button', hint: 'Beside Read: what fits what you are doing (OCR for a scan, citing in a draft, a test that fails). It opens only when you click it or press Ctrl+.; a dot says something is waiting.', opts: [{ v: 'on', label: 'Show' }, { v: 'off', label: 'Hide' }] },
  { key: 'pageBackground', label: 'Page background', hint: 'Behind the pages while reading.', opts: [{ v: 'grey', label: 'Grey' }, { v: 'white', label: 'White' }, { v: 'dark', label: 'Dark' }] },
];

/** The packs, for Settings. */
export const PACKS: { key: 'packNetwork' | 'packDev' | 'packOffice' | 'packFinance' | 'packMaps' | 'packResearch' | 'packMedia'; label: string; hint: string }[] = [
  { key: 'packNetwork', label: 'Network engineering', hint: 'Open packet captures (.pcap, .pcapng) and read their headers as lines or boxes, in Inspect ▸ Packets, with 4G and 5G core signalling (S1AP, NGAP, NAS, GTPv2-C, Diameter, PFCP, SBI). Browser network logs (.har) open in Sheets with the timings of every request, and as a waterfall drawing.' },
  { key: 'packDev', label: 'Developer', hint: 'Code blocks with colours and Format in Write, and Mermaid flowcharts in Draw. Jupyter notebooks (.ipynb) open as documents and Parquet files in Sheets. GraphML and GEXF graphs open in Draw, laid out as boxes and links.' },
  { key: 'packOffice', label: 'Office and everyday', hint: 'Calendars (.ics) and contacts (.vcf) open in Sheets; EPUB and MOBI books and mail (.eml, .mbox) open as documents, OPML outlines as nested lists. GEDCOM family trees open in Sheets with the tree drawn.' },
  { key: 'packFinance', label: 'Finance', hint: 'Bank exports (.ofx, .qfx, .qif) and ISO 20022 CAMT.053 statements open in Sheets with money in, out and the total.' },
  { key: 'packMaps', label: 'Maps', hint: 'Routes, places and areas (.gpx, .kml, .geojson) open as drawings, with distance and climb.' },
  { key: 'packResearch', label: 'Research and science', hint: 'References (.bib, .ris) become an APA list in Write; sequences (.fasta) open in Sheets with length and GC %; SPSS (.sav, .zsav) and Stata (.dta) data open in Sheets with their variable and value labels.' },
  { key: 'packMedia', label: 'Media, 3D and scans', hint: 'Subtitles (.srt, .vtt) open as a transcript; Photo details lists camera, exposure, time and place of photos. 3D models (STL, OBJ, GLB) to turn and picture, CAD drawings (.dxf) in Draw, DICOM medical images with their fields, Photoshop files (flattened picture and layer names) and the preview inside camera RAW files. Comic books (.cbz) open as a PDF.' },
];

export const ACCENTS: { v: Prefs['accent']; label: string; hex: string }[] = [
  { v: 'brick', label: 'Brick', hex: '#A6321F' },   { v: 'blue', label: 'Blue', hex: '#1F5FD6' }, { v: 'teal', label: 'Teal', hex: '#0F7B74' },
  { v: 'violet', label: 'Violet', hex: '#6B47D6' }, { v: 'graphite', label: 'Graphite', hex: '#3F4652' },
];

/** The Light/Dark switch shared by the phone screens and the tool pages: flips the look, saves it for the website too. */
export function flipTheme() {
  const p = loadPrefs(); p.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  savePrefs(p); applyPrefs(p);
  void import('../app/state').then(s => { s.state.prefs = p; s.refresh('chrome'); });
}

/** True when the app is showing its dark (night) colours right now. */
export const isDark = () => document.documentElement.dataset.theme === 'dark';
