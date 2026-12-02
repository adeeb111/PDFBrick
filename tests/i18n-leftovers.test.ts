// @vitest-environment happy-dom
// Text that stayed English in a translated PDFBrick: Time Machine's names for Draw and Redact changes, a workflow
// step's summary, Ctrl+Z said for a phone, and names PDFBrick gives new things (sheets, series, columns, rows).
import { describe, it, expect, afterEach } from 'vitest';
import { useTable } from '../src/i18n/i18n';
import { saveDrawingsOp } from '../src/draw/pdf';
import { STEPS } from '../src/workflow/steps';
import { forPhone } from '../src/app/tool-page-words';
import { chartData } from '../src/office/chart';
import { jsonRows } from '../src/office/json-table';
import fs from 'fs';

afterEach(() => useTable('en', {}));

describe('Time Machine names', () => {
  it('names a Draw save in the chosen language', () => {
    useTable('fr', { 'Saved drawing': 'Dessin enregistré', 'Flattened drawing into pages': 'Dessin aplati dans les pages' });
    expect(saveDrawingsOp(new Map(), 'editable').label).toBe('Dessin enregistré');
    expect(saveDrawingsOp(new Map(), 'flatten').label).toBe('Dessin aplati dans les pages');
  });
  it('names a redaction through t()', () => {
    expect(fs.readFileSync('src/workspaces/redact.ts', 'utf8')).toContain("label: t('Redacted')");
  });
});

describe('Workflow Studio summaries', () => {
  it('never fall back to English built at run time', () => {
    useTable('fr', { 'Add a blank page after each page': 'Ajouter une page blanche après chaque page' });
    const blank = STEPS.find(s => s.id === 'blank')!;
    expect(blank.summary({ where: 'somewhere' })).toBe('Ajouter une page blanche après chaque page');
  });
});

describe('Ctrl+Z on a phone', () => {
  it('names the Undo button in the chosen language, whatever the words around the key', () => {
    expect(forPhone('Put all 4 pages in the opposite order (page 4 first)? Ctrl+Z undoes it.')).toBe('Put all 4 pages in the opposite order (page 4 first)? The Undo button undoes it.');
    useTable('fr', { 'the Undo button': 'le bouton Annuler' });
    expect(forPhone('Page 3 supprimée. Ctrl+Z la rétablit.')).toBe('Page 3 supprimée. Le bouton Annuler la rétablit.');
    expect(forPhone('Aplatir ? (Ctrl+Z annule tant que vous ne fermez pas le fichier).')).toBe('Aplatir ? (le bouton Annuler annule tant que vous ne fermez pas le fichier).');
    useTable('zh', { 'the Undo button': '撤消按钮' });
    expect(forPhone('已删除第 3 页。按 Ctrl+Z 可恢复。')).toBe('已删除第 3 页。按 撤消按钮 可恢复。');
  });
});

describe('names PDFBrick gives', () => {
  it('a series and a column with no heading', () => {
    useTable('es', { 'Series {n}': 'Serie {n}', 'Column {n}': 'Columna {n}' });
    expect(chartData([['1', '2'], ['3', '4']], s => Number(s)).series.map(s => s.name)).toEqual(['Serie 1', 'Serie 2']);
    expect(jsonRows('[[1, 2], [3, 4]]')[0]).toEqual(['Columna 1', 'Columna 2']);
  });
  it('a new sheet, with no space so formulas need no quotes', async () => {
    const { sheetName } = await import('../src/office/sheet-io');
    expect(sheetName(1)).toBe('Sheet1');
    useTable('fr', { 'Sheet{n}': 'Feuille{n}' });
    expect(sheetName(2)).toBe('Feuille2');
  });
});
