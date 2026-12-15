// @vitest-environment happy-dom
/* Round 3 tester findings in Publish, Story, Viz, Code, Video notes, Capture and the workflow engine. */
import { describe, it, expect, vi } from 'vitest';
import { newBook, type Chapter } from '../src/publish/book';
import type { Words } from '../src/publish/assemble';
vi.mock('../src/app/state', () => ({ state: { prefs: {} }, controller: {}, renderer: {} }));
const { indexEntries } = await import('../src/publish/build');
const { bookParts, latex } = await import('../src/publish/exports');
const { unzipSync, strFromU8 } = await import('fflate');

const W: Words = { contents: 'Contents', references: 'References', index: 'Index', appendix: 'Appendix', by: 'by' };

describe('a book index in Bengali', () => {
  it('a term is not found inside a longer word that goes on with a vowel sign (print index)', () => {
    /* "কর" is in "করে" only as its start: the vowel sign after it is part of the word */
    const { found } = indexEntries(['কর', 'মা'], ['আমি করে দেখি কিমা', 'আজ কর দাও, মা'], ['1', '2'], 9);
    expect(found['কর']).toBe('2');
    expect(found['মা']).toBe('2');
  });
  it('the same in an eBook or web page index', () => {
    const chs: Chapter[] = [
      { id: 'a', title: 'a', html: '<h1>এক</h1><p>আমি করে দেখি</p>', sources: [], updated: 1 },
      { id: 'b', title: 'b', html: '<h1>দুই</h1><p>আজ কর দাও</p>', sources: [], updated: 1 },
    ];
    const x = bookParts({ ...newBook('B'), chapters: chs, terms: ['কর'] }, chs, W);
    expect(x.index.map(([t, ps]) => [t, ps.map(p => p.id)])).toEqual([['কর', ['ch2']]]);
  });
});

describe('Story text without spaces', () => {
  const measure = { font: '', measureText: (s: string) => ({ width: [...s].length * 6 }) };
  it('a Chinese caption with no spaces is cut into lines that fit the photo book page', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(measure as never);
    const { lines } = await import('../src/story/book');
    const cap = '我们去公园散步然后一起吃了晚饭'.repeat(10), out = lines(cap, 11, 120, false, 99);
    expect(out.length).toBeGreaterThan(1);
    expect(out.every(l => measure.measureText(l).width <= 120)).toBe(true);
    expect(out.join('')).toBe(cap);
  });
  it('the same in the video frame, and words that fit are kept whole', async () => {
    const { wrap } = await import('../src/story/render');
    const out = wrap(measure as never, 'see https://example.com/a/very/long/path/that/does/not/fit end', 60, 99);
    expect(out.every(l => measure.measureText(l).width <= 60)).toBe(true);
    expect(out[0]).toBe('see');
    expect(out.at(-1)!.endsWith(' end') || out.at(-1) === 'end').toBe(true);
  });
});

describe('Visual Notes from a Write document', () => {
  it('two paragraphs in a row stay two paragraphs, and a callout right under one stays in its section', async () => {
    const { notesFromHtml, parseNotes } = await import('../src/vnotes/parse');
    const s = notesFromHtml('<h1>T</h1><p>First para.</p><p>Second para.</p><h2>Sec</h2><p>Under it.</p><blockquote>Note</blockquote><p>লেখা এক</p><p>লেখা দুই</p>');
    const [page] = parseNotes(s);
    expect(page.sections[0].blocks).toEqual([{ k: 'p', text: 'First para.' }, { k: 'p', text: 'Second para.' }]);
    expect(page.sections[1].blocks.map(b => b.k)).toEqual(['p', 'callout', 'p', 'p']);
  });
});

describe('Code editor saves a file in its own encoding', () => {
  it('UTF-16 (as Windows PowerShell writes) and Windows text come back byte for byte', async () => {
    const { encodeText } = await import('../src/code/editor');
    const { readText } = await import('../src/formats/registry');
    const ps = Uint8Array.from([0xff, 0xfe, ...[...'Write-Host "Café ½"\r\n'].flatMap(c => [c.charCodeAt(0), 0])]);
    const r = readText(ps);
    expect(r.enc).toBe('utf-16le');
    expect(encodeText(r.text, r.enc, true)).toEqual({ bytes: ps, enc: 'utf-16le' });
    const be = Uint8Array.from([0xfe, 0xff, 0, 0x41, 0x09, 0x95]);
    expect(encodeText(readText(be).text, 'utf-16be', true).bytes).toEqual(be);
    const win = Uint8Array.from([...'name=Caf'].map(c => c.charCodeAt(0)).concat([0xe9, 0x20, 0x80, 0x0a]));
    const w = readText(win);
    expect(w.enc).toBe('windows-1252');
    expect(encodeText(w.text, w.enc, false)).toEqual({ bytes: win, enc: 'windows-1252' });
  });
  it('Windows text with a letter it cannot hold is saved as UTF-8, not with the letter lost', async () => {
    const { encodeText } = await import('../src/code/editor');
    const r = encodeText('Café বাংলা', 'windows-1252', false);
    expect(r.enc).toBe('utf-8');
    expect(new TextDecoder().decode(r.bytes)).toBe('Café বাংলা');
  });
});

describe('Workflow Set properties step', () => {
  it('a $ in the file name goes into the title as it is', async () => {
    const { PDFDocument } = await import('pdf-lib');
    const { STEPS } = await import('../src/workflow/steps');
    const d = await PDFDocument.create(); d.addPage();
    const step = STEPS.find(s => s.id === 'metadata')!;
    for (const name of ['Price $$100.pdf', "Q3 $& $' $` report.pdf"]) {
      const out = await PDFDocument.load(await step.run!(await d.save(), { title: 'Copy of {name}', author: '', subject: '' }, { renderer: null as never, name, log: () => {} }));
      expect(out.getTitle()).toBe(`Copy of ${name.slice(0, -4)}`);
    }
  });
});

describe('a book as LaTeX', () => {
  it('its appendices are lettered (\\appendix before the first), as in the other outputs', () => {
    const chs: Chapter[] = [
      { id: 'a', title: 'a', html: '<h1>One</h1><p>x</p>', sources: [], updated: 1 },
      { id: 'b', title: 'b', html: '<h1>Data</h1><p>y</p>', sources: [], updated: 1, kind: 'appendix' },
      { id: 'c', title: 'c', html: '<h1>More data</h1><p>z</p>', sources: [], updated: 1, kind: 'appendix' },
    ];
    const b = { ...newBook('B'), chapters: chs };
    const main = strFromU8(unzipSync(latex(b, bookParts(b, chs, W)))['main.tex']);
    expect(main).toContain('\\include{ch1}\n\\appendix\n\\include{chA}\n\\include{chB}');
    expect(main.match(/\\appendix/g)).toHaveLength(1);
  });
});

describe('Story video', () => {
  it('when the encoder fails part way, its pictures and the encoder are let go', async () => {
    vi.doMock('../src/story/render', () => ({ drawScene: () => {} }));
    const closed: string[] = [];
    let onError: ((e: Error) => void) | null = null, frames = 0;
    class Enc {
      state = 'configured'; encodeQueueSize = 0;
      static isConfigSupported = async () => ({ supported: true });
      constructor(o: { error: (e: Error) => void }) { onError = o.error; }
      configure() {}
      encode() { if (++frames === 3) onError!(new Error('encoder broke')); }
      async flush() {}
      close() { this.state = 'closed'; closed.push('encoder'); }
    }
    vi.stubGlobal('VideoEncoder', Enc);
    vi.stubGlobal('VideoFrame', class { close() { closed.push('frame'); } });
    vi.stubGlobal('OffscreenCanvas', class { getContext() { return {}; } });
    vi.stubGlobal('fetch', async () => ({ blob: async () => new Blob() }));
    vi.stubGlobal('createImageBitmap', async () => ({ close: () => closed.push('picture') }));
    const { makeVideo } = await import('../src/story/video');
    const { newScene } = await import('../src/story/model');
    const story = { title: 'S', output: 'video' as const, theme: 'light' as const, video: '720p' as const, paper: 'a4' as const,
      scenes: [newScene('picture', { src: 'data:image/png;base64,AA==', seconds: 1 }), newScene('picture', { src: 'data:image/png;base64,AA==', seconds: 1 })] };
    await expect(makeVideo(story, () => {}, () => false)).rejects.toThrow('encoder broke');
    expect(closed.filter(x => x === 'encoder')).toHaveLength(1);
    expect(closed.filter(x => x === 'picture')).toHaveLength(1);
    expect(closed.filter(x => x === 'frame')).toHaveLength(frames);
    vi.unstubAllGlobals(); vi.doUnmock('../src/story/render');
  });
});

describe('notes in the eBook and web page', () => {
  it('marks are numbered in reading order and link to their note; the notes are listed in that order', () => {
    const chs: Chapter[] = [{ id: 'a', title: 'a', html: '<h1>One</h1><p>Alpha<sup data-fn="f2">*</sup> beta<sup data-fn="f1">*</sup> gamma<sup data-fn="f2">*</sup></p>',
      notes: [{ id: 'f1', html: '<p>made first</p>' }, { id: 'f2', html: '<p>made second</p>' }, { id: 'f3', html: '<p>its mark was deleted</p>' }], sources: [], updated: 1 }];
    const b = { ...newBook('B'), chapters: chs };
    const x = bookParts(b, chs, W);
    expect(x.parts[0].html).toContain('Alpha<sup data-fn="a-f2"><a href="#ch1-a-f2">1</a></sup> beta<sup data-fn="a-f1"><a href="#ch1-a-f1">2</a></sup> gamma<sup data-fn="a-f2"><a href="#ch1-a-f2">1</a></sup>');
    expect(x.parts[0].notes.map(n => n.html)).toEqual(['<p>made second</p>', '<p>made first</p>']);
    const tex = strFromU8(unzipSync(latex(b, x))['ch1.tex']);
    expect(tex).toContain('Alpha\\footnote{made second} beta\\footnote{made first}');
  });
});
