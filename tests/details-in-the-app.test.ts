// @vitest-environment happy-dom
// Small things of the app kept true: a renamed file in Recent, pinned tabs and the library; Save as in the code editor;
// what a converted OpenDocument file is told to be missing; the slides' language; a copied file pasted on Linux.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const H = vi.hoisted(() => ({ calls: [] as [string, unknown][], reply: {} as Record<string, (a: unknown) => unknown>, linux: true, toasts: [] as string[] }));
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (c: string, a: unknown) => { H.calls.push([c, a]); return H.reply[c]?.(a) ?? null; } }));
vi.mock('../src/core/system', async o => ({ ...await o<object>(), onLinux: () => H.linux }));
vi.mock('../src/app/dom', async o => ({ ...await o<object>(), toast: (s: string) => { H.toasts.push(s); } }));
import { strFromU8, unzipSync } from 'fflate';

beforeEach(() => { localStorage.clear(); H.calls = []; H.toasts = []; H.reply = {}; H.linux = true; (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}; });
afterEach(() => { document.body.innerHTML = ''; delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__; });

describe('a file renamed in Your files', () => {
  it('stays in Recent and pinned, in its place, under its new name', async () => {
    const N = await import('../src/app/native'), P = await import('../src/app/pins');
    localStorage.setItem('pdfbrick.recent.v1', JSON.stringify([{ name: 'A.pdf', path: '/d/A.pdf', at: 3 }, { name: 'Old.pdf', path: '/d/Old.pdf', at: 2 }]));
    localStorage.setItem('pdfbrick.pinned.v1', JSON.stringify([{ name: 'Old.pdf', path: '/d/Old.pdf' }, { name: 'B.pdf', path: '/d/B.pdf' }]));
    await N.fileRenamed('/d/Old.pdf', '/d/New.pdf');
    expect(N.recentFiles()).toEqual([{ name: 'A.pdf', path: '/d/A.pdf', at: 3 }, { name: 'New.pdf', path: '/d/New.pdf', at: 2 }]);
    expect(P.pins()).toEqual([{ name: 'New.pdf', path: '/d/New.pdf' }, { name: 'B.pdf', path: '/d/B.pdf' }]);
  });
  it('clearing Recent leaves the app only the files still remembered elsewhere', async () => {
    const N = await import('../src/app/native');
    localStorage.setItem('pdfbrick.recent.v1', JSON.stringify([{ name: 'A.pdf', path: '/d/A.pdf', at: 3 }]));
    localStorage.setItem('pdfbrick.pinned.v1', JSON.stringify([{ name: 'B.pdf', path: '/d/B.pdf' }]));
    await N.clearRecent();
    expect(H.calls.filter(c => c[0] === 'forget_opened')).toEqual([['forget_opened', { keep: ['/d/B.pdf'] }]]);
  });
});

it('Save as in the code editor waits for the save being written, and pressed twice asks once', async () => {
  let written!: () => void; const order: string[] = [];
  H.reply = { save_to: () => { order.push('save'); return new Promise(r => { written = () => { order.push('saved'); r('s1'); }; }); }, save_as: () => { order.push('as'); return '/d/b.txt'; }, pick_save: () => { order.push('as'); return null; } };
  const { openCode } = await import('../src/code/editor');
  await openCode({ name: 'a.txt', bytes: new TextEncoder().encode('one'), path: '/d/a.txt', stamp: 's0' });
  const press = (k: string) => document.querySelector<HTMLElement>(`[data-cv="${k}"]`)!.click();
  press('save'); await vi.waitFor(() => expect(order).toEqual(['save']));
  press('saveas'); press('saveas'); await new Promise(r => setTimeout(r, 60));
  expect(order).toEqual(['save']);
  written(); await vi.waitFor(() => expect(order).toEqual(['save', 'saved', 'as'])); await new Promise(r => setTimeout(r, 60));
  expect(order).toEqual(['save', 'saved', 'as']);
});

it('linked sections, sheets and objects of an OpenDocument file are counted, and a template or a script address is not', async () => {
  const { cleanXml } = await import('../src/tools/convert/office-clean'), left = { pictures: 0, parts: 0 };
  const x = (s: string) => `<o:d xmlns:o="o" xmlns:x="xlink">${s}</o:d>`;
  const out = cleanXml(x('<o:image x:href="file:///a.png"/><o:section-source x:href="file:///b.odt"/><o:object x:href="./Object 1"/><o:object x:href="../c.ods"/><o:dde-source o:dde-item="http://a/b" o:dde-topic="file:///d.ods"/><o:template x:href="file:///t.ott"/><o:event-listener x:href="vnd.sun.star.script:x"/><o:a x:href="https://x.test"/>'), { odf: true, left });
  expect(left).toEqual({ pictures: 1, parts: 3 });
  expect(out).not.toMatch(/b\.odt|c\.ods|d\.ods/); expect(out).toContain('./Object 1');
});

describe('slides', () => {
  const lang = (b: Uint8Array) => { const z = unzipSync(b); return [...new Set([...`${strFromU8(z['ppt/slides/slide1.xml'])}${strFromU8(z['ppt/notesSlides/notesSlide1.xml'])}`.matchAll(/lang="([^"]*)"/g)].map(m => m[1]))]; };
  it('are written in the language their spelling is checked in, and read back in it', async () => {
    const { slidesToPptx, pptxToSlides } = await import('../src/office/pptx-io'), { emptyPage } = await import('../src/draw/model');
    const page = (spell?: string) => { const p = emptyPage(); if (spell) p.spell = spell; p.frames.push({ id: 'f1', x: 10, y: 10, w: 300, html: '<p>Bonjour lang="en-US"</p>' } as never); p.notes.push({ id: 'n1', x: 0, y: 0, text: 'Une note' } as never); return p; };
    const write = (s?: string) => slidesToPptx([page(s)], { w: 960, h: 540 }, 'd');
    expect([lang(write('fr')), lang(write('bn')), lang(write('off')), lang(write())]).toEqual([['fr-FR'], ['bn-BD'], ['en-US'], ['en-US']]);
    const back = pptxToSlides(write('fr')).slides[0]; expect(back.spell).toBe('fr'); expect(back.frames.map(f => f.html).join('')).toContain('lang="en-US"');
    expect(pptxToSlides(write()).slides[0].spell).toBeUndefined();
  });
  it('a language chosen for a deck from PowerPoint does not rewrite the shapes PowerPoint made', async () => {
    const { slidesToPptx, pptxToSlides } = await import('../src/office/pptx-io'), { emptyPage } = await import('../src/draw/model'), { deckFile } = await import('../src/office/write-file'), O = await import('../src/office/origin'), { zipSync, strToU8 } = await import('fflate');
    const p = emptyPage(); p.frames.push({ id: 'f1', x: 10, y: 10, w: 300, html: '<p>Bonjour</p>' } as never);
    const z = unzipSync(slidesToPptx([p], { w: 960, h: 540 }, 'd')), at = 'ppt/slides/slide1.xml';
    z[at] = strToU8(strFromU8(z[at]).replace(/(<p:cNvPr id="[2-9]\d*")/, '$1 descr="only PowerPoint knows"')); const orig = zipSync(z);
    const d = pptxToSlides(orig), sigs = new Map(d.slides.map(q => [q.slide!, O.slideSig(q)] as [string, string]));
    d.slides[0].spell = 'fr';
    const { bytes } = await deckFile('d.pptx', d.size, d.slides, d.slides, [null], orig, sigs);
    expect(strFromU8(unzipSync(bytes)[at])).toContain('only PowerPoint knows');
  });
});

it('a copied file pasted on Linux is answered, words and what an editor took are not', async () => {
  const { wireContextMenu } = await import('../src/app/contextmenu'); wireContextMenu();
  const paste = (types: string[], words = '', at: Element = document.body) => { const e = new Event('paste', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'clipboardData', { value: { types, files: [], getData: (t: string) => (t === 'text/plain' ? words : '') } }); at.dispatchEvent(e); };
  const box = document.createElement('div'); box.addEventListener('paste', e => e.preventDefault()); document.body.append(box);
  paste(['text/plain'], 'hello'); paste(['text/uri-list', 'text/plain'], 'https://x.test'); paste(['text/uri-list'], '', box);
  expect(H.toasts).toEqual([]);
  paste(['text/uri-list']); expect(H.toasts).toHaveLength(1); expect(H.toasts[0]).toContain('Ctrl+O');
});
