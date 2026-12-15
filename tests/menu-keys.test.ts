// @vitest-environment happy-dom
// Every pop-up menu answers the keys the same way (src/app/menu.ts keyMenu): the focus goes in, the arrows, Home and
// End go through its choices, Esc closes it and puts the focus back, and a click elsewhere closes it. Save as (H5-8),
// the reading bar's sidebar and View menus (H5-10, H5-22) and the selected text's pop-up with its More menu (H5-9).
import { describe, it, expect, afterEach } from 'vitest';
(globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} };

const key = (k: string, o: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o });
  (document.activeElement ?? document.body).dispatchEvent(e);
  return e;
};
const press = (el: Element) => el.dispatchEvent(new Event('pointerdown', { bubbles: true }));
const active = () => document.activeElement as HTMLElement;
const until = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) await new Promise(r => setTimeout(r, 5)); };
const button = (id: string) => { const b = document.createElement('button'); b.id = id; document.body.append(b); b.focus(); return b; };
afterEach(() => { key('Escape'); document.body.innerHTML = ''; });

describe('Save as (H5-8)', () => {
  it('takes the focus, goes through the formats with the arrows, and Esc closes it back to its button', async () => {
    const { saveAsMenu } = await import('../src/workspaces/home');
    const b = button('saveas');
    saveAsMenu(b);
    const m = document.querySelector<HTMLElement>('.newmenu')!;
    expect(active().dataset.k).toBe('pdf');
    key('ArrowDown'); expect(active().dataset.k).toBe('word');
    key('End'); expect(active().dataset.k).toBe('projectpdf');
    key('ArrowDown'); expect(active().dataset.k).toBe('pdf');
    key('ArrowUp'); expect(active().dataset.k).toBe('projectpdf');
    key('Home'); expect(active().dataset.k).toBe('pdf');
    const esc = key('Escape');
    expect(esc.defaultPrevented).toBe(true);
    expect(m.isConnected).toBe(false);
    expect(active()).toBe(b);
    saveAsMenu(b);
    press(document.body);
    expect(document.querySelector('.newmenu')).toBeNull();
  });
});

describe('reading bar menus (H5-10, H5-22)', () => {
  it('the sidebar menu goes through its choices with the arrows', async () => {
    const { popMenu } = await import('../src/workspaces/home');
    const b = button('side'); b.dataset.r = 'side';
    popMenu(b, '<button role="menuitemradio" aria-checked="false" id="i1"></button><button role="menuitemradio" aria-checked="true" id="i2"></button><hr><button role="menuitem" id="i3"></button>', () => undefined);
    expect(active().id).toBe('i2');
    key('ArrowDown'); expect(active().id).toBe('i3');
    key('ArrowDown'); expect(active().id).toBe('i1');
    key('End'); expect(active().id).toBe('i3');
    key('Home'); expect(active().id).toBe('i1');
    key('Escape');
    expect(document.querySelector('.readmenu')).toBeNull();
    expect(active()).toBe(b);
  });
  it('the View menu takes the focus once its controls are in, and keeps it on the same control when drawn again', async () => {
    const { viewMenu } = await import('../src/workspaces/home');
    const b = button('view'); b.dataset.r = 'view';
    viewMenu(b);
    const m = document.querySelector<HTMLElement>('.readmenu')!;
    await until(() => !!m.querySelector('button') && m.contains(document.activeElement));
    expect(m.contains(document.activeElement)).toBe(true);
    key('Home'); expect(active().dataset.z).toBe('out');
    key('ArrowDown'); expect(active().dataset.z).toBe('in');
    key('ArrowDown'); key('ArrowDown'); key('ArrowDown');
    const lay = active();
    expect(lay.dataset.lay).toBeDefined();
    lay.click();
    await until(() => !lay.isConnected && m.contains(document.activeElement));
    expect(active().dataset.lay).toBe(lay.dataset.lay);
    key('Escape');
    expect(m.isConnected).toBe(false);
    expect(active()).toBe(b);
  });
});

describe('a pop-up that leaves the focus where it is, with a menu inside it (H5-9)', () => {
  it('Esc closes it without the focus in it; once in, Left and Right go through it; Esc in its inner menu closes only that', async () => {
    const { keyMenu } = await import('../src/app/menu');
    const text = button('text');
    const pop = document.createElement('div'); pop.setAttribute('role', 'toolbar');
    pop.innerHTML = '<button id="p1"></button><button id="p2"></button><button id="more"></button>';
    document.body.append(pop);
    const km = keyMenu(pop, { across: true, focus: false, close: () => pop.remove() });
    expect(active()).toBe(text);
    /* the arrows are still the text's (a selection is made bigger with them) */
    expect(key('ArrowRight', { shiftKey: true }).defaultPrevented).toBe(false);
    km.focus();
    expect(active().id).toBe('p1');
    key('ArrowRight'); expect(active().id).toBe('p2');
    key('End'); expect(active().id).toBe('more');
    const more = active();
    const sub = document.createElement('div'); sub.setAttribute('role', 'menu');
    sub.innerHTML = '<button role="menuitem" id="s1"></button><button role="menuitem" id="s2"></button>';
    pop.append(sub);
    keyMenu(sub, { anchor: more, close: () => sub.remove() });
    expect(active().id).toBe('s1');
    key('ArrowDown'); expect(active().id).toBe('s2');
    key('Escape');
    expect(sub.isConnected).toBe(false);
    expect(pop.isConnected).toBe(true);
    expect(active()).toBe(more);
    /* the pop-up's own buttons skip those of a menu inside it */
    key('ArrowRight'); expect(active().id).toBe('p1');
    key('Escape');
    expect(pop.isConnected).toBe(false);
    expect(active()).toBe(text);
  });
  it('closing the pop-up closes a menu open inside it, and a click elsewhere closes both', async () => {
    const { keyMenu, menuOpen } = await import('../src/app/menu');
    button('text');
    const pop = document.createElement('div'); pop.innerHTML = '<button id="more"></button>'; document.body.append(pop);
    keyMenu(pop, { focus: false, close: () => pop.remove() });
    const sub = document.createElement('div'); sub.setAttribute('role', 'menu'); sub.innerHTML = '<button role="menuitem"></button>'; pop.append(sub);
    let subClosed = 0;
    keyMenu(sub, { anchor: pop.querySelector<HTMLElement>('#more'), close: () => { subClosed++; sub.remove(); } });
    expect(menuOpen()).toBe(true);
    press(document.body);
    expect(pop.isConnected).toBe(false);
    expect(subClosed).toBe(1);
    expect(menuOpen()).toBe(false);
  });
});
