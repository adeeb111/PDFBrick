// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { textWidth } from '../src/draw/display';
import { mapOf, openMap, placeMap, type MapNode } from '../src/office/doc-map';
const doc = (html: string) => { document.body.innerHTML = `<div contenteditable="true">${html}</div>`; return document.body.firstElementChild as HTMLElement; };
const say = (n: MapNode): unknown => (n.kids.length ? [n.text, n.kids.map(say)] : n.text);
describe('the map of a document', () => {
  it('hangs each heading under the one it belongs to, with the points of a short one', () => {
    const ed = doc('<h1 data-style="title">Offer</h1><h1>Terms</h1><p>Pay on day one.</p><h2>Rent</h2><ul><li>Monthly</li><li><p>In advance</p></li></ul><h1>Contact</h1><table><tr><td><p>cell</p></td></tr></table>');
    expect(say(mapOf(ed, 'file'))).toEqual(['Offer', [['Terms', ['Pay on day one.', ['Rent', ['Monthly', 'In advance']]]], 'Contact']]);
  });
  it('no two places lie over each other, and a long document stays in bounds', () => {
    const ed = doc(Array.from({ length: 600 }, (_, i) => `<h${1 + (i % 3)}>Heading number ${i} with a few more words in it to wrap</h${1 + (i % 3)}>`).join('')), { spots, w, h } = placeMap(mapOf(ed, 'Long')); expect(spots.length).toBeLessThanOrEqual(401);
    const by = new Map<number, typeof spots>(); for (const s of spots) by.set(s.x, [...(by.get(s.x) ?? []), s]);
    for (const l of by.values()) { l.sort((a, b) => a.y - b.y); for (let i = 1; i < l.length; i++) expect(l[i].y).toBeGreaterThanOrEqual(l[i - 1].y + l[i - 1].h); }
    expect(Math.max(...spots.map(s => s.y + s.h))).toBeLessThanOrEqual(h); expect(Math.max(...spots.map(s => s.x))).toBeLessThan(w);
  });
  it('a click goes to the place and closes the map; words are text', () => {
    const ed = doc('<h1>One</h1><h1>&lt;img src=x&gt;</h1><p>Here</p>'); openMap(ed, 'D'); expect(document.querySelector('.docmap img')).toBeNull();
    let went = ''; for (const e of ed.children) (e as HTMLElement).scrollIntoView = () => { went = e.textContent!; };
    [...document.querySelectorAll<HTMLElement>('.dmnode')].find(b => b.textContent === 'Here')!.click(); expect(went).toBe('Here'); expect(document.querySelector('.docmap')).toBeNull();
  });
});
describe('the map with other alphabets and the keyboard', () => {
  it('every line fits its box, whatever the letters', () => {
    const ed = doc(`<h1>${'这是一个非常长的中文标题'.repeat(6)}</h1><h1>${'WWMM '.repeat(9)}</h1><h1>${'Internationalisation'.repeat(4)}</h1>`), { spots } = placeMap(mapOf(ed, 'D'));
    for (const s of spots) { expect(s.lines.length).toBeLessThanOrEqual(3); for (const l of s.lines) expect(textWidth(l, 12.5), l).toBeLessThanOrEqual(186); } expect(spots[1].lines[2]).toMatch(/…$/);
  });
  it('Tab stays in the map, on Close and the place last on', () => {
    openMap(doc('<h1>One</h1><h1>Two</h1>'), 'D'); const key = (k: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })), at = () => document.activeElement!.textContent;
    key('ArrowRight'); expect(at()).toBe('One'); key('Tab'); expect(at()).toBe('Close'); key('Tab'); expect(at()).toBe('One'); expect(document.querySelectorAll('.dmnode[tabindex="0"]')).toHaveLength(1); key('Escape'); expect(document.querySelector('.docmap')).toBeNull();
  });
});
