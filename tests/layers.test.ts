// @vitest-environment happy-dom
// Full-window views and dialogs are modal: the window under them is inert, focus goes in when one opens and back to the
// opener when it closes (PT-440, PT-452, PT-439).
import { describe, it, expect } from 'vitest';
import { wireLayers, topLayer } from '../src/app/layers';

const settle = () => new Promise(r => setTimeout(r, 0));

describe('layers', () => {
  const app = document.createElement('div'); app.id = 'app';
  app.innerHTML = '<button id="opener">Redact</button>';
  document.body.append(app);
  wireLayers(app);

  it('a full-window view makes the window behind inert and is marked modal, then gives everything back', async () => {
    const opener = document.querySelector<HTMLElement>('#opener')!; opener.focus();
    const view = document.createElement('div'); view.className = 'redact'; view.setAttribute('role', 'dialog');
    view.innerHTML = '<header><button data-c="close">Close</button></header><input id="find">';
    document.body.append(view);
    await settle();
    expect(topLayer()).toBe(view);
    expect(app.hasAttribute('inert')).toBe(true);
    expect(view.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement?.id).toBe('find');
    // a dialog over the view: the view goes inert under it
    const wrap = document.createElement('div'); wrap.className = 'dialog-wrap'; wrap.innerHTML = '<div class="dialog" role="dialog"><button class="primary">OK</button></div>';
    document.body.append(wrap);
    await settle();
    expect(view.hasAttribute('inert')).toBe(true);
    expect(document.activeElement?.textContent).toBe('OK');
    wrap.remove(); await settle();
    expect(view.hasAttribute('inert')).toBe(false);
    expect(document.activeElement?.id).toBe('find');
    view.remove(); await settle();
    expect(app.hasAttribute('inert')).toBe(false);
    expect(topLayer()).toBeNull();
    expect(document.activeElement).toBe(opener);
  });
});

describe('one dialog put in the place of another (the next file of a preview)', () => {
  it('gives the focus back to what opened the first', async () => {
    const opener = document.querySelector<HTMLElement>('#opener')!; opener.focus();
    const dialog = () => { const w = document.createElement('div'); w.className = 'dialog-wrap'; w.innerHTML = '<button class="primary">Next</button>'; document.body.append(w); return w; };
    const one = dialog(); await settle();
    one.remove(); const two = dialog(); await settle();
    expect(two.contains(document.activeElement)).toBe(true);
    two.remove(); await settle();
    expect(document.activeElement).toBe(opener);
  });
});
