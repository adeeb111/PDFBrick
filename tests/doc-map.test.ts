// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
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
