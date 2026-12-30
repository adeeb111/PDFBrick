// The window's part of rights files: what is asked, which open tabs came from a rights server, and closing one when its
// access ends (rights/client.ts does the asking). Loaded only when such a file is opened or made.
import * as C from '../rights/client';
import type { Sealed } from '../rights/format';
import { forgetRights, rightsOf, setRights } from '../core/rights';
import { controller, onRefresh, refresh, state } from './state';
import { ask, askForm } from './form';
import { toast } from './dom';
import { currentLang, t } from '../i18n/i18n';

export const asks: C.Asks = {
  trust: server => ask(t('This document is protected by a rights server.\n\n{server}\n\nSign in to it only if you know this address. Your name and password go there.', { server }), t('Go on')),
  signIn: async (server, said) => {
    const v = await askForm('Sign in to the rights server', [
      { k: 'text', id: 'name', label: 'Name', value: '', required: true },
      { k: 'text', id: 'password', label: 'Password', value: '', password: true, required: true },
    ], 'Sign in', said ? `${said}\n${server}` : server);
    return v && { name: String(v.name), password: String(v.password) };
  },
  code: async (server, said) => {
    const v = await askForm('Code from your phone', [
      { k: 'text', id: 'code', label: 'Code', value: '', required: true },
      { k: 'note', text: 'Open the authenticator app on your phone. No phone? Type one of your codes on paper.' },
    ], 'Sign in', said ? `${said}\n${server}` : server);
    return v && String(v.code);
  },
  how: async (server, company) => {
    const v = await askForm('Sign in to the rights server', [{ k: 'select', id: 'how', label: 'Sign in with', value: 'company', options: [['company', company], ['own', t('A name and password of this server')]] }], 'Go on', server);
    return v && (v.how === 'company' ? 'company' : 'own');
  },
  compare: async (url, code, again) => {
    if (!again) { if (!await ask(t('Your browser opens to sign in.\n\nCode: {code}\n\nSay yes there only if it shows the same code.', { code }), t('Open the browser'))) return false; await (await import('./native')).openPdfLink(url); }
    return ask(again ? t('Not signed in yet. Finish it in the browser, then press Go on.\n\nCode: {code}', { code }) : t('Finish the sign-in in your browser, then press Go on.\n\nCode: {code}', { code }), t('Go on'));
  },
};

interface Tab { /** asked to sign in again: once, and not again after no */ asked?: boolean; o: C.Opened; lastYes: number; timer?: ReturnType<typeof setTimeout> }
const tabs = new Map<string, Tab>();
export const isRightsDoc = (docId: string) => tabs.has(docId);

/** Opens it, or says why not. Null: not opened. */
export async function openRights(name: string, s: Sealed): Promise<C.Opened | null> {
  if (!C.canUse()) { toast(t('{name} is protected by a rights server. Open it in the PDFBrick app on a computer.', { name }), 'bad'); return null; }
  for (;;) try {
    const o = await C.openSealed(s, asks);
    if (o?.offline) toast(t('{name} opened without the server. It can be read this way until {when}.', { name, when: new Date(o.licence.offlineUntil! - o.skew).toLocaleString(currentLang()) }));
    if (o?.unkept) toast(t('This computer has no password store, so {name} opens only with the server.', { name }));
    return o;
  } catch (e) {
    const who = C.signedInAs(s.header.server)?.name;
    /* (signed in as someone who may not open it: perhaps they have another account) */
    if (who && e instanceof C.RightsError && ['no-access', 'revoked', 'expired'].includes(e.code)) {
      const said = `${t('{name} could not be opened: {reason}', { name, reason: e.message })}\n\n${t('You are signed in as {who}.', { who })}`;
      if (!await ask(said, t('Use another account'))) return null;
      await C.signOut(s.header.server); continue;
    }
    toast(t('{name} could not be opened: {reason}', { name, reason: e instanceof C.RightsError ? e.message : t('the file was changed or is damaged.') }), 'bad');
    return null;
  }
}

/** The tab a rights document opened in: its rights count from here, and the server is asked again while it is open. */
export function watch(docId: string, o: C.Opened) {
  tabs.set(docId, { o, lastYes: Date.now() });
  setRights(docId, o.rights); showMark();
  next(docId);
  /* (opened without the server: it is asked at once, in case it is there after all) */
  if (o.offline) void look(docId);
}

/** The reader's name over the whole window while a document that asks for it is in front: every view is covered, and a
 *  picture of the screen says whose it was. It takes no clicks. */
function showMark() {
  const name = state.activeDoc && tabs.has(state.activeDoc) ? rightsOf(state.activeDoc).mark : undefined, was = document.querySelector<HTMLElement>('.readermark');
  if (!name) { was?.remove(); return; }
  const text = `${name}  ${new Date().toLocaleDateString(currentLang())}`, box = was ?? document.createElement('div'), at = document.fullscreenElement ?? document.body;
  if (box.dataset.text !== text) {
    const safe = text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), w = Math.max(260, [...text].length * 11 + 80);
    box.className = 'readermark'; box.setAttribute('aria-hidden', 'true'); box.dataset.text = text;
    box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483000;background-repeat:repeat';
    box.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${Math.round(w * 0.62)}"><text x="50%" y="50%" text-anchor="middle" transform="rotate(-28 ${w / 2} ${w * 0.31})" font-family="system-ui,sans-serif" font-size="19" font-weight="600" fill="#808080" fill-opacity=".22">${safe}</text></svg>`)}")`;
  }
  if (box.parentElement !== at) at.append(box);
}
if (typeof document !== 'undefined') { onRefresh(() => showMark()); document.addEventListener('fullscreenchange', showMark); }
export function forget(docId: string) { clearTimeout(tabs.get(docId)?.timer); tabs.delete(docId); forgetRights(docId); showMark(); }

function next(docId: string) {
  const tab = tabs.get(docId); if (!tab) return;
  clearTimeout(tab.timer);
  /* (at its end at the latest, so nothing stays on screen past it) */
  const { until, offlineUntil, recheck } = tab.o.licence, ends = [until, offlineUntil].filter((x): x is number => x !== null).map(x => x - tab.o.skew - Date.now());
  tab.timer = setTimeout(() => void look(docId), Math.max(1000, Math.min(recheck * 1000, ...ends.filter(x => x > -1000).map(x => x + 500))));
}
async function look(docId: string) {
  const tab = tabs.get(docId); if (!tab) return;
  const r = await C.askAgain(tab.o, tab.lastYes);
  /* (closed by the person while the server was asked) */
  if (tabs.get(docId) !== tab) return;
  if (r.then === 'end') { await close(docId, r.why); return; }
  if (r.yes) { tab.lastYes = Date.now(); tab.asked = false; }
  /* (signed out by the server, after half a day for one: asked for while the document stays open, so no work is lost) */
  if (r.signIn && !tab.asked) { tab.asked = true; void C.signIn(tab.o.header.server, asks, t('Sign in again to go on with {name}.', { name: controller.list().find(d => d.id === docId)?.name ?? '' })).then(yes => (yes ? look(docId) : undefined)).catch(e => toast((e as Error).message, 'bad')); }
  setRights(docId, r.rights); refresh('chrome', 'workspace', 'doc', 'status');
  next(docId);
}
async function close(docId: string, why: string) {
  const name = controller.list().find(d => d.id === docId)?.name ?? '', { closeDoc } = await import('./actions'), { drawings } = await import('../draw/store');
  const lost = controller.isDirty(docId) || drawings.isDirty(docId);
  /* (what was not saved can be kept as it would have been saved: protected, for whoever may open it) */
  const tab = tabs.get(docId), kept = lost && tab ? await (await import('../draw/commit')).bytesOnScreen(docId).then(b => C.sealAgain(tab.o, b)).catch(() => null) : null;
  await closeDoc(docId, true);
  forget(docId);
  /* (the last file: the start screen, as when a person closes it) */
  if (!controller.list().length && state.workspace !== 'settings') { state.atStart = true; state.workspace = 'home'; refresh('chrome', 'workspace', 'doc', 'search', 'status'); }
  toast([t('{name} was closed.', { name }), why, ...(lost && !kept ? [t('Changes you had not saved are not kept.')] : [])].join(' '), 'bad');
  const offer = `${t('{name} was closed.', { name })} ${why}\n\n${t('You had changes that were not saved. They can be saved as a protected copy, which opens for people who have access.')}`;
  if (kept && await ask(offer, t('Save a protected copy'))) {
    try { await (await import('./native')).saveAsPath(name.replace(/(\.pdf)?$/i, ` (${t('unsaved changes')}).pdf`), kept); } catch (e) { toast(t('Not saved: {error}', { error: (e as Error).message }), 'bad'); }
  }
}
/* a computer that slept past a check, or a window that was away, asks as soon as it is back */
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!document.hidden) for (const [id, tab] of tabs) if (Date.now() - tab.lastYes > tab.o.licence.recheck * 1000) void look(id); });

/** What Save writes for a rights document: the same document protected as before, never its plain bytes. */
export async function forSaving(docId: string, pdf: Uint8Array): Promise<Uint8Array> { const tab = tabs.get(docId); if (!tab) throw new Error(t('This document was closed.')); return C.sealAgain(tab.o, pdf); }
