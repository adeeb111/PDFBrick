// A story is an ordered list of scenes (a picture, a page from a PDF, or a text card), each
// with a caption. The same story comes out as a video, a scrolling story page or a photo book.
import { t } from '../i18n/i18n';
export type Output = 'video' | 'scroll' | 'photo';
export type SceneKind = 'text' | 'picture' | 'page';

export interface Scene {
  id: string;
  kind: SceneKind;
  /** The caption under a picture, or the heading of a text card. */
  caption: string;
  /** Text cards only: the lines under the heading. */
  text: string;
  /** Pictures and pages: a JPEG data URL, at most 2400 px on the long side. */
  src: string;
  /** Video: how long the scene shows. */
  seconds: number;
  /** Video: a slow zoom while the scene shows. */
  zoom: boolean;
  /** Photo book: a whole page, or half a page (two halves share a page). */
  layout: 'full' | 'half';
}

export interface Story {
  title: string;
  output: Output;
  theme: 'light' | 'dark';
  video: '1080p' | '720p';
  paper: 'a4' | 'letter';
  scenes: Scene[];
}

export const uid = () => `S${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export function newScene(kind: SceneKind, over: Partial<Scene> = {}): Scene {
  return { id: uid(), kind, caption: '', text: '', src: '', seconds: kind === 'text' ? 4 : 5, zoom: kind !== 'text', layout: 'full', ...over };
}

export function newStory(): Story {
  return {
    title: t('My story'), output: 'video', theme: 'light', video: '1080p',
    /* the countries that use Letter paper (the US, Canada, Mexico, the Philippines and much of Latin America) */
    paper: typeof navigator !== 'undefined' && /-(US|CA|MX|PH|PR|CL|CO|VE|CR|GT|PA|DO|SV|NI|BZ)\b/i.test(navigator.language) ? 'letter' : 'a4',
    scenes: [newScene('text', { caption: t('My story'), text: '' })],
  };
}

/** The most scenes a story holds (the editor stops adding there). */
export const MAX_SCENES = 300;

/** Removes anything the editor should not trust (a story file someone else made). */
export function cleanStory(raw: unknown): Story {
  const s = (raw ?? {}) as Partial<Story>;
  const base = newStory();
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v : '').slice(0, max);
  const scenes = Array.isArray(s.scenes) ? s.scenes.slice(0, MAX_SCENES).map(x => {
    const kind: SceneKind = x?.kind === 'text' || x?.kind === 'page' ? x.kind : 'picture';
    const src = str(x?.src, 20_000_000);
    return newScene(kind, {
      caption: str(x?.caption, 400), text: str(x?.text, 4000),
      // the whole value is checked, not only its start: it goes into a web page's <img src>
      src: /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=\s]*$/.test(src) ? src : '',
      // a scene shows for at least a second (0 becomes 1, not the 5 a missing value gets)
      seconds: typeof x?.seconds === 'number' && Number.isFinite(x.seconds) ? Math.min(30, Math.max(1, x.seconds)) : 5, zoom: !!x?.zoom, layout: x?.layout === 'half' ? 'half' : 'full',
    });
  }).filter(x => x.kind === 'text' || x.src) : base.scenes;
  return {
    title: str(s.title, 200) || base.title,
    output: s.output === 'scroll' || s.output === 'photo' ? s.output : 'video',
    theme: s.theme === 'dark' ? 'dark' : 'light',
    video: s.video === '720p' ? '720p' : '1080p',
    paper: s.paper === 'letter' ? 'letter' : s.paper === 'a4' ? 'a4' : base.paper,
    scenes,
  };
}

/** A story with nothing of the person's in it: the one a new Story starts with (its title and heading untouched). */
export function isBlankStory(s: Story | null): boolean {
  if (!s) return true;
  const def = newStory().title;
  return s.title === def && s.scenes.length <= 1 && s.scenes.every(sc => !sc.text && !sc.src && (!sc.caption || sc.caption === def));
}

export const totalSeconds = (s: Story) => s.scenes.reduce((a, x) => a + x.seconds, 0);

/* the seconds typed for a scene, or null when it is outside 1 to 30 and so not kept */
export function readSeconds(v: string): number | null {
  const n = Math.round(Number(v));
  return n >= 1 && n <= 30 ? n : null;
}

/* where the drop mark goes while scene `from` is dragged to `to` in a list of n: before an item, after the last one, or none */
export function dropMark(from: number, to: number, n: number): { i: number; after: boolean } | null {
  const i = to >= from ? to + 1 : to;
  if (i >= n) return from === n - 1 ? null : { i: n - 1, after: true };
  return i === from ? null : { i, after: false };
}

// ---------------------------------------------------------------- kept on this PC between sessions
const DB = 'pdfbrick-story', STORE = 'stories';
/* one connection for the session, closed when another version of the database needs it, opened again after a failure */
let conn: Promise<IDBDatabase> | null = null;
function db(): Promise<IDBDatabase> {
  return conn ??= new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => { d.close(); conn = null; }; d.onclose = () => { conn = null; }; res(d); };
    r.onerror = () => { conn = null; rej(r.error); };
  });
}
export async function loadStory(): Promise<Story | null> {
  try {
    const d = await db();
    return await new Promise(res => {
      const q = d.transaction(STORE).objectStore(STORE).get('current');
      q.onsuccess = () => res(q.result ? cleanStory(q.result) : null); q.onerror = () => res(null);
    });
  } catch { return null; }
}
/** When the story was last changed in this session (a project opened without one includes it only after that). */
export let storyChangedAt = 0;
let failed = false;
export async function keepStory(s: Story) {
  storyChangedAt = Date.now();
  // resolves once the write has landed, so a project saved straight after reads what was just kept
  try {
    const d = await db();
    await new Promise<void>((res, rej) => { const t = d.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(s, 'current'); t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error); });
    failed = false;
  } catch {
    /* (said once until it can be kept: it is written again with every change) */
    if (failed) return;
    failed = true;
    const [{ toast }, { t }] = await Promise.all([import('../app/dom'), import('../i18n/i18n')]);
    toast(t('{name} could not be saved. Leave this window open: it is tried again with your next change.', { name: s.title.trim() || t('Story') }), 'bad');
  }
}
/** The story open in the editor, kept now rather than after its short typing pause (set by the editor while open). */
let flushing: (() => Promise<Story | null>) | null = null;
export const onFlush = (f: typeof flushing) => { flushing = f; };
/** A story that replaces the kept one from outside the editor (a project opened): an open editor shows it at once. */
let replacing: ((s: Story) => void) | null = null;
export const onReplace = (f: typeof replacing) => { replacing = f; };
export async function replaceStory(s: Story) { replacing?.(s); await keepStory(s); }
/** The story as it is now: the one in the editor if it is open (written first), otherwise the one kept on this PC. */
export async function currentStory(): Promise<Story | null> {
  if (flushing) { const s = await flushing(); if (s) return s; }
  return loadStory();
}
