// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { outline, slidesFrom, handout } from '../src/office/convert-docs';

describe('documents to slides and back', () => {
  const html = '<h1>Plan 2027</h1><h2>Goals</h2><p>Grow by 10%</p><ul><li>Two new regions</li><li>One new product</li></ul><h2>Risks</h2><p>Hiring</p><p>a</p><p>b</p><p>c</p><p>d</p><p>e</p><p>f</p>';
  it('reads the headings and the lines under them', () => {
    expect(outline(html, 'x')).toEqual([{ title: 'Plan 2027', points: [] }, { title: 'Goals', points: ['Grow by 10%', 'Two new regions', 'One new product'] }, { title: 'Risks', points: ['Hiring', 'a', 'b', 'c', 'd', 'e', 'f'] }]);
    expect(outline('<p>Just words</p>', 'Note')).toEqual([{ title: 'Note', points: ['Just words'] }]);
  });
  it('makes a title slide, a slide a heading, and goes on when there are more than six points', () => {
    let i = 0;
    const s = slidesFrom(outline(html, 'x'), 'x', () => `TF:${i++}`);
    expect(s).toHaveLength(4);
    expect(s[0].frames[0].html).toContain('Plan 2027');
    expect(s[1].frames[1].html).toContain('<li>Two new regions</li>');
    expect(s[3].frames[0].html).toContain('(2)');
  });
  it('makes a handout with each slide and its notes', () => {
    const page = (title: string, note: string) => ({ boxes: [], texts: [], links: [], ink: [], tables: [], pics: [], covers: [], notes: note ? [{ id: 'n', text: note, x: 0, y: 0 }] : [], frames: [{ id: 'a', ph: 'title', x: 0, y: 0, w: 1, h: 1, html: `<p>${title}</p>` }, { id: 'b', x: 0, y: 0, w: 1, h: 1, html: '<ul><li>Point</li></ul>' }] });
    const h = handout([page('Hello', 'Say hi'), page('', '')], 'Talk', { slide: n => `Slide ${n}`, notes: 'Notes:' });
    expect(h).toContain('<h1>Talk</h1><h2>Hello</h2><ul><li>Point</li></ul>');
    expect(h).toContain('<b>Notes:</b> Say hi');
    expect(h).toContain('<h2>Slide 2</h2>');
  });
});
