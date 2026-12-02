// @vitest-environment happy-dom
// Chinese, Japanese, Korean and symbols: written into PDFs with the bundled fonts that have them, only fetched when the
// text has such letters, and reported when no font has a letter.
import { it, expect, beforeAll, beforeEach } from 'vitest';
import fs from 'fs';
import { PDFDocument, PDFDict, PDFName, PDFTextField, StandardFonts } from 'pdf-lib';

const fetched: string[] = [];
beforeAll(async () => {
  const { setSubsetWasm } = await import('../src/text/embed');
  const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => { const f = String(u).split('/').pop()!; fetched.push(f); return new Response(fs.readFileSync(`public/fonts/${f}`)); }) as typeof fetch;
});
beforeEach(() => { fetched.length = 0; });

const fontNames = (b: Uint8Array) => PDFDocument.load(b).then(d => d.context.enumerateIndirectObjects().map(([, o]) => (o instanceof PDFDict ? String(o.get(PDFName.of('BaseFont')) ?? '') : '')).join(' '));

it('picks Noto Sans SC for Chinese and kana, Noto Sans KR for Hangul, Symbols 2 for a check mark', async () => {
  const { faceFor, facesFor } = await import('../src/text/fonts');
  expect((await faceFor('中文', 'Noto Sans', false, false))!.key).toMatch(/^Noto Sans SC\|/);
  expect((await faceFor('ひらがな', 'Noto Sans', false, false))!.key).toMatch(/^Noto Sans SC\|/);
  expect((await faceFor('한국어', 'Noto Sans', false, false))!.key).toMatch(/^Noto Sans KR\|/);
  expect((await faceFor('✓', 'Noto Sans', false, false))!.key).toMatch(/^Noto Sans Symbols 2\|/);
  const runs = await facesFor('QA中文', 'Noto Sans', true, false);
  expect(runs.map(r => [r.s, r.face.key.split('|')[0]])).toEqual([['QA', 'Noto Sans'], ['中文', 'Noto Sans SC']]);
  expect(runs[1].face.fakeBold).toBe(true); /* regular only: bold is drawn thicker */
});

it('fetches the big fonts only for text that has their letters', async () => {
  const { faceFor, facesFor } = await import('../src/text/fonts');
  await faceFor('Hello বাংলা', 'Noto Sans', false, false);
  await facesFor('Hello বাংলা 😀', 'Noto Sans', false, false);
  expect(fetched.filter(f => /SC|KR|Symbols2/.test(f))).toEqual([]);
});

it('the browser fetches the lazy fonts only for their letters (unicode-range)', async () => {
  const { installFontFaces } = await import('../src/text/fonts');
  installFontFaces();
  const css = document.getElementById('ork-fonts')!.textContent!;
  expect(css).toMatch(/font-family:"Noto Sans SC";src:url\("\.\/fonts\/NotoSansSC_400Regular\.ttf"\)[^}]*unicode-range:[^}]*U\+4e00-9fff/);
  expect(css).toMatch(/font-family:"Noto Sans KR";[^}]*unicode-range:/);
  expect(css).toMatch(/font-family:"Noto Sans Bengali";[^}]*font-display:block}/);
});

it('a Chinese name in a form field keeps a drawn appearance, with only its letters embedded', async () => {
  const T = await import('../src/core/pages-tools');
  const src = fs.existsSync('/home/claude/qa/corpus/03-form-fillable.pdf') ? new Uint8Array(fs.readFileSync('/home/claude/qa/corpus/03-form-fillable.pdf')) : null;
  let bytes: Uint8Array, name: string;
  if (src) { bytes = src; name = 'name'; }
  else {
    const d = await PDFDocument.create(), p = d.addPage([595, 842]);
    d.getForm().createTextField('name').addToPage(p, { x: 60, y: 600, width: 200, height: 20 });
    await d.embedFont(StandardFonts.Helvetica); bytes = await d.save(); name = 'name';
  }
  const r = await T.fillForm(bytes, { [name]: 'Zoë 名前' });
  expect(r.changed).toBe(1);
  const d = await PDFDocument.load(r.bytes), f = d.getForm().getField(name) as PDFTextField;
  expect(f.getText()).toBe('Zoë 名前');
  for (const w of f.acroField.getWidgets()) expect(w.dict.get(PDFName.of('AP'))).toBeTruthy();
  expect(await fontNames(r.bytes)).toMatch(/NotoSansSC/);
  expect(r.bytes.length - bytes.length).toBeLessThan(120_000); /* a subset, not the 10 MB font */
}, 60_000);

it('a letter no font has is reported once, in words, rather than dropped silently', async () => {
  const { EmbeddedFont } = await import('../src/text/embed');
  const M = await import('../src/text/missing');
  const d = await PDFDocument.create();
  const ef = await EmbeddedFont.create(d, new Uint8Array(fs.readFileSync('public/fonts/NotoSans_400Regular.ttf')));
  ef.shape('Hi 名'); ef.shape('名 again');
  await new Promise(r => setTimeout(r, 5));
  expect(M.shown.length).toBe(1);
  expect(M.shown[0]).toContain('名');
});
