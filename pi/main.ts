// PDFBrick for a Raspberry Pi with a small touch screen: Word, Excel, PowerPoint, Draw, Notes and Scan, in English.
// The editors are the ones PDFBrick has on a phone (src/mobile); this is the small start around them. Built by
// npm run pi (pi/vite.config.ts), which also says what is left out.
import '../src/core/pdf-lib-limits';
import '@fontsource-variable/inter';
import '../src/styles.css';
import '../src/ui/workspaces.css';
import '../src/mobile/mobile.css';
import './pi.css';
import { state, renderer, controller } from '../src/app/state';
import { useSaveCheck } from '../src/draw/pdf';
import { checkCandidate, checkPairs } from '../src/core/verify';
import { applyPrefs } from '../src/ui/settings';
import { mountShell } from '../src/app/shell';
import { wireController, openFiles } from '../src/app/actions';
import { wireKeys } from '../src/app/keys';
import { watchMenus } from '../src/app/fit-menus';
import { mountMobile, startMake } from '../src/mobile/shell';
import { useTable } from '../src/i18n/say';
import { chooseFiles, readFiles, toast } from '../src/app/dom';
import { muteAsk } from '../src/ai/switch';
import { home } from './home';
import { giveByItself } from './keep';
import { doesWork } from './ask';
import { ACCEPT, PHOTOS, opens } from './files';
import { WORDS } from './words';
import { BUNDLED, FALLBACK } from '../src/text/fonts';
import { leftOut } from '../src/mobile/alltools';
import { DEAD } from './left-out';

document.documentElement.lang = 'en';
document.documentElement.dataset.web = 'true';
document.body.classList.add('pi');
useTable('en', WORDS);
muteAsk(true);
for (const k of DEAD) leftOut.add(k);
/* the fonts that come with this version (pi/vite.config.ts), so none is offered or fetched that is not there */
const LATIN = /^(?:Noto Sans|Noto Serif|Noto Sans Mono|Carlito|Caladea)$/;
BUNDLED.splice(0, BUNDLED.length, ...BUNDLED.filter(f => LATIN.test(f.family)));
FALLBACK.splice(0, FALLBACK.length, ...FALLBACK.filter(f => LATIN.test(f)));
/* a save is checked before it is kept, as in the whole app */
useSaveCheck((before, after, pages, same, words) => checkCandidate(renderer as never, before, after, pages, same, words));
controller.useChangeCheck((before, after, pages, pairs, stop) => checkPairs(renderer as never, before, after, pages, pairs, undefined, stop));
applyPrefs(state.prefs);
wireController();
mountShell(document.getElementById('app')!);
mountMobile({ home, kinds: ['doc', 'xls', 'ppt', 'pdf'] });
wireKeys();
watchMenus();
giveByItself();
if (parent !== self) doesWork();
/* a cell is mostly a number: keys drawn by the program this page stands in come up as a number pad */
document.addEventListener('focusin', e => { const f = e.target as HTMLElement; if (f.matches?.('.phs .finput')) f.dataset.keys = 'num'; }, true);
/* a touch chooses a cell; a second one on it brings the keys, and with the keys up they stay for the next cell */
let was = '', typing = false;
const cellOf = () => document.querySelector('.phs .fref')?.textContent ?? '';
document.addEventListener('pointerdown', e => { if ((e.target as Element).closest?.('.phs .grid')) { was = cellOf(); typing = !!document.activeElement?.matches('.phs .finput'); } }, true);
document.addEventListener('click', e => {
  const g = (e.target as Element).closest?.('.phs .grid'), f = document.querySelector<HTMLTextAreaElement>('.phs .finput');
  if (!g || !f || f.readOnly || (e.target as Element).closest('.ch, .rh, button, input')) return;
  if (document.activeElement !== f && (typing || cellOf() === was)) { f.focus({ preventScroll: true }); f.select(); }
});

/** Only what this version can open; anything else is named, not half opened. */
async function open(files: File[]) {
  const good = files.filter(f => opens(f.name)), other = files.filter(f => !opens(f.name));
  if (other.length) toast(`${other.slice(0, 3).map(f => f.name).join(', ')}: this PDFBrick opens Word, Excel, PowerPoint and PDF files.`, 'bad');
  if (good.length) await openFiles(await readFiles(good));
}
/* files let go on the page, or given to it by the program it stands in */
document.addEventListener('drop', e => {
  if (!e.dataTransfer?.files.length || (e.target as Element | null)?.closest?.('.ork-frame, .sheetapp')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  void open([...e.dataTransfer.files]);
}, true);
document.addEventListener('click', e => {
  const k = (e.target as Element).closest<HTMLElement>('[data-pi]')?.dataset.pi;
  if (k === 'open') void chooseFiles(ACCEPT, false).then(open);
  if (k === 'scan') void scan();
});
/** Scan: photos of paper, made straight and clean, as one PDF. The photos are picked: there is no camera here. */
async function scan() {
  const files = await chooseFiles(PHOTOS, true);
  if (files.length) await (await import('../src/phone/scan')).openScanner(files);
}
/* a link inside a document is never followed: there is nowhere to go from here */
document.addEventListener('click', e => { const a = (e.target as Element | null)?.closest?.('a[href]'); if (a) e.preventDefault(); }, true);

/** The address may ask for something new: #open=write, sheets, slides, draw, notes or scan. */
function fromAddress() {
  const id = /^#open=(\w+)$/.exec(location.hash)?.[1]; if (!id) return;
  history.replaceState(null, '', location.pathname + location.search);
  if (id === 'scan') { void scan(); return; }
  if (!['write', 'sheets', 'slides', 'draw', 'notes'].includes(id)) return;
  void startMake(id);
  if (id === 'write') readyToType();
}
/** A new document opens with the caret in it, so the keys are up and the first tap is a letter. */
function readyToType() {
  const until = Date.now() + 30_000;
  const look = () => {
    const f = document.querySelector<HTMLElement>('.phw[data-view="text"] .frames .ork-frame');
    if (f && !document.querySelector('.mob:not([hidden])')) { if (!f.contains(document.activeElement)) f.focus({ preventScroll: true }); return; }
    if (Date.now() < until) setTimeout(look, 100);
  };
  setTimeout(look, 100);
}
document.addEventListener('click', e => { if ((e.target as Element).closest('[data-make="write"]')) readyToType(); }, true);
fromAddress();
addEventListener('hashchange', fromAddress);

/* the editors are fetched while the start page is looked at, one after the other, so the first tap does not wait for them */
requestIdleCallback(() => void (async () => {
  await import('../src/office/newfile'); await import('../src/workspaces/edit'); await import('../src/mobile/writer'); await import('../src/office/docx-io');
  await import('../src/office/sheet'); await import('../src/mobile/sheets');
})().catch(() => { /* fetched when asked for */ }), { timeout: 1500 });
