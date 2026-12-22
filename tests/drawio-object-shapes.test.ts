// @vitest-environment happy-dom
// draw.io shapes given a link, a tooltip or data are written inside an <object> or <UserObject>, which holds their id
// and words: they come in with their words, their connectors and, inside a group, in their place.
import { describe, it, expect } from 'vitest';
import { readDrawio } from '../src/formats/diagrams';

const geo = (x: number, y: number) => `<mxGeometry x="${x}" y="${y}" width="120" height="60" as="geometry"/>`;
describe('draw.io: shapes with a link or data', () => {
  it('keep their words and connectors', () => {
    const [r] = readDrawio(`<mxfile><diagram name="P"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
<UserObject label="Router with link" link="https://example.com" id="a"><mxCell style="rounded=0;html=1;" vertex="1" parent="1">${geo(40, 40)}</mxCell></UserObject>
<object label="Switch %port%" placeholders="1" port="7" id="b"><mxCell style="rounded=0" vertex="1" parent="1">${geo(340, 40)}</mxCell></object>
<mxCell id="c" value="Inside" style="rounded=0" vertex="1" parent="b">${geo(10, 200)}</mxCell>
<mxCell id="e1" value="uplink" style="" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"/></mxCell>
<object label="down" id="e2"><mxCell style="" edge="1" parent="1" source="b" target="c"><mxGeometry relative="1" as="geometry"/></mxCell></object>
</root></mxGraphModel></diagram></mxfile>`);
    const { boxes, links } = r.page, by = (s: string) => boxes.find(b => b.text === s)!;
    expect(r.skipped).toBe(0); expect(boxes.map(b => b.text)).toEqual(['Router with link', 'Switch 7', 'Inside']);
    expect(links.map(l => [l.a, l.b, l.label])).toEqual([[by('Router with link').id, by('Switch 7').id, 'uplink'], [by('Switch 7').id, by('Inside').id, 'down']]);
    expect([by('Inside').x - by('Switch 7').x, by('Inside').y - by('Switch 7').y]).toEqual([10, 200]);
  });
});
