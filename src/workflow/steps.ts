// Workflow Studio steps: each turns PDF bytes into PDF bytes with saved settings, no questions asked.
import { PDFDocument, degrees } from 'pdf-lib';
import type { Renderer } from '../engine/pdfium';
import type { Field } from '../app/form';
import { compress } from '../tools/optimize/compress';
import { secureClean, CLEAN_DEFAULTS } from '../secure/clean';
import { makePdfa } from '../tools/convert/pdfa';
import { applyWatermark } from '../tools/edit/watermark';
import { applyPageNumbers, POSITIONS } from '../tools/edit/page-numbers';
import { recognise, addTextLayer } from '../tools/optimize/ocr';
import { PdfPermissionFlag as P } from '@embedpdf/models';

export interface StepCtx { renderer: Renderer; name: string; log(s: string): void }
export interface StepDef {
  id: string; label: string; summary: (p: Params) => string;
  fields: (p: Params) => Field[]; defaults: Params;
  /** One file in, one file out. `merge` is the exception: it is handled by the runner. */
  run?: (bytes: Uint8Array, p: Params, c: StepCtx) => Promise<Uint8Array>;
}
export type Params = Record<string, string | number | boolean>;

export const STEPS: StepDef[] = [
  { id: 'ocr', label: 'Make searchable (OCR)', defaults: { lang: 'eng' }, summary: p => `Read text (${p.lang === 'ben' ? 'Bengali' : p.lang === 'eng+ben' ? 'English and Bengali' : 'English'})`,
    fields: p => [{ k: 'select', id: 'lang', label: 'Language', value: String(p.lang), options: [['eng', 'English'], ['ben', 'Bengali'], ['eng+ben', 'English and Bengali']] }],
    run: async (b, p, c) => addTextLayer(b, await recognise(c.renderer, b, String(p.lang), null, true, (_i, k, n) => c.log(`${c.name}: reading page ${k + 1} of ${n}`))) },
  { id: 'rotate', label: 'Rotate pages', defaults: { by: 90, which: 'all' }, summary: p => `Turn ${p.which === 'landscape' ? 'landscape pages' : p.which === 'portrait' ? 'portrait pages' : 'all pages'} ${p.by}°`,
    fields: p => [{ k: 'select', id: 'by', label: 'Turn by', value: String(p.by), options: [['90', '90° right'], ['180', '180°'], ['270', '90° left']] }, { k: 'select', id: 'which', label: 'Pages', value: String(p.which), options: [['all', 'All pages'], ['landscape', 'Only landscape pages'], ['portrait', 'Only portrait pages']] }],
    run: async (b, p) => { const d = await PDFDocument.load(b, { updateMetadata: false }); for (const pg of d.getPages()) { const { width, height } = pg.getSize(), land = (pg.getRotation().angle % 180 ? height > width : width > height); if (p.which === 'all' || (p.which === 'landscape') === land) pg.setRotation(degrees((pg.getRotation().angle + Number(p.by)) % 360)); } return d.save(); } },
  { id: 'watermark', label: 'Watermark', defaults: { text: 'CONFIDENTIAL', size: 60, color: '#E5484D', opacity: 25, layout: 'diagonal', kind: 'text' }, summary: p => `Watermark “${p.text}”`,
    fields: p => [{ k: 'text', id: 'text', label: 'Text', value: String(p.text) }, { k: 'number', id: 'size', label: 'Size', value: Number(p.size), min: 6, max: 300, unit: 'pt' }, { k: 'color', id: 'color', label: 'Colour', value: String(p.color) }, { k: 'range', id: 'opacity', label: 'Opacity', value: Number(p.opacity), min: 5, max: 100, unit: '%' }, { k: 'select', id: 'layout', label: 'Placement', value: String(p.layout), options: [['diagonal', 'Diagonal'], ['center', 'Centre'], ['tile', 'Tiled'], ['top', 'Top'], ['bottom', 'Bottom']] }],
    run: (b, p) => applyWatermark(b, { ...p, kind: 'text' }, null) },
  { id: 'numbers', label: 'Page numbers', defaults: { fmt: 'Page {n} of {total}', pos: 'bc', start: 1, size: 10, margin: 28, color: '#16181D' }, summary: p => `Number pages “${p.fmt}”`,
    fields: p => [{ k: 'text', id: 'fmt', label: 'Format ({n}, {total})', value: String(p.fmt) }, { k: 'select', id: 'pos', label: 'Position', value: String(p.pos), options: POSITIONS }, { k: 'number', id: 'start', label: 'First number', value: Number(p.start), min: 0, step: 1 }, { k: 'number', id: 'size', label: 'Size', value: Number(p.size), min: 5, max: 72, unit: 'pt' }],
    run: (b, p) => applyPageNumbers(b, p, null, String(p.fmt)) },
  { id: 'metadata', label: 'Set properties', defaults: { title: '{name}', author: '', subject: '' }, summary: p => `Title “${p.title}”${p.author ? `, author “${p.author}”` : ''}`,
    fields: p => [{ k: 'text', id: 'title', label: 'Title ({name} = file name)', value: String(p.title) }, { k: 'text', id: 'author', label: 'Author', value: String(p.author) }, { k: 'text', id: 'subject', label: 'Subject', value: String(p.subject) }],
    run: async (b, p, c) => { const d = await PDFDocument.load(b, { updateMetadata: false }); const f = (s: unknown) => String(s).replace(/\{name\}/g, c.name.replace(/\.pdf$/i, '')); d.setTitle(f(p.title)); if (p.author) d.setAuthor(f(p.author)); if (p.subject) d.setSubject(f(p.subject)); d.setModificationDate(new Date()); return d.save(); } },
  { id: 'compress', label: 'Compress', defaults: { level: 'medium' }, summary: p => `Compress (${p.level})`,
    fields: p => [{ k: 'select', id: 'level', label: 'How much', value: String(p.level), options: [['low', 'Light'], ['medium', 'Recommended'], ['high', 'Strong']] }],
    run: async (b, p) => { const r = await compress(b, String(p.level)); return r.out.length < b.length ? r.out : b; } },
  { id: 'secure', label: 'Secure Export clean-up', defaults: { ...CLEAN_DEFAULTS }, summary: p => `Clean for sharing (${Object.entries(p).filter(([, v]) => v === true).length} kinds removed)`,
    fields: p => Object.entries({ metadata: 'Properties and metadata', scripts: 'Scripts and actions', attachments: 'Attached files', layers: 'Hidden layers', hiddenText: 'Invisible text', comments: 'Comments', pdfbrick: 'PDFBrick editing data' }).map(([id, label]) => ({ k: 'check' as const, id, label, value: !!p[id] })),
    run: async (b, p) => (await secureClean(b, { ...CLEAN_DEFAULTS, ...p } as never)).out },
  { id: 'pdfa', label: 'PDF/A for archiving', defaults: {}, summary: () => 'Make a PDF/A-2b copy', fields: () => [{ k: 'note', text: 'Adds the colour profile and archive metadata.' }],
    run: async (b, _p, c) => { const r = await makePdfa(b, c.name.replace(/\.pdf$/i, '')); r.problems.forEach(x => c.log(`${c.name}: PDF/A note: ${x}`)); return r.out; } },
  { id: 'protect', label: 'Add password', defaults: { pw: '', print: true, copy: false }, summary: p => `Password protect${p.pw ? '' : ' (password not set!)'}`,
    fields: p => [{ k: 'text', id: 'pw', label: 'Password to open', value: String(p.pw), password: true }, { k: 'check', id: 'print', label: 'Allow printing', value: !!p.print }, { k: 'check', id: 'copy', label: 'Allow copying', value: !!p.copy }, { k: 'note', text: 'The password is kept in this computer’s settings with the workflow.' }],
    run: async (b, p, c) => {
      if (!p.pw) throw new Error('The Add password step has no password.');
      const flags = P.ExtractForAccessibility | (p.print ? P.Print | P.PrintHighQuality : 0) | (p.copy ? P.CopyContents : 0);
      return c.renderer.withDoc(b, async (e, d) => { await e.setDocumentEncryption(d, String(p.pw), crypto.randomUUID(), flags).toPromise(); return new Uint8Array(await e.saveAsCopy(d).toPromise()); });
    } },
  { id: 'merge', label: 'Merge all into one file', defaults: { name: 'Combined', marks: true }, summary: p => `Merge into “${p.name}.pdf”${p.marks ? ', a bookmark per file' : ''}`, fields: p => [{ k: 'text', id: 'name', label: 'File name', value: String(p.name) }, { k: 'check', id: 'marks', label: 'A bookmark for each file', value: !!p.marks }] },
];

export interface Workflow { id: string; name: string; steps: { step: string; params: Params }[] }

export const EXAMPLES: Workflow[] = [
  { id: 'ex-share', name: 'Share safely', steps: [{ step: 'secure', params: { ...CLEAN_DEFAULTS } }, { step: 'compress', params: { level: 'medium' } }] },
  { id: 'ex-archive', name: 'Archive scans', steps: [{ step: 'ocr', params: { lang: 'eng' } }, { step: 'compress', params: { level: 'low' } }, { step: 'pdfa', params: {} }] },
  { id: 'ex-bookmarks', name: 'Merge with bookmarks', steps: [{ step: 'merge', params: { name: 'Combined', marks: true } }, { step: 'numbers', params: { ...STEPS.find(s => s.id === 'numbers')!.defaults } }] },
  { id: 'ex-configs', name: 'Configs into one PDF', steps: [{ step: 'merge', params: { name: 'Configs', marks: true } }, { step: 'numbers', params: { ...STEPS.find(s => s.id === 'numbers')!.defaults, fmt: '{n} / {total}' } }] },
  { id: 'ex-photos', name: 'Photos into one small PDF', steps: [{ step: 'merge', params: { name: 'Photos', marks: false } }, { step: 'compress', params: { level: 'high' } }] },
  { id: 'ex-confidential', name: 'Stamp confidential', steps: [{ step: 'watermark', params: { ...STEPS.find(s => s.id === 'watermark')!.defaults } }, { step: 'numbers', params: { ...STEPS.find(s => s.id === 'numbers')!.defaults } }] },
];
