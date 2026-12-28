// Read aloud (Adeeb 2026-11-29): the reading view reads the pages out with the computer's own voices (Windows has
// offline ones; nothing is sent anywhere). It starts at the page in view, reads a sentence at a time so it can pause
// and stop cleanly, and turns the pages as it goes. Speed and voice are remembered. Page numbers and running headers
// and footers are left out; it picks up at the sentence where it last stopped; it can jump between chapters (the
// PDF's bookmarks) and stop by itself after a while, at the end of the page or at the end of the chapter.
import { onLinux } from '../core/system';
import { spokenLang } from '../text/spoken-lang';
import { state, renderer, controller } from './state';
import { toast, esc } from './dom';
import { pieces, repeatedLines, withoutFurniture } from './aloud-text';
import { t, tn } from '../i18n/i18n';
import { CAREFUL, pageTextRead } from '../text/page-text';

const RATE = 'pdfbrick.aloud.rate', VOICE = 'pdfbrick.aloud.voice';
let run: { doc: string; page: number; parts: string[]; at: number; paused: boolean; repeated: Set<string>; resume?: number; chapters: number[]; read: Map<number, string>; rev?: number } | null = null;
/** Sleep: stop at this time, at the end of this page, or at the end of the chapter. */
let sleep: { kind: 'off' } | { kind: 'time'; at: number; label: string } | { kind: 'page'; page: number } | { kind: 'chapter'; before: number } = { kind: 'off' };
let token = 0;
let slot: HTMLElement | null = null, turn: (i: number) => void = () => {};
const BUTTON = () => slot?.dataset.button ?? '';

const get = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
const put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* not kept */ } };
const rate = () => Number(get(RATE)) || 1;
const voices = () => (typeof speechSynthesis === 'undefined' ? [] : speechSynthesis.getVoices());


const NO_VOICE = () => (onLinux() ? t('This computer has no voice for reading aloud.') : t('This computer has no voice for reading aloud. In Windows: Settings › Time & language › Speech › Add voices.'));

/** Voices can arrive a moment after the page loads. */
function voicesReady(): Promise<boolean> {
  if (typeof speechSynthesis === 'undefined') return Promise.resolve(false);
  if (voices().length) return Promise.resolve(true);
  return new Promise(res => {
    const done = () => res(voices().length > 0);
    speechSynthesis.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1200);
  });
}

export async function toggle(host: HTMLElement, goto: (i: number) => void) {
  if (run) { stop(); return; }
  if (!(await voicesReady())) { toast(NO_VOICE(), 'bad'); return; }
  slot = host; turn = goto;
  if (!slot.dataset.button) slot.dataset.button = slot.innerHTML;
  const id = state.activeDoc; if (!id) return;
  const r = { doc: id, page: state.currentPage, parts: [] as string[], at: 0, paused: false, repeated: new Set<string>(), chapters: [] as number[], resume: undefined as number | undefined, read: new Map<number, string>(), rev: controller.current(id).id };
  run = r; sleep = { kind: 'off' };
  controls();
  // headers and footers from a sample of pages; chapters from the bookmarks; where it last stopped on this page
  // the pages read for the sample are kept until they are spoken (while the file is not changed), so the first of them
  // is not read from the file again
  const n = controller.current(id).pageCount, sample: string[] = [];
  for (let i = r.page; i < Math.min(n, r.page + 12); i++) { const t = await pageTextRead(id, i).catch(() => ''); sample.push(t); r.read.set(i, t); }
  if (n > 3 && sample.length < 6) for (let i = Math.max(0, r.page - 6); i < r.page; i++) sample.push(await pageTextRead(id, i).catch(() => ''));
  r.repeated = repeatedLines(sample);
  const { readMarks } = await import('../tools/_bookmarks');
  /* (stopped, or its file closed, while the pages were looked at) */
  if (run !== r || !isOpen(id)) return;
  r.chapters = [...new Set((await readMarks(renderer, controller.current(id).bytes).catch(() => [])).filter(m => m.level === 0 && m.page >= 0).map(m => m.page))].sort((a, b) => a - b);
  const L = await import('../reader/library'), at = await L.placeOf(id).catch(() => null);
  if (at && at.page === r.page && at.sentence) r.resume = at.sentence;
  if (run !== r) return;
  controls();
  void readPage();
}

const isOpen = (id: string) => controller.list().some(d => d.id === id);
/** A file was closed: its reading stops with it. */
export function closed(id: string) { if (run?.doc === id) stop(); }

async function readPage() {
  if (!run) return;
  if (!isOpen(run.doc)) { stop(); return; }
  const r = run, n = controller.current(r.doc).pageCount;
  // skip pages with no text (pictures, blank pages) until one has some
  while (r.page < n) {
    if (r.rev !== controller.current(r.doc).id) r.read.clear();
    const kept = r.read.get(r.page);
    r.read.delete(r.page);
    /* (a line the file stores wrongly is read as it shows, when its page's turn comes) */
    const text = kept !== undefined && !CAREFUL.test(kept) ? kept : await pageTextRead(r.doc, r.page, true).catch(() => kept ?? '');
    if (run !== r) return;
    if (!isOpen(r.doc)) { stop(); return; }
    r.parts = pieces(withoutFurniture(text, r.repeated)); r.at = 0;
    if (r.resume !== undefined) { r.at = Math.min(r.resume, Math.max(0, r.parts.length - 1)); r.resume = undefined; if (r.at > 0) toast(t('Going on from where you stopped.')); }
    if (r.parts.length) break;
    r.page++;
  }
  if (r.page >= n) { toast(t('Read to the end.')); stop(); return; }
  if (state.activeDoc === r.doc && state.currentPage !== r.page) turn(r.page);
  speak();
}

/* the voice chosen, unless it is for another language than the text's script and this computer has one for that */
function inItsLanguage(u: SpeechSynthesisUtterance) {
  const chosen = voices().find(x => x.voiceURI === get(VOICE)), lang = spokenLang(u.text), speaks = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().startsWith(lang!);
  const v = !lang || (chosen && speaks(chosen)) ? chosen : voices().find(speaks) ?? chosen;
  if (v) u.voice = v;
  /* (a voice reads in its own language: the text's is only for the computer to pick a voice by) */
  if (lang) u.lang = v ? v.lang : lang;
}

function speak() {
  if (!run || run.paused) return;
  const r = run, u = new SpeechSynthesisUtterance(r.parts[r.at]), mine = ++token;
  u.rate = rate();
  inItsLanguage(u);
  void import('../reader/library').then(L => L.remember(r.doc, r.page, r.at));
  u.onend = () => {
    if (run !== r || r.paused || mine !== token) return;
    r.at++;
    if (sleep.kind === 'time' && Date.now() >= sleep.at) { toast(t('Read-aloud timer: stopped. It goes on from here next time.')); stop(); return; }
    if (r.at < r.parts.length) speak();
    else {
      if (sleep.kind === 'page' && r.page >= sleep.page) { toast(t('Stopped at the end of the page.')); stop(); return; }
      if (sleep.kind === 'chapter' && r.page + 1 >= sleep.before) { toast(t('Stopped at the end of the chapter.')); stop(); return; }
      r.page++; void readPage();
    }
  };
  u.onerror = e => { if (mine !== token) return; if (e.error !== 'interrupted' && e.error !== 'canceled' && run === r) { toast(e.error === 'synthesis-failed' || e.error === 'voice-unavailable' ? NO_VOICE() : t('Reading aloud stopped: {reason}.', { reason: e.error }), 'bad'); stop(); } };
  speechSynthesis.speak(u);
}

const sleepValue = () => (sleep.kind === 'time' ? sleep.label : sleep.kind);

function controls() {
  if (!slot || !run) return;
  const vs = voices(), cur = get(VOICE);
  const go = run.paused ? t('Go on') : t('Pause'), stopL = t('Stop reading aloud'), prevL = t('Previous chapter'), nextL = t('Next chapter'), after = t('Stop reading after');
  slot.innerHTML = `<span class="aloudbar" role="group" aria-label="${esc(t('Reading aloud'))}">
    <button class="rbtn press" data-a="pause" aria-label="${esc(go)}" title="${esc(go)}">${run.paused
      ? '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5v14l12-7z"/></svg>'
      : '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>'}</button>
    <button class="rbtn press" data-a="stop" aria-label="${esc(stopL)}" title="${esc(t('Stop'))}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1.5"/></svg></button>
    ${run.chapters.length ? `<button class="rbtn press" data-a="prevch" aria-label="${esc(prevL)}" title="${esc(prevL)}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5v14M18 6l-9 6 9 6z"/></svg></button><button class="rbtn press" data-a="nextch" aria-label="${esc(nextL)}" title="${esc(nextL)}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 5v14M6 6l9 6-9 6z"/></svg></button>` : ''}
    <select data-a="sleep" aria-label="${esc(after)}" title="${esc(after)}">${[['off', t('No timer')], ['15', tn(15, '{n} min', '{n} min')], ['30', tn(30, '{n} min', '{n} min')], ['45', tn(45, '{n} min', '{n} min')], ['60', t('1 hour')], ['page', t('End of page')], ...(run.chapters.length ? [['chapter', t('End of chapter')]] : [])].map(([v, l]) => `<option value="${v}" ${sleepValue() === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
    <select data-a="rate" aria-label="${esc(t('Speed'))}">${[0.75, 1, 1.25, 1.5, 2].map(x => `<option value="${x}" ${x === rate() ? 'selected' : ''}>${x}×</option>`).join('')}</select>
    ${vs.length > 1 ? `<select data-a="voice" aria-label="${esc(t('Voice'))}">${vs.map(v => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === cur ? 'selected' : ''}>${esc(v.name.replace(/^Microsoft /, '').replace(/ - .*$/, ''))}</option>`).join('')}</select>` : ''}
  </span>`;
  slot.onclick = e => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'stop') stop();
    if ((a === 'nextch' || a === 'prevch') && run) {
      const r = run, cs = r.chapters;
      // back: to the start of this chapter, or the one before when already near its start; before the first chapter
      // there is none to go back to
      const target = a === 'nextch' ? cs.find(p => p > r.page) : [...cs].reverse().find(p => p < r.page - (r.at < 2 ? 0 : -1));
      if (target === undefined) { toast(a === 'nextch' ? t('This is the last chapter.') : t('This is the first chapter.')); return; }
      token++; speechSynthesis.cancel();
      r.page = target; r.at = 0; r.paused = false; r.resume = undefined;
      void readPage(); controls();
    }
    if (a === 'pause' && run) {
      run.paused = !run.paused;
      // cancel and say the piece again on resume: pause() is unreliable in some webviews
      token++; speechSynthesis.cancel();
      if (!run.paused) speak();
      controls();
    }
  };
  slot.onchange = e => {
    const el = e.target as HTMLSelectElement;
    if (el.dataset.a === 'sleep' && run) {
      const v = el.value, r = run;
      sleep = v === 'off' ? { kind: 'off' } : v === 'page' ? { kind: 'page', page: r.page } : v === 'chapter' ? { kind: 'chapter', before: r.chapters.find(p => p > r.page) ?? Infinity } : { kind: 'time', at: Date.now() + Number(v) * 60_000, label: v };
      return;
    }
    if (el.dataset.a === 'rate') put(RATE, el.value);
    if (el.dataset.a === 'voice') put(VOICE, el.value);
    // the new speed or voice from the current sentence on
    if (run && !run.paused) { const r = run; token++; speechSynthesis.cancel(); setTimeout(() => { if (run === r) speak(); }, 50); }
  };
}

/** Reads a piece of text aloud (a selection), with the chosen voice and speed. */
export async function say(text: string) {
  if (!(await voicesReady())) { toast(NO_VOICE(), 'bad'); return; }
  stop();
  const u = new SpeechSynthesisUtterance(text.replace(/\s+/g, ' ').trim().slice(0, 4000));
  u.rate = rate();
  inItsLanguage(u);
  speechSynthesis.speak(u);
}

export function stop() {
  run = null; token++;
  if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  if (slot) { slot.innerHTML = BUTTON(); slot.onclick = null; slot.onchange = null; }
}
