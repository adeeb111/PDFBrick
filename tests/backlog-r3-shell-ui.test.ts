// @vitest-environment happy-dom
// Round-3 backlog, shell group: Escape and arrow keys in menus, studios and the phone editors, the file-tab strip,
// the Workflow run log and the Add password brick's settings.
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../src/app/state', () => ({ renderer: {}, state: { activeDoc: null, workspace: 'home', prefs: {}, search: {} }, controller: { list: () => [], current: () => ({ bytes: new Uint8Array() }), get: () => ({ name: 'a.pdf' }) }, refresh: () => {}, onRefresh: () => {} }));
vi.mock('../src/app/actions', () => ({ pathOf: () => undefined, closeDoc: () => undefined }));
const chat = vi.hoisted(() => ({ opened: 0 }));
vi.mock('../src/agent/chat-ui', () => ({ toggleChat: () => { chat.opened++; } }));
const asked: string[] = [];
let answer = false;
vi.mock('../src/app/form', async orig => ({ ...(await orig<typeof import('../src/app/form')>()), ask: async (q: string) => { asked.push(q); return answer; } }));

import { toast, redrawStrip } from '../src/app/dom';
import { studioEscape } from '../src/app/print';
import { tabMenu } from '../src/app/pins';
import { showResult } from '../src/ui/result';
import { hintBtn, wireHints } from '../src/ui/hint';
import { showSave, closePopupsOnOutside } from '../src/ui/phonetop';
import { mayLeaveScan, squareToQuad } from '../src/phone/scan';
import { gripReach, edEscape } from '../src/mobile/pageedit';
import { fillLog, escapeClears } from '../src/workflow/studio';
import { sessionPasswords, pwFields, takePw } from '../src/workflow/steps';

afterEach(() => { document.body.innerHTML = ''; asked.length = 0; answer = false; });
const esc = (on: EventTarget = document.body) => { const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }); on.dispatchEvent(e); return e; };
const key = (k: string, on: EventTarget) => { const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }); on.dispatchEvent(e); return e; };
const toasts = () => document.querySelectorAll('.toasts .toast:not(.leaving)').length;

describe('one Escape closes one thing', () => {
  it('H5-1: Print Studio leaves Escape to its print queue while the queue is open, wherever focus is', () => {
    const e = new KeyboardEvent('keydown', { key: 'Escape' });
    expect(studioEscape(e)).toBe(true);
    document.body.innerHTML = '<div class="dialog-wrap"><div class="dialog pqueue"></div></div>';
    expect(studioEscape(e)).toBe(false);
  });
  it('H5-15, H5-16: the tab menu takes its Escape (the toast stays) and moves with the arrows', async () => {
    toast('Saved.');
    await tabMenu('d1', 10, 10);
    const m = document.querySelector('.tabmenu')!;
    const items = [...m.querySelectorAll<HTMLButtonElement>('button:not([disabled])')];
    expect(items.length).toBeGreaterThan(0);
    items[0].focus();
    key('End', items[0]);
    expect(document.activeElement).toBe(items.at(-1));
    key('ArrowDown', document.activeElement!);
    expect(document.activeElement).toBe(items[0]);
    const e = esc(items[0]);
    expect(e.defaultPrevented).toBe(true);
    expect(document.querySelector('.tabmenu')).toBeNull();
    expect(toasts()).toBe(1);
  });
  it('H5-15: an open hint takes its Escape, and the toast stays', () => {
    wireHints();
    document.body.insertAdjacentHTML('beforeend', hintBtn('What this does', 'More'));
    toast('Saved.');
    (document.querySelector('[data-hint]') as HTMLElement).click();
    expect(esc().defaultPrevented).toBe(true);
    expect(toasts()).toBe(1);
  });
  it('a hint closed again before the next frame stays closed (it was left shown for good)', async () => {
    wireHints();
    document.body.insertAdjacentHTML('beforeend', `<div>${hintBtn('What this does', 'More')}</div><p class="else">x</p>`);
    (document.querySelector('[data-hint]') as HTMLElement).click();
    (document.querySelector('.else') as HTMLElement).click();
    await new Promise(r => setTimeout(r, 60));
    expect(document.getElementById('hint-tip')!.classList.contains('on')).toBe(false);
    /* and a tip opened normally still shows, and closes */
    (document.querySelector('[data-hint]') as HTMLElement).click();
    await new Promise(r => setTimeout(r, 60));
    expect(document.getElementById('hint-tip')!.classList.contains('on')).toBe(true);
    (document.querySelector('.else') as HTMLElement).click();
    expect(document.getElementById('hint-tip')!.classList.contains('on')).toBe(false);
  });
  it('H5-15: the result card stays when a dialog already took the Escape', () => {
    showResult('Smaller', [{ label: 'Before', value: 2, text: '2 MB' }]);
    const box = document.createElement('div');
    box.addEventListener('keydown', e => e.preventDefault());
    document.body.append(box);
    esc(box);
    expect(document.querySelector('.resultcard')).not.toBeNull();
    esc();
    expect(document.querySelector('.resultcard')).toBeNull();
  });
});

describe('file tabs', () => {
  it('H5-2: drawing the strip again keeps its scroll and brings the selected tab into view', () => {
    const strip = document.createElement('div'); document.body.append(strip);
    strip.innerHTML = '<div role="tab">a</div>';
    strip.scrollLeft = 40;
    const seen = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => undefined);
    redrawStrip(strip, '<div role="tab" aria-selected="false">a</div><div role="tab" aria-selected="true" id="b">b</div>');
    expect(strip.scrollLeft).toBe(40);
    expect(seen.mock.contexts[0]).toBe(document.getElementById('b'));
    seen.mockRestore();
  });
});

describe('Scan Studio', () => {
  it('H5-5: Cancel and Escape ask before scanned pages go', async () => {
    expect(await mayLeaveScan(0)).toBe(true);
    expect(asked).toEqual([]);
    expect(await mayLeaveScan(3)).toBe(false);
    expect(asked.length).toBe(1);
    answer = true;
    expect(await mayLeaveScan(3)).toBe(true);
  });
  it('T93-2: three corners on one line are refused, not drawn black', () => {
    expect(() => squareToQuad([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 200, y: 0 }, { x: 300, y: 0 }])).toThrow(/one line/);
    expect(() => squareToQuad([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }])).not.toThrow();
  });
});

describe('Workflow Studio', () => {
  const log = (top: number) => {
    const l = document.createElement('pre');
    let st = top;
    Object.defineProperty(l, 'scrollHeight', { get: () => 1000 });
    Object.defineProperty(l, 'clientHeight', { get: () => 100 });
    Object.defineProperty(l, 'scrollTop', { get: () => st, set: v => { st = Math.min(v, 900); } });
    return l;
  };
  it('H5-6: the run log follows new lines only while it is at its end', () => {
    const atEnd = log(900); fillLog(atEnd, 'a\nb\n'); expect(atEnd.scrollTop).toBe(900);
    const reading = log(300); fillLog(reading, 'a\nb\n'); expect(reading.scrollTop).toBe(300);
    expect(reading.textContent).toBe('a\nb\n');
  });
  it('H5-7: Escape in the Ask bar empties it instead of closing the studio; an empty bar lets it close', () => {
    const bar = document.createElement('div'); bar.innerHTML = '<input data-ask value="merge these">'; document.body.append(bar);
    const name = document.createElement('input'); name.value = 'My workflow'; document.body.append(name);
    const input = bar.querySelector('input')!;
    const e1 = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }); Object.defineProperty(e1, 'target', { value: input });
    expect(escapeClears(e1, bar)).toBe(true);
    expect(input.value).toBe('');
    const e2 = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }); Object.defineProperty(e2, 'target', { value: input });
    expect(escapeClears(e2, bar)).toBe(false);
    const e3 = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }); Object.defineProperty(e3, 'target', { value: name });
    expect(escapeClears(e3, bar)).toBe(false);
    expect(name.value).toBe('My workflow');
  });
  it('H5-14: the Add password settings say when a password is typed, keep it on an empty box, and can forget it', () => {
    sessionPasswords.delete('f1');
    expect(pwFields('f1')).toEqual([]);
    takePw('f1', { pw: 'secret' });
    expect(pwFields('f1').map(f => f.k)).toEqual(['note', 'check']);
    takePw('f1', { pw: '' });
    expect(sessionPasswords.get('f1')).toBe('secret');
    takePw('f1', { pw: '', _forget: true });
    expect(sessionPasswords.has('f1')).toBe(false);
  });
});

describe('phone editors', () => {
  it('H5-12: Escape cancels the page editor unless a sheet over it took the key', () => {
    expect(edEscape(new KeyboardEvent('keydown', { key: 'Escape' }))).toBe(true);
    document.body.innerHTML = '<div class="mb-sheetwrap"></div>';
    expect(edEscape(new KeyboardEvent('keydown', { key: 'Escape' }))).toBe(false);
  });
  it('H5-17: the Save list takes the focus when shown and moves with the arrows', () => {
    closePopupsOnOutside();
    document.body.innerHTML = '<div><button data-ph="save">Save</button><div class="phsave" hidden><button>PDF</button><button>Word</button><button>Picture</button></div></div>';
    const list = document.querySelector<HTMLElement>('.phsave')!, bs = [...list.querySelectorAll('button')];
    showSave(list, true);
    expect(document.activeElement).toBe(bs[0]);
    key('ArrowUp', bs[0]);
    expect(document.activeElement).toBe(bs[2]);
    key('Home', bs[2]);
    expect(document.activeElement).toBe(bs[0]);
  });
  it('H5-24: the signature grip answers a finger 22 px around it, at any page scale', () => {
    expect(gripReach(595, 374)).toBeCloseTo(22 * 595 / 374, 6);
    expect(gripReach(595, 374) * 374 / 595).toBeCloseTo(22, 6);
  });
});

describe('right to left', () => {
  it('H7-6: the chat bubbles\' tails and the Ask header\'s padding follow the reading direction', async () => {
    const css = (await import('node:fs')).readFileSync('src/ui/workspaces.css', 'utf8');
    const rule = (sel: string) => new RegExp(`^${sel.replace(/\./g, '\\.')} \\{([^}]*)\\}`, 'm').exec(css)?.[1] ?? '';
    expect(rule('.msg.mine')).toContain('border-end-end-radius: 4px');
    expect(rule('.msg.them')).toContain('border-end-start-radius: 4px');
    expect(rule('.msg.mine') + rule('.msg.them')).not.toMatch(/border-radius: \d+px \d+px/);
    expect(rule('.askpanel header')).toContain('padding-inline: 16px 10px');
  });
});

describe('Ask', () => {
  it('H6-3: Ctrl+. opens Ask with the suggestions setting off, as the how-to says', async () => {
    const { state } = await import('../src/app/state');
    await import('../src/onboard/suggest');
    (state.prefs as unknown as Record<string, unknown>).suggestions = 'off';
    const e = new KeyboardEvent('keydown', { key: '.', ctrlKey: true, bubbles: true, cancelable: true });
    document.dispatchEvent(e);
    await new Promise(r => setTimeout(r, 20));
    expect(e.defaultPrevented).toBe(true);
    expect(chat.opened).toBe(1);
  });
});
