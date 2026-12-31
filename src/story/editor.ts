// The Story editor: a list of scenes on the left, the selected scene and its settings on the
// right, and one choice at the top of what to make: a video, a scrolling story or a photo book.
// Works with mouse, touch, pen and keyboard alone (arrows pick, Alt+arrows move, Delete removes).
import { typing } from '../app/typing';
import { backCrumb } from '../app/nav';
import { addSheetTab, showTabOf } from '../app/sheet-tabs';
import { esc, toast, download, pickPdfs, openPicker } from '../app/dom';
import { askForm, parsePages, ask } from '../app/form';
import { state, controller, renderer } from '../app/state';
import { type Story, type Scene, type Output, newStory, newScene, loadStory, keepStory, totalSeconds, onFlush, onReplace, MAX_SCENES, dropMark, readSeconds } from './model';
import { drawScene, bitmap, forgetBitmaps, videoCuts } from './render';
import { bookCuts } from './book';
import { insist } from '../core/controller';
import { refusedOf } from '../core/pdf-rights';
import { t, tn, currentLang } from '../i18n/i18n';
import { forPage } from '../core/photo';
import { PHOTO_ACCEPT } from '../formats/registry';

const ic = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const I = {
  close: ic('<path d="M6 6l12 12M18 6 6 18"/>'), play: ic('<path d="M7 5v14l11-7z"/>'), stop: ic('<rect x="6" y="6" width="12" height="12" rx="1.5"/>'),
  pic: ic('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 18 5-5 4 4 3-3 4 4"/>'),
  text: ic('<path d="M5 6h14M12 6v13M9 19h6"/>'), page: ic('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>'),
  up: ic('<path d="m6 15 6-6 6 6"/>'), down: ic('<path d="m6 9 6 6 6-6"/>'), trash: ic('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>'),
  grip: ic('<circle cx="9" cy="7" r="1"/><circle cx="15" cy="7" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="17" r="1"/><circle cx="15" cy="17" r="1"/>'),
};
// made when shown, so the words follow the language chosen
const OUT = (): { v: Output; label: string; make: string }[] => [
  { v: 'video', label: t('Video'), make: t('Make video') }, { v: 'scroll', label: t('Scrolling story'), make: t('Make story page') }, { v: 'photo', label: t('Photo book'), make: t('Make photo book') },
];

let story: Story, sel = 0, removed: { scene: Scene; at: number }[] = [], el: HTMLElement | null = null;
let playing: { stop: boolean } | null = null, saveTimer = 0;

const keep = () => { clearTimeout(saveTimer); saveTimer = window.setTimeout(() => { saveTimer = 0; void keepStory(story); }, 400); };
// a project saved or opened while the editor is open uses what is on screen, written at once
/* (the last words too, when the window closes right after them) */
typing.add(() => { if (el && saveTimer) { clearTimeout(saveTimer); saveTimer = 0; void keepStory(story); } });
onReplace(s => { if (!el) return; clearTimeout(saveTimer); saveTimer = 0; story = s; sel = 0; removed = []; render(); });
onFlush(async () => { if (!el) return null; if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; await keepStory(story); } return story; });
const cur = () => story.scenes[sel];
const $ = <T extends HTMLElement>(q: string) => el!.querySelector<T>(q)!;

export async function openStory() {
  if (el) { showTabOf(el); el.querySelector<HTMLElement>('.st-list')?.focus(); return; }
  story = (await loadStory()) ?? newStory(); sel = 0;
  el = document.createElement('div');
  el.className = 'storyapp'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', t('Story'));
  el.innerHTML = `<header class="sbar">
      ${backCrumb(t('Story'))}
      <button class="iconbtn press" data-a="close" aria-label="${esc(t('Close Story'))}" title="${esc(t('Close (Esc)'))}" hidden>${I.close}</button>
      <input class="sname" data-f="title" aria-label="${esc(t('Story name'))}" maxlength="200">
      <div class="seg" role="radiogroup" aria-label="${esc(t('Make it as'))}">${OUT().map(o => `<button role="radio" data-out="${o.v}">${esc(o.label)}</button>`).join('')}</div>
      <div class="st-global"></div>
      <div class="spacer"></div>
      <span class="st-len" aria-live="polite"></span>
      <button class="secondary press" data-a="preview" title="${esc(t('Play the video here (Space)'))}">${I.play}<span>${esc(t('Preview'))}</span></button>
      <button class="primary press" data-a="make"></button>
    </header>
    <div class="st-body">
      <aside class="st-side">
        <div class="st-list" role="listbox" tabindex="0" aria-label="${esc(t('Scenes. Arrows pick a scene, Alt+arrows move it, Delete removes it.'))}"></div>
        <div class="st-add" role="group" aria-label="${esc(t('Add'))}">
          <button class="secondary press" data-a="pics">${I.pic}${esc(t('Pictures'))}</button>
          <button class="secondary press" data-a="text">${I.text}${esc(t('Text'))}</button>
          <button class="secondary press" data-a="page" title="${esc(t('Pages from a PDF'))}">${I.page}${esc(t('Pages'))}</button>
        </div>
      </aside>
      <main class="st-main">
        <div class="st-stage"><canvas class="st-canvas" width="1280" height="720" aria-label="${esc(t('Scene preview'))}"></canvas></div>
        <div class="st-opts"></div>
      </main>
    </div>
    <div class="st-busy" hidden><div class="dialog"><p class="st-msg">${esc(t('Making the video…'))}</p><div class="bar"><i></i></div><button class="secondary press" data-a="cancel">${esc(t('Cancel'))}</button></div></div>`;
  document.body.append(el);
  /* a tab beside the open files (every change is kept by itself, so it is never unsaved); a preview stops when another comes to the front */
  addSheetTab(el, () => story.title.trim() || t('Story'), () => false, '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 5v14M17 5v14M3 9.5h4M3 14.5h4M17 9.5h4M17 14.5h4"/>', '.st-list');
  el.addEventListener('pb-park', () => { if (playing) playing.stop = true; });
  wire();
  render();
  el.querySelector<HTMLElement>('.st-list')!.focus();
}

function close() {
  if (playing) playing.stop = true;
  void keepStory(story);
  el?.remove(); el = null; forgetBitmaps();
}

// ---------------------------------------------------------------- drawing the editor
function render() {
  if (!el) return;
  $<HTMLInputElement>('.sname').value = story.title;
  el.querySelectorAll<HTMLElement>('[data-out]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.out === story.output)));
  $('[data-a="make"]').textContent = OUT().find(o => o.v === story.output)!.make;
  $('[data-a="preview"]').hidden = story.output !== 'video';
  const g = $('.st-global');
  const seg = (key: string, opts: [string, string][], v: string, label: string) => `<div class="seg mini" role="radiogroup" aria-label="${label}" title="${label}">${opts.map(([k, l]) => `<button role="radio" data-g="${key}" data-v="${k}" aria-checked="${k === v}">${l}</button>`).join('')}</div>`;
  g.innerHTML = seg('theme', [['light', esc(t('Light'))], ['dark', esc(t('Dark'))]], story.theme, esc(t('Story background')))
    + (story.output === 'video' ? seg('video', [['1080p', '1080p'], ['720p', '720p']], story.video, esc(t('Video size'))) : '')
    + (story.output === 'photo' ? seg('paper', [['a4', 'A4'], ['letter', esc(t('Letter'))]], story.paper, esc(t('Paper'))) : '');
  $('.st-len').textContent = lengthText();
  renderList(); renderOpts(); void paintStage();
}

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
/** How many scenes, and for a video how long it plays. */
const lengthText = () => story.output === 'video' ? tn(story.scenes.length, '{n} scene · {time}', '{n} scenes · {time}', { time: fmtTime(totalSeconds(story)) }) : tn(story.scenes.length, '{n} scene', '{n} scenes');
/** The parts of a scene whose words are shortened (heading, text, caption), said in the chosen language. */
const cutText = (cut: string[]) => {
  const words = cut.map(c => (c === 'heading' ? t('heading') : c === 'text' ? t('text') : c === 'caption' ? t('caption') : c));
  const parts = currentLang() === 'en' ? words.join(' and ') : new Intl.ListFormat(currentLang(), { type: 'conjunction' }).format(words);
  return t(' · {parts} shortened to fit', { parts });
};
const meta = (s: Scene) => {
  const kind = s.kind === 'text' ? t('Text') : s.kind === 'page' ? t('PDF page') : t('Picture');
  if (story.output === 'video') { const cut = videoCuts(s); return (s.kind !== 'text' && s.zoom ? t('{kind} · {n} s, slow zoom', { kind, n: s.seconds }) : t('{kind} · {n} s', { kind, n: s.seconds })) + (cut.length ? cutText(cut) : ''); }
  if (story.output === 'photo') { const cut = bookCuts(s, story.paper, story.scenes[0] === s); return `${kind} · ${s.kind === 'text' ? t('text page') : s.layout === 'half' ? t('half page') : t('full page')}${cut.length ? cutText(cut) : ''}`; }
  return kind;
};

function renderList() {
  const list = $('.st-list');
  list.setAttribute('aria-activedescendant', cur() ? `sc-${cur().id}` : '');
  list.innerHTML = story.scenes.map((s, i) => `<div class="st-item" role="option" id="sc-${s.id}" data-i="${i}" aria-selected="${i === sel}">
      <span class="grip" data-grip="${i}" aria-hidden="true">${I.grip}</span>
      <canvas class="st-thumb" width="128" height="72" data-thumb="${i}" aria-hidden="true"></canvas>
      <span class="st-cap">${capText(s)}</span>
    </div>`).join('') || `<p class="hint st-emptyhint">${esc(t('Add pictures, text or pages from a PDF below.'))}</p>`;
  list.querySelectorAll<HTMLCanvasElement>('[data-thumb]').forEach(c => void paintThumb(c, story.scenes[Number(c.dataset.thumb)]));
  list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
}

const capText = (s: Scene) => `<b>${esc(s.caption || (s.kind === 'text' ? t('Untitled text') : t('No caption')))}</b><small>${esc(meta(s))}</small>`;
/** One scene's line in the list drawn again: typing in a scene changes only its own line (drawing them all again
 *  repainted every thumbnail, up to 300, on each key). */
function renderItem(i: number) {
  const item = $('.st-list').querySelector<HTMLElement>(`[data-i="${i}"]`), s = story.scenes[i];
  if (!item || !s) { renderList(); return; }
  item.querySelector('.st-cap')!.innerHTML = capText(s);
  void paintThumb(item.querySelector<HTMLCanvasElement>('[data-thumb]')!, s);
  item.scrollIntoView({ block: 'nearest' });
}

async function paintThumb(c: HTMLCanvasElement, s: Scene) {
  const img = s.src ? await bitmap(s.src).catch(() => undefined) : undefined;
  drawScene(c.getContext('2d')!, { ...s, caption: s.kind === 'text' ? s.caption : '' }, c.width, c.height, story.theme, 0, img);
}

async function paintStage(t = 0, s = cur()) {
  if (!el) return;
  const c = $<HTMLCanvasElement>('.st-canvas'), g = c.getContext('2d')!;
  // drawn at the size it is shown (sharp on a high-density screen), not at the video's 720p/1080p, so playing is cheap
  const w = Math.min(1280, Math.max(320, Math.round((c.clientWidth || 640) * Math.min(2, devicePixelRatio || 1)))), h = Math.round(w * 9 / 16);
  if (c.width !== w) { c.width = w; c.height = h; }
  if (!s) { g.fillStyle = story.theme === 'dark' ? '#15171B' : '#FAF8F5'; g.fillRect(0, 0, c.width, c.height); return; }
  const img = s.src ? await bitmap(s.src).catch(() => undefined) : undefined;
  drawScene(g, s, c.width, c.height, story.theme, t, img);
}

function renderOpts() {
  const o = $('.st-opts'), s = cur();
  if (!s) { o.innerHTML = ''; return; }
  const video = story.output === 'video', photo = story.output === 'photo';
  o.innerHTML = `<div class="st-fields">
    <label class="fld wide"><span>${esc(s.kind === 'text' ? t('Heading') : t('Caption'))}</span><input data-f="caption" maxlength="400" value="${esc(s.caption)}" placeholder="${esc(s.kind === 'text' ? t('Spring at the garden') : t('Beds ready for planting'))}"></label>
    ${s.kind === 'text' ? `<label class="fld wide"><span>${esc(t('Text under it'))}</span><textarea data-f="text" rows="3" maxlength="4000" placeholder="${esc(t('A line or two (optional)'))}">${esc(s.text)}</textarea></label>` : ''}
    ${video ? `<label class="fld"><span>${esc(t('Seconds'))}</span><input data-f="seconds" type="number" min="1" max="30" step="1" value="${s.seconds}"></label>` : ''}
    ${video && s.kind !== 'text' ? `<label class="chk"><input type="checkbox" data-f="zoom" ${s.zoom ? 'checked' : ''}> ${esc(t('Slow zoom'))}</label>` : ''}
    ${photo && s.kind !== 'text' ? `<div class="fld"><span>${esc(t('On the page'))}</span><div class="seg mini" role="radiogroup" aria-label="${esc(t('On the page'))}"><button role="radio" data-lay="full" aria-checked="${s.layout === 'full'}">${esc(t('Full page'))}</button><button role="radio" data-lay="half" aria-checked="${s.layout === 'half'}">${esc(t('Half page'))}</button></div></div>` : ''}
    <div class="st-move"><button class="iconbtn press" data-a="up" aria-label="${esc(t('Move scene up (Alt+Up)'))}" title="${esc(t('Move up (Alt+Up)'))}">${I.up}</button><button class="iconbtn press" data-a="down" aria-label="${esc(t('Move scene down (Alt+Down)'))}" title="${esc(t('Move down (Alt+Down)'))}">${I.down}</button><button class="iconbtn press" data-a="remove" aria-label="${esc(t('Remove scene (Delete)'))}" title="${esc(t('Remove (Delete)'))}">${I.trash}</button></div>
  </div>`;
}

// ---------------------------------------------------------------- changing the story
/** `one`: only the chosen scene changed, so only its line in the list is drawn again. */
function update(f: () => void, opts: { list?: boolean; all?: boolean; one?: boolean } = {}) {
  f(); keep();
  if (opts.all) render(); else { if (opts.one) renderItem(sel); else if (opts.list !== false) renderList(); void paintStage(); $('.st-len').textContent = lengthText(); }
}
function move(by: number) {
  const j = sel + by; if (!cur() || j < 0 || j >= story.scenes.length) return;
  update(() => { const [s] = story.scenes.splice(sel, 1); story.scenes.splice(j, 0, s); sel = j; }, { all: true });
}
function remove() {
  if (!cur()) return;
  // each removal can be brought back, latest first
  removed.push({ scene: cur(), at: sel }); if (removed.length > 50) removed.shift();
  update(() => { story.scenes.splice(sel, 1); sel = Math.max(0, Math.min(sel, story.scenes.length - 1)); }, { all: true });
  toast(t('Scene removed. Ctrl+Z brings it back.'));
}
function undoRemove() {
  const r = removed.pop(); if (!r) return;
  update(() => { story.scenes.splice(Math.min(r.at, story.scenes.length), 0, r.scene); sel = r.at; }, { all: true });
}
function insert(scenes: Scene[]) {
  // a story holds at most MAX_SCENES scenes (what a saved story keeps); the rest are said, never dropped in silence
  const room = MAX_SCENES - story.scenes.length;
  if (scenes.length > room) { toast(room > 0 ? t('A story holds up to {max} scenes: {added} of {count} were added.', { max: MAX_SCENES, added: room, count: scenes.length }) : t('A story holds up to {max} scenes. Remove some to add more.', { max: MAX_SCENES }), 'bad'); scenes = scenes.slice(0, Math.max(0, room)); }
  if (!scenes.length) return;
  update(() => { const at = story.scenes.length ? sel + 1 : 0; story.scenes.splice(at, 0, ...scenes); sel = at; }, { all: true });
}

/** A picture as a JPEG data URL, at most 2400 px on its long side. */
async function toJpeg(blob: Blob, say?: (said: string) => void): Promise<string> {
  const b = await createImageBitmap(await forPage(blob, 4000, say));
  const k = Math.min(1, 2400 / Math.max(b.width, b.height)), c = document.createElement('canvas');
  c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height); b.close();
  return c.toDataURL('image/jpeg', 0.88);
}

async function addPictures() {
  const files = await new Promise<File[]>(res => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = `${PHOTO_ACCEPT},image/*`; i.multiple = true;
    i.onchange = () => res([...(i.files ?? [])]); i.oncancel = () => res([]); openPicker(i);
  });
  const out: Scene[] = [], told: string[] = [];
  for (const f of files) {
    try { out.push(newScene('picture', { src: await toJpeg(f, s => { told.push(`${f.name}: ${s}`); }), caption: '' })); }
    catch { toast(t('{name} could not be read as a picture.', { name: f.name }), 'bad'); }
  }
  insert(out);
  if (told.length) toast(told.slice(0, 3).join(' ') + (told.length > 3 ? ` ${tn(told.length - 3, 'And {n} more like this.', 'And {n} more like this.')}` : ''), 'bad');
}

async function addPages() {
  const docs = controller.list();
  const v = await askForm(t('Add pages from a PDF'), [
    { k: 'select', id: 'doc', label: t('From'), value: state.activeDoc ?? (docs[0]?.id ?? 'file'), options: [...docs.map(d => [d.id, d.name] as [string, string]), ['file', t('Another PDF…')]] },
    { k: 'text', id: 'pages', label: t('Pages'), value: '1', placeholder: '1-3, 5' },
  ], t('Add'));
  if (!v) return;
  let id = String(v.doc), temp = false, count: number;
  if (id === 'file') {
    const [f] = await pickPdfs(false); if (!f) return;
    const no = await refusedOf(f.bytes, 'copy'); if (no) { toast(`${f.name}: ${no}`, 'bad'); return; }
    id = `story-${Date.now()}`; temp = true;
    try { count = (await renderer.sync(id, 1, f.bytes)).doc.pages.length; } catch (e) { toast(t('{name} could not be opened: {why}', { name: f.name, why: (e as Error).message }), 'bad'); return; }
  } else {
    try { insist(id, 'copy'); } catch (e) { toast((e as Error).message, 'bad'); return; }
    // drawings and documents typed in PDFBrick are laid onto the pages first, so they show
    const { drawings } = await import('../draw/store');
    if (drawings.isDirty(id)) { const { commitDrawings } = await import('../draw/commit'); await commitDrawings(id, 'editable', true); }
    const rev = controller.current(id); await renderer.sync(id, rev.id, rev.bytes); count = rev.pageCount;
  }
  try {
    let pages: number[];
    try { pages = parsePages(String(v.pages), count); } catch (e) { toast((e as Error).message, 'bad'); return; }
    const out: Scene[] = [], MAX = 60, failed: number[] = [];
    if (pages.length > MAX) toast(t('Up to {max} pages are added at a time: the first {max} of the {count} you picked now. Add pages again for the rest.', { max: MAX, count: pages.length }));
    for (const p of pages.slice(0, MAX)) {
      // a page that cannot be drawn is skipped and named, the others still come in
      try {
        const url = await renderer.page(id, p, 2);
        out.push(newScene('page', { src: await toJpeg(await (await fetch(url)).blob()), caption: '', zoom: false }));
      } catch { failed.push(p + 1); }
    }
    if (failed.length) toast(tn(failed.length, 'Page {pages} could not be drawn and was left out.', 'Pages {pages} could not be drawn and were left out.', { pages: failed.slice(0, 8).join(', ') + (failed.length > 8 ? '…' : '') }), 'bad');
    insert(out);
  } finally { if (temp) await renderer.close(id); }
}

// ---------------------------------------------------------------- making it
async function make() {
  if (!story.scenes.length) { toast(t('Add a scene first.'), 'bad'); return; }
  const name = (story.title.trim() || 'Story').replace(/[\\/:*?"<>|]+/g, ' ').trim();
  if (story.output === 'scroll') {
    const { storyHtml } = await import('./html');
    if (await download(`${name}.html`, new TextEncoder().encode(storyHtml(story)), 'text/html')) toast(t('Story page saved. It opens in any browser, even offline.'));
    return;
  }
  if (story.output === 'photo') {
    busy(true, t('Making the photo book…'), 0.3);
    try {
      const { photoBook } = await import('./book');
      const bytes = await photoBook(story);
      const { openFiles } = await import('../app/actions');
      const before = new Set(controller.list().map(d => d.id));
      await openFiles([{ name: `${name}.pdf`, bytes }]);
      // only the tab that just opened is marked unsaved
      const d = controller.list().find(x => !before.has(x.id)); if (d) d.savedRevisionId = null;
      /* (in a tab of its own it is in front already, and Story is the one behind) */
      toast(el?.classList.contains('tabbed') ? t('The PDF is open.') : t('Photo book made. It opened as a new tab behind Story; save it with Ctrl+S.'));
    } catch (e) { toast(t('The photo book could not be made: {why}', { why: (e as Error).message }), 'bad'); }
    finally { busy(false); }
    return;
  }
  // a very long video takes a long time to make: asked first
  const secs = totalSeconds(story);
  if (secs > 30 * 60 && !await ask(t('This video is {time} long and will take a long time to make (about as long as it plays, or longer).\n\nMake it anyway?', { time: fmtTime(secs) }))) return;
  let stop = false;
  busy(true, t('Making the video…'), 0, () => { stop = true; });
  try {
    const { makeVideo } = await import('./video');
    const r = await makeVideo(story, f => busy(true, t('Making the video… {pct}%', { pct: Math.round(f * 100) }), f), () => stop);
    if (!await download(`${name}.${r.ext}`, r.bytes, r.type)) return;
    const mb = (r.bytes.length / 1048576).toFixed(1);
    toast(r.ext === 'webm' ? t('Video saved ({mb} MB, WebM: this PC has no MP4 encoder).', { mb }) : t('Video saved ({mb} MB).', { mb }));
  } catch (e) { if ((e as Error).message !== 'cancelled') toast(t('The video could not be made: {why}', { why: (e as Error).message }), 'bad'); }
  finally { busy(false); }
}

let onCancel: (() => void) | null = null;
function busy(on: boolean, msg = '', f = 0, cancel?: () => void) {
  if (!el) return;
  const b = $('.st-busy'); b.hidden = !on;
  if (!on) { onCancel = null; return; }
  if (cancel) onCancel = cancel;
  $('.st-msg').textContent = msg;
  $<HTMLElement>('.st-busy .bar i').style.transform = `scaleX(${f.toFixed(3)})`;
  const c = $('[data-a="cancel"]'); c.hidden = !onCancel;
  if (onCancel && !b.contains(document.activeElement)) c.focus();
}

/** Plays the video in the preview, in real time, from the selected scene. */
function preview() {
  if (playing) { playing.stop = true; return; }
  const p = { stop: false }; playing = p;
  const btn = $('[data-a="preview"]'); btn.innerHTML = `${I.stop}<span>${esc(t('Stop'))}</span>`;
  const scenes = story.scenes.slice(sel), t0 = performance.now();
  const starts: number[] = []; let acc = 0; for (const s of scenes) { starts.push(acc); acc += s.seconds; }
  const tick = async () => {
    const time = (performance.now() - t0) / 1000;
    if (p.stop || time >= acc || !el) { playing = null; if (el) { btn.innerHTML = `${I.play}<span>${esc(t('Preview'))}</span>`; void paintStage(); } return; }
    const i = Math.max(0, starts.findIndex((st, k) => time >= st && time < st + scenes[k].seconds));
    await paintStage((time - starts[i]) / scenes[i].seconds, scenes[i]);
    requestAnimationFrame(() => void tick());
  };
  void tick();
}

// ---------------------------------------------------------------- input: mouse, touch, pen, keys
function wire() {
  const root = el!;
  root.addEventListener('click', e => {
    const tg = e.target as HTMLElement;
    const a = tg.closest<HTMLElement>('[data-a]')?.dataset.a;
    const out = tg.closest<HTMLElement>('[data-out]')?.dataset.out as Output | undefined;
    const gl = tg.closest<HTMLElement>('[data-g]');
    const lay = tg.closest<HTMLElement>('[data-lay]')?.dataset.lay as 'full' | 'half' | undefined;
    const item = tg.closest<HTMLElement>('.st-item');
    if (out) { story.output = out; keep(); render(); return; }
    if (gl) { (story as unknown as Record<string, string>)[gl.dataset.g!] = gl.dataset.v!; keep(); render(); return; }
    if (lay && cur()) { update(() => { cur().layout = lay; }); renderOpts(); return; }
    if (item && !tg.closest('[data-grip]')) { sel = Number(item.dataset.i); renderList(); renderOpts(); void paintStage(); return; }
    if (a === 'close') close();
    if (a === 'pics') void addPictures();
    if (a === 'text') insert([newScene('text', { caption: t('Heading') })]);
    if (a === 'page') void addPages();
    if (a === 'up') move(-1);
    if (a === 'down') move(1);
    if (a === 'remove') remove();
    if (a === 'make') void make();
    if (a === 'preview') preview();
    if (a === 'cancel') onCancel?.();
  });
  root.addEventListener('input', e => {
    const t = e.target as HTMLInputElement, f = t.dataset.f; if (!f) return;
    if (f === 'title') { story.title = t.value; keep(); return; }
    const s = cur(); if (!s) return;
    if (f === 'caption') update(() => { s.caption = t.value; }, { one: true });
    if (f === 'text') update(() => { s.text = t.value; }, { one: true });
    if (f === 'seconds') { const n = readSeconds(t.value); if (n !== null) update(() => { s.seconds = n; }, { one: true }); }
    if (f === 'zoom') update(() => { s.zoom = t.checked; }, { one: true });
  });
  // a seconds value outside 1 to 30 is not kept, so the field goes back to what the scene holds
  root.addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.f === 'seconds') { const s = cur(); if (s) t.value = String(s.seconds); }
  });
  // Keyboard: the scene list works like a list box.
  $('.st-list').addEventListener('keydown', e => {
    const k = e.key;
    if (e.altKey && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); move(k === 'ArrowUp' ? -1 : 1); $('.st-list').focus(); return; }
    if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'Home' || k === 'End') {
      e.preventDefault();
      sel = k === 'Home' ? 0 : k === 'End' ? story.scenes.length - 1 : Math.max(0, Math.min(story.scenes.length - 1, sel + (k === 'ArrowUp' ? -1 : 1)));
      renderList(); renderOpts(); void paintStage(); return;
    }
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); remove(); }
    if (k === 'Enter') { e.preventDefault(); root.querySelector<HTMLInputElement>('[data-f="caption"]')?.focus(); }
    if (k === ' ' && story.output === 'video') { e.preventDefault(); preview(); }
  });
  root.addEventListener('keydown', e => {
    const typing = (e.target as HTMLElement).matches('input, textarea');
    if (e.key === 'Escape' && !typing) { e.stopPropagation(); if (playing) playing.stop = true; else if (!root.classList.contains('tabbed')) close(); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); e.stopPropagation(); undoRemove(); }
  });
  // Drag a scene by its grip to reorder (mouse, finger or pen).
  $('.st-list').addEventListener('pointerdown', e => {
    const grip = (e.target as HTMLElement).closest<HTMLElement>('[data-grip]'); if (!grip) return;
    e.preventDefault();
    const list = $('.st-list'), from = Number(grip.dataset.grip);
    const item = grip.closest<HTMLElement>('.st-item')!; item.classList.add('dragging');
    list.setPointerCapture(e.pointerId);
    let to = from;
    const onMove = (ev: PointerEvent) => {
      const items = [...list.querySelectorAll<HTMLElement>('.st-item')];
      to = items.findIndex(it => { const r = it.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; });
      if (to < 0) to = items.length - 1; else if (to > from) to--;
      const m = dropMark(from, to, items.length);
      items.forEach((it, i) => { it.classList.toggle('drop-before', !!m && !m.after && i === m.i); it.classList.toggle('drop-after', !!m && m.after && i === m.i); });
    };
    const onUp = () => {
      list.removeEventListener('pointermove', onMove); list.removeEventListener('pointerup', onUp); list.removeEventListener('pointercancel', onUp);
      item.classList.remove('dragging');
      if (to !== from) update(() => { const [s] = story.scenes.splice(from, 1); story.scenes.splice(to, 0, s); sel = to; }, { all: true });
      else renderList();
    };
    list.addEventListener('pointermove', onMove); list.addEventListener('pointerup', onUp); list.addEventListener('pointercancel', onUp);
  });
}
