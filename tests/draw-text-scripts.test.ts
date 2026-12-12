// @vitest-environment happy-dom
// A drawing's line of text in more than one script is written in pieces, each in a font that has its letters (R5B-08):
// Arabic beside Hebrew, a mixed line, a separate accent and spaced accents all draw, and a centred line stays centred as
// a whole. Letters no bundled font has are said, not dropped silently. Arabic with hamza on alef reads back in order
// (R5B-09).
import { it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import { join } from 'path';
import { execFileSync } from 'node:child_process';
import { PDFDocument, PDFDict, PDFName } from 'pdf-lib';
import { emptyPage, type DPage } from '../src/draw/model';
import { saveDrawingsOp } from '../src/draw/pdf';
import { layoutPages } from '../src/text/layout';
import { fontProgramProblems } from '../src/tools/convert/pdfa-fonts';
import { shown } from '../src/text/missing';

beforeAll(async () => {
  const { setSubsetWasm } = await import('../src/text/embed');
  const w = fs.readFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm');
  setSubsetWasm(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength) as ArrayBuffer);
  globalThis.fetch = (async (u: string) => new Response(fs.readFileSync(`public/fonts/${String(u).split('/').pop()}`))) as typeof fetch;
});
const has = (cmd: string) => { try { execFileSync(cmd, ['-v'], { stdio: 'ignore' }); return true; } catch { return false; } };
const dir = fs.mkdtempSync(join(os.tmpdir(), 'draw-scripts-'));

async function save(s: string, kind: 'text' | 'box', mode: 'flatten' | 'editable') {
  const pg: DPage = kind === 'text' ? { ...emptyPage(), texts: [{ id: 'DT:1', text: s, x: 20, y: 40 }] } : { ...emptyPage(), boxes: [{ id: 'DB:1', text: s, shape: 'box', x: 150, y: 60, w: 260, h: 40 }] };
  const pages = new Map([[0, pg]]);
  const c = await PDFDocument.create(); c.addPage([300, 120]);
  return saveDrawingsOp(pages, mode, await layoutPages(pages)).run(await c.save());
}
const fontsIn = async (b: Uint8Array) => (await PDFDocument.load(b)).context.enumerateIndirectObjects()
  .map(([, o]) => (o instanceof PDFDict && String(o.get(PDFName.of('Subtype'))) === '/Type0' ? String(o.get(PDFName.of('BaseFont'))).replace(/^\/[A-Z]{6}\+/, '') : '')).filter(Boolean);
const text = (b: Uint8Array, ...args: string[]) => { const f = join(dir, `t${Math.random().toString(36).slice(2)}.pdf`); fs.writeFileSync(f, b); return execFileSync('pdftotext', [...args, f, '-'], { encoding: 'utf8' }); };
const plain = (s: string) => s.replace(/[‎‏‪-‮\f]/g, '').replace(/\s+/g, ' ').trim();

for (const [name, s, fonts] of [
  ['Arabic beside Hebrew', 'عربي עברית', ['NotoSansArabic', 'NotoSansHebrew']],
  ['a line in five scripts', 'Mixed عربي עברית বাংলা 中文 end', ['NotoSans-', 'NotoSansArabic', 'NotoSansHebrew', 'NotoSansBengali', 'NotoSansSC']],
  ['e and a separate accent', 'café', ['NotoSans-']],
  ['spaced accents', 'é ä ñ', ['NotoSans-']],
] as const) it(`${name}: every letter drawn, each script in its own font`, async () => {
  for (const kind of ['text', 'box'] as const) for (const mode of ['flatten', 'editable'] as const) {
    const out = await save(s, kind, mode);
    expect(await fontProgramProblems(await PDFDocument.load(out)), `${kind} ${mode}`).toEqual([]);
    const got = await fontsIn(out);
    for (const f of fonts) expect(got.some(g => g.startsWith(f)), `${kind} ${mode} ${f} in ${got}`).toBe(true);
    if (has('pdftotext')) {
      const read = plain(text(out));
      for (const w of s.normalize('NFC').split(' ')) expect(read, `${kind} ${mode}`).toContain(w);
    }
  }
}, 120_000);

it('a centred line in several fonts is centred as a whole', async () => {
  if (!has('pdftotext')) return;
  const out = await save('Mixed عربي עברית বাংলা 中文 end', 'box', 'flatten');
  const xs = [...text(out, '-bbox').matchAll(/<word xMin="([\d.]+)" yMin="[\d.]+" xMax="([\d.]+)"/g)].map(m => [Number(m[1]), Number(m[2])]);
  const left = Math.min(...xs.map(v => v[0])), right = Math.max(...xs.map(v => v[1]));
  expect(Math.abs((left + right) / 2 - 150)).toBeLessThan(2);
}, 60_000);

it('letters no bundled font has are said once the PDF is made', async () => {
  shown.length = 0;
  await save('Hi 😀', 'text', 'flatten');
  await new Promise(r => setTimeout(r, 5));
  expect(shown.join(' ')).toContain('😀');
}, 60_000);

it('Arabic with hamza on alef reads back in order, in reading order and in stream order', async () => {
  if (!has('pdftotext')) return;
  for (const [s, words] of [['Name: أحمد', ['Name:', 'أحمد']], ['إلى أن', ['إلى', 'أن']], ['عربي', ['عربي']], ['مرحبا بالعالم', ['مرحبا', 'بالعالم']]] as const) {
    for (const kind of ['text', 'box'] as const) {
      const out = await save(s, kind, 'flatten');
      for (const args of [[], ['-raw']]) {
        const got = plain(text(out, ...args)).split(' ');
        for (const w of words) expect(got, `${s} ${kind} ${args}`).toContain(w);
      }
    }
  }
}, 120_000);
