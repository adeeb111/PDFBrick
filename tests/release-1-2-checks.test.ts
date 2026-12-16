// @vitest-environment happy-dom
// Found while checking 1.2.0 in the installed app: Ask could not read an open Word or PowerPoint file, and a file opened
// from Explorer went behind Sheets or a website without a word.
import { describe, it, expect, vi, afterEach } from 'vitest';

const H = vi.hoisted(() => ({ loaded: new Map<string, number>(), rev: { id: 4, bytes: new Uint8Array([1]), pageCount: 2 } }));
vi.mock('../src/app/state', async orig => ({
  ...(await orig<typeof import('../src/app/state')>()),
  state: { activeDoc: 'd1', atStart: false, currentPage: 0, workspace: 'home', prefs: {}, search: {} },
  controller: { list: () => [{ id: 'd1', name: 'letter.pdf' }], get: () => ({ id: 'd1', name: 'letter.docx' }), current: () => H.rev },
  renderer: {
    sync: async (id: string, rev: number) => { H.loaded.set(id, rev); },
    pageText: async (id: string, p: number) => { if (H.loaded.get(id) !== H.rev.id) throw new Error('Document is not loaded'); return `version ${H.rev.id}, page ${p + 1}`; },
  },
}));

import { hereNow, notFound } from '../src/agent/chat-ui';
import { createEngine } from '../src/mindbot/engine';
import { remoteFrom, askFrom } from '../src/mindbot/remote';
import { offerBehind } from '../src/app/actions';

afterEach(() => { document.body.innerHTML = ''; });
const layer = (cls: string, onClose: (el: HTMLElement) => void) => {
  const el = document.createElement('div'); el.className = cls; el.innerHTML = '<button data-c="close">Close</button>';
  el.querySelector('button')!.addEventListener('click', () => onClose(el)); document.body.append(el); return el;
};
const toasts = () => [...document.querySelectorAll<HTMLElement>('.toast:not(.leaving)')];
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

describe('Ask reads the file in front', () => {
  it('one the PDF engine has not drawn yet (Word and PowerPoint open in Edit)', async () => {
    expect(await (await hereNow())!.text(1)).toBe('version 4, page 2');
  });
  it('as it is now, not as it was when it was last drawn', async () => {
    H.rev = { ...H.rev, id: 5 };
    expect(await (await hereNow())!.text(0)).toBe('version 5, page 1');
  });
});

describe('MindBot says nothing was found', () => {
  it('in words Ask knows, so a question asked again in other words can still be learned from', async () => {
    const kept = new Map<string, string>(), store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), keys: (p: string) => [...kept.keys()].filter(k => k.startsWith(p)) };
    const src = { docs: async () => [{ path: 'C:/W/notes.txt', name: 'notes.txt', units: [{ where: 'Line 1', text: 'We met the plumber on Monday.' }] }], attached: [], model: false } as never;
    const { reply } = await createEngine(remoteFrom(src), { store } as never).respond(askFrom('what is the wifi password?', src), src);
    expect(reply.kind === 'none' && notFound(reply.text)).toBe(true);
  });
});

describe('a file opened from Explorer behind a full-window view', () => {
  it('is said, and Show it closes what is in front', async () => {
    layer('sheetapp', el => el.remove()); const top = layer('webview', el => el.remove());
    offerBehind(top, 'other', []);
    expect(toasts()[0].innerText ?? toasts()[0].textContent).toContain('letter.docx is open behind this screen.');
    toasts()[0].querySelector<HTMLButtonElement>('.toast-act')!.click();
    await wait(600);
    expect(document.querySelector('.sheetapp, .webview')).toBeNull();
  });
  it('a view that stays open (its question was cancelled) is left, and so are those under it', async () => {
    layer('sheetapp', el => el.remove()); const top = layer('webview', () => undefined);
    offerBehind(top, 'other', []);
    toasts()[0].querySelector<HTMLButtonElement>('.toast-act')!.click();
    await wait(500);
    expect(document.querySelectorAll('.sheetapp, .webview').length).toBe(2);
  });
  it('says nothing when no view is in front, or the file opened in a view of its own', () => {
    offerBehind(null, 'other', []);
    const was = layer('sheetapp', el => el.remove()); layer('webview', el => el.remove());
    offerBehind(was, 'other', []);
    expect(toasts().length).toBe(0);
  });
});
