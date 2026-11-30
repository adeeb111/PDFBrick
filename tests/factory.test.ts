// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { placeholders, fill } from '../src/tools/automate/factory';
import { emptyPage } from '../src/draw/model';

describe('Document Factory', () => {
  const page = () => {
    const p = emptyPage();
    p.frames.push({ id: 'f', x: 0, y: 0, w: 100, h: 20, html: '<p>Dear <b>{{ Name }}</b>, you owe {{Amount}}.</p>' });
    p.texts.push({ id: 't', text: 'Ref {{ID}}', x: 0, y: 0 });
    p.tables.push({ id: 'g', x: 0, y: 0, cols: [50], rows: [['{{Name}}']], header: false });
    return new Map([[0, p]]);
  };
  it('finds every placeholder once', () => {
    expect(placeholders(page()).sort()).toEqual(['Amount', 'ID', 'Name']);
  });
  it('fills a row and keeps styling, ignoring case and spaces', () => {
    const out = fill(page(), ['name', 'Amount'], ['Priya', '$40']).get(0)!;
    expect(out.frames[0].html).toBe('<p>Dear <b>Priya</b>, you owe $40.</p>');
    expect(out.tables[0].rows[0][0]).toBe('Priya');
    expect(out.texts[0].text).toBe('Ref {{ID}}'); /* no column: left as it is */
  });
  it('does not change the template', () => {
    const t = page(); fill(t, ['Name'], ['X']);
    expect(t.get(0)!.frames[0].html).toContain('{{ Name }}');
  });
});
