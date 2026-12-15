// @vitest-environment happy-dom
// 1.1 Part 12: presenter view's notes, Check slides, the audience's window.
import { describe, it, expect, vi } from 'vitest';
vi.hoisted(() => { (globalThis as Record<string, unknown>).Worker ??= class { postMessage() {} addEventListener() {} removeEventListener() {} terminate() {} onmessage = null; }; });
import { emptyPage, sanitizePage as cleanPage, type DPage } from '../src/draw/model';
import { speakerNotes, CHANNEL } from '../src/workspaces/present';
import { checkSlides, lineUp, contrast } from '../src/workspaces/slide-check';
import { mountAudience } from '../src/workspaces/audience';

const page = (patch: Partial<DPage>): DPage => ({ ...emptyPage(), ...patch });

describe('speaker notes', () => {
  it('are the page\'s sticky notes and what is on the notes layer', () => {
    const p = page({ notes: [{ id: 'n', text: ' Say hello ', x: 0, y: 0 }], frames: [{ id: 'f', x: 0, y: 0, w: 10, h: 10, html: '<p>Point one</p><p>Two &amp; three</p>', layer: 'notes' }, { id: 'g', x: 0, y: 0, w: 10, h: 10, html: '<p>On the slide</p>' }] });
    expect(speakerNotes(p)).toBe('Say hello\n\nPoint one\nTwo & three');
  });
});

describe('Check slides', () => {
  const size = () => ({ w: 960, h: 540 });
  it('finds text off the slide, too small, hard to read, and items nearly lined up', () => {
    const p = page({ frames: [
      { id: 'a', x: 60, y: 40, w: 400, h: 60, html: '<p style="font-size:40px">Title</p>' },
      { id: 'b', x: 62.5, y: 140, w: 400, h: 60, html: '<p style="font-size:9px">Small print</p>' },
      { id: 'c', x: 800, y: 300, w: 300, h: 60, html: '<p style="font-size:20px;color:#DDDDDD">Pale</p>' },
    ] });
    const got = checkSlides([p], size).map(x => `${x.kind}:${x.id}`);
    expect(got.sort()).toEqual(['align:b', 'contrast:c', 'off:c', 'small:b']);
    expect(lineUp(p, checkSlides([p], size))).toBe(1);
    expect(p.frames[1].x).toBe(60);
    expect(checkSlides([p], size).some(x => x.kind === 'align')).toBe(false);
  });
  it('reads colours on a box\'s own fill, and leaves pictures that bleed off the edge alone', () => {
    const p = page({ boxes: [{ id: 'x', text: 'Go', shape: 'rect', x: 100, y: 100, w: 80, h: 40, color: '#FFFFFF', fill: '#2F6FDE', fs: 18 }] as never, pics: [{ id: 'q', x: -20, y: 0, w: 1000, h: 540, src: 'data:image/png;base64,AA==' }] });
    expect(checkSlides([p], size)).toEqual([]);
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 0);
  });
  it('rehearsed times are kept with a page, checked', () => {
    expect(cleanPage({ ...emptyPage(), secs: 42.4 } as never).secs).toBe(42);
    expect(cleanPage({ ...emptyPage(), secs: -1 } as never).secs).toBeUndefined();
    expect(cleanPage({ ...emptyPage(), secs: 'x' } as never).secs).toBeUndefined();
  });
});

describe('Line up', () => {
  it('three nearly lined up end on one edge', () => {
    const p = { ...emptyPage(), frames: [{ id: 'a', x: 500, y: 10, w: 50, h: 20, html: '<p>a</p>' }, { id: 'b', x: 503, y: 60, w: 50, h: 20, html: '<p>b</p>' }], boxes: [{ id: 'c', text: 'c', shape: 'rect', x: 527.5, y: 120, w: 50, h: 20 }] } as never;
    const is = checkSlides([p], () => ({ w: 960, h: 540 }));
    lineUp(p, is);
    const P = p as { frames: { x: number }[]; boxes: { x: number; w: number }[] };
    const ls = [P.frames[0].x, P.frames[1].x, P.boxes[0].x - P.boxes[0].w / 2];
    expect(new Set(ls).size).toBe(1);
    expect(checkSlides([p], () => ({ w: 960, h: 540 })).filter(x => x.kind === 'align')).toEqual([]);
  });
});

describe('the audience\'s window', () => {
  it('shows the slide it is sent, cleaned, and black when asked', async () => {
    mountAudience();
    const send = new BroadcastChannel(CHANNEL);
    send.postMessage({ type: 'frame', img: 'data:image/png;base64,AAAA', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>bad()</script><rect onclick="x()" width="5" height="5"/></svg>', w: 960, h: 540, black: false });
    await new Promise(r => setTimeout(r, 30));
    expect(document.querySelector<HTMLImageElement>('.stage img')!.getAttribute('src')).toBe('data:image/png;base64,AAAA');
    const art = document.querySelector('.aud-svg')!;
    expect(art.querySelector('script')).toBeNull();
    expect(art.querySelector('rect')!.hasAttribute('onclick')).toBe(false);
    send.postMessage({ type: 'frame', img: 'javascript:x', svg: '', w: 960, h: 540, black: true });
    await new Promise(r => setTimeout(r, 30));
    expect(document.querySelector<HTMLImageElement>('.stage img')!.getAttribute('src')).toBe('data:image/png;base64,AAAA');
    expect(document.body.classList.contains('black')).toBe(true);
    send.close();
  });
});
