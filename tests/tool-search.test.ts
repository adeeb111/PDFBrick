// @vitest-environment happy-dom
// Tool search (ribbon box, Tools screen, Terminal): each word on its own, plurals, one-letter slips, no matches inside
// other words, and the tool people mean first (PT-293, PT-382, PT-383, PT-384, PT-486).
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { findTools } from '../src/tools/registry';

const ids = (q: string) => findTools(q).map(t => t.id);

describe('tool search', () => {
  it('finds tools from several words in any order, plurals included', () => {
    expect(ids('merge pdfs')[0]).toBe('merge');
    expect(ids('combine pdfs')).toContain('merge');
    expect(ids('delete page')).toContain('remove-pages');
    expect(ids('delete pages')[0]).toBe('remove-pages');
    expect(ids('jpg to pdf')[0]).toBe('images-to-pdf');
    expect(ids('pdf to jpg')[0]).toBe('pdf-to-images');
    expect(ids('image to pdf')[0]).toBe('images-to-pdf');
    expect(ids('number pages')).toContain('page-numbers');
    expect(ids('fill form')).toEqual(expect.arrayContaining(['fill-form', 'fill-many']));
    expect(ids('move pages')).toContain('organize');
    expect(ids('add page')).toContain('add-blank');
  });
  it('does not match letters inside another word', () => {
    expect(ids('word')).not.toContain('protect');
    expect(ids('word')).not.toContain('unlock');
    expect(ids('word')).toEqual(expect.arrayContaining(['office-to-pdf', 'pdf-to-word', 'word-count']));
    expect(ids('move pages')).not.toContain('remove-pages');
  });
  it('allows one slip of the keyboard', () => {
    expect(ids('mrege')[0]).toBe('merge');
    expect(ids('sgin')[0]).toBe('sign');
    expect(ids('singature')[0]).toBe('sign');
    expect(ids('compres')[0]).toBe('compress');
  });
  it('puts the tool people mean first', () => {
    expect(ids('convert').slice(0, 3)).toContain('office-to-pdf');
    expect(ids('convert')[0]).not.toBe('screenshots');
    expect(ids('lock')[0]).toBe('protect');
    expect(ids('compare')[0]).toBe('compare');
    expect(ids('signature')[0]).toBe('sign');
  });
  it('knows common other words for a tool', () => {
    expect(ids('shrink')[0]).toBe('compress');
    expect(ids('esign')[0]).toBe('sign');
    expect(ids('jpeg')).toContain('images-to-pdf');
    expect(ids('tiff')).toContain('images-to-pdf');
    expect(ids('archive')).toContain('pdfa');
    expect(ids('properties')).toContain('metadata');
  });
});
