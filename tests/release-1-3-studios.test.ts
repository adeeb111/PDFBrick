// @vitest-environment happy-dom
// draw.io files with icons, groups and hidden shapes, found in the check before 1.3.
import { it, expect } from 'vitest';
import { readDrawio } from '../src/formats/diagrams';

const cell = (id: string, style: string, value = '', more = '') => `<mxCell id="${id}" value="${value}" style="${style}" vertex="1" parent="1" ${more}><mxGeometry x="10" y="20" width="40" height="40" as="geometry"/></mxCell>`;
const read = (cells: string) => readDrawio(`<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel>`)[0].page;

it('the words under a picture come with it', () => {
  const p = read(cell('2', 'shape=image;image=data:image/png,iVBORw0KGgo=;', 'Main router'));
  expect(p.pics.length).toBe(1);
  expect(p.texts.map(x => x.text)).toEqual(['Main router']);
  expect(p.texts[0].y).toBeGreaterThan(60);
});
it('a group draws no box of its own, and a hidden shape is not shown', () => {
  const p = read(cell('2', 'group') + cell('3', 'rounded=1;', 'Here') + cell('4', 'rounded=1;', 'Hidden', 'visible="0"') + cell('5', 'group;strokeColor=#FF0000;'));
  expect(p.boxes.map(b => b.text)).toEqual(['Here', '']);
});
it('what stands on a hidden layer is not shown', () => {
  const p = read('<mxCell id="9" parent="0" visible="0"/>' + cell('2', 'rounded=1;', 'On it').replace('parent="1"', 'parent="9"') + cell('3', 'rounded=1;', 'Here'));
  expect(p.boxes.map(b => b.text)).toEqual(['Here']);
});
