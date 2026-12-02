import { describe, expect, it } from 'vitest';
import { turnedLink } from '../src/reader/links';

// A 100 x 50 link at (10, 20) from the bottom-left of an unturned 200 x 300 page, i.e. left 10, right 110, bottom 20,
// top 70. The engine gives the turned point of (left, top) with the unturned width and height.
describe('links on turned pages', () => {
  const box = (x: number, y: number) => ({ x, y, w: 100, h: 50 });
  it('leaves an upright page alone', () => {
    expect(turnedLink(box(10, 230), 0)).toEqual({ x: 10, y: 230, w: 100, h: 50 });
  });
  it('a quarter turn: across is the old up, down is the old across', () => {
    /* shown 300 wide, 200 high: x runs over bottom..top (20..70), y over left..right (10..110) */
    expect(turnedLink(box(70, 10), 1)).toEqual({ x: 20, y: 10, w: 50, h: 100 });
  });
  it('a half turn', () => {
    /* x over 200-right..200-left (90..190), y over bottom..top (20..70) */
    expect(turnedLink(box(190, 70), 2)).toEqual({ x: 90, y: 20, w: 100, h: 50 });
  });
  it('three quarters', () => {
    /* shown 300 wide, 200 high: x over 300-top..300-bottom (230..280), y over 200-right..200-left (90..190) */
    expect(turnedLink(box(230, 190), 3)).toEqual({ x: 230, y: 90, w: 50, h: 100 });
  });
});
