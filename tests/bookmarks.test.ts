import { describe, it, expect } from 'vitest';
import { PdfActionType, type PdfBookmarkObject } from '@embedpdf/models';
import { flatten, nest, unkeepable } from '../src/tools/_bookmarks';

const web: PdfBookmarkObject = { title: 'Website', target: { type: 'action', action: { type: PdfActionType.URI, uri: 'https://example.com' } } as never };
const page: PdfBookmarkObject = { title: 'Chapter 1', target: { type: 'destination', destination: { pageIndex: 2 } } as never, children: [web] };
const remote: PdfBookmarkObject = { title: 'Other file', target: { type: 'action', action: { type: PdfActionType.RemoteGoto } } as never };

describe('bookmark editor', () => {
  it('a web-address bookmark keeps its address through an edit', () => {
    const flat = flatten([page]);
    expect(flat.map(m => [m.title, m.page, m.level])).toEqual([['Chapter 1', 2, 0], ['Website', -1, 1]]);
    flat[1].title = 'Our website';
    const back = nest(flat);
    expect(back[0].target).toMatchObject({ type: 'destination', destination: { pageIndex: 2 } });
    expect(back[0].children![0]).toMatchObject({ title: 'Our website', target: { type: 'action', action: { uri: 'https://example.com' } } });
  });
  it('a target that cannot be written is named before saving, and left off rather than failing', () => {
    const flat = flatten([remote]);
    expect(unkeepable(flat).map(m => m.title)).toEqual(['Other file']);
    expect(nest(flat)[0].target).toBeUndefined();
  });
});
