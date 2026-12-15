// @vitest-environment happy-dom
/* Slides: SmartArt's words changed in the diagram's data and drawing, and video and sound found for Present. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { mergePptx } from '../src/office/package';
import { pptxToSlides, slidesToPptx } from '../src/office/pptx-io';
import { slideSig } from '../src/office/origin';
import { sanitizePage, type DPage } from '../src/draw/model';
import { boxWords, setBoxWords, setSmartWords, smartWords } from '../src/office/smartart';
import { MediaLayer, mediaReader, mediaType } from '../src/workspaces/present-media';

const A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"', run = (s: string) => `<a:p><a:pPr lvl="0"/><a:r><a:rPr lang="en-US" b="1"/><a:t>${s}</a:t></a:r></a:p>`;
const data = `<?xml version="1.0"?><dgm:dataModel xmlns:dgm="d" ${A}><dgm:ptLst><dgm:pt modelId="{D1}"><dgm:prSet phldrT="[Text]" phldr="1"/><dgm:spPr/><dgm:t><a:bodyPr/>${run('Pl').replace('</a:p>', '<a:r><a:t>an</a:t></a:r></a:p>')}</dgm:t></dgm:pt><dgm:pt modelId="{D2}"><dgm:t><a:bodyPr/>${run('Why &amp; how')}</dgm:t></dgm:pt><dgm:pt modelId="{P1}" type="pres"><dgm:prSet/></dgm:pt></dgm:ptLst><dgm:cxnLst><dgm:cxn modelId="{C2}" type="presOf" srcId="{D2}" destId="{P1}" srcOrd="0" destOrd="1"/><dgm:cxn modelId="{C1}" type="presOf" srcId="{D1}" destId="{P1}" srcOrd="0" destOrd="0"/></dgm:cxnLst><dgm:extLst><a:ext uri="x"><dsp:dataModelExt xmlns:dsp="http://schemas.microsoft.com/office/drawing/2008/diagram" relId="RID"/></a:ext></dgm:extLst></dgm:dataModel>`;
const sp = (id: string, body: string) => `<dsp:sp modelId="${id}"><dsp:nvSpPr><dsp:cNvPr id="0" name=""/><dsp:cNvSpPr/></dsp:nvSpPr><dsp:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="2500000" cy="1200000"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst/></a:prstGeom></dsp:spPr><dsp:txBody><a:bodyPr/><a:lstStyle/>${body}</dsp:txBody></dsp:sp>`;
const drawing = `<?xml version="1.0"?><dsp:drawing xmlns:dsp="http://schemas.microsoft.com/office/drawing/2008/diagram" ${A}><dsp:spTree><dsp:nvGrpSpPr><dsp:cNvPr id="0" name=""/><dsp:cNvGrpSpPr/></dsp:nvGrpSpPr><dsp:grpSpPr/>${sp('{P1}', run('Plan') + run('Why &amp; how'))}${sp('{P9}', run('Loose'))}</dsp:spTree></dsp:drawing>`;

describe('SmartArt', () => {
  it('words are read only where the data says they come from, and changed in both', () => {
    expect(smartWords(data, drawing, '{P1}')).toEqual(['Plan', 'Why & how']); expect(smartWords(data, drawing, '{P9}')).toBeNull(); expect(smartWords(data.replace('Why', 'Who'), drawing, '{P1}')).toBeNull();
    const r = setSmartWords(data, drawing, '{P1}', ['A <b>$&', 'Why & how'])!;
    expect(smartWords(r.data, r.drawing, '{P1}')).toEqual(['A <b>$&', 'Why & how']);
    expect(r.data).toContain('<a:rPr lang="en-US" b="1"/><a:t>A &lt;b&gt;$&amp;</a:t>'); expect(r.data).not.toContain('phldr="1"'); expect(r.data).toContain('phldrT="[Text]"'); expect(r.drawing).toContain('Loose');
    expect(setSmartWords(data, drawing, '{P1}', ['one'])).toBeNull();
    const big = setSmartWords(data, drawing.replace(/b="1"/g, 'b="1" sz="2400"'), '{P1}', ['A much longer line of words than was there before', 'Why & how'])!; expect(Number(/<a:t>A much/.test(big.drawing) && /sz="(\d+)"/.exec(big.drawing)![1])).toBeLessThan(2000);
    expect(setBoxWords('<p style="font-size:24px">Plan ahead</p>', ['A much longer line of words than was there'])).toContain('font-size: 12px');
    const none = setSmartWords(data, drawing, '{P1}', ['', 'x'])!; expect(smartWords(none.data, none.drawing, '{P1}')).toEqual(['', 'x']);
  });
  it('a box keeps its look with other words', () => {
    const h = '<p style="margin:0"><span style="color:#FF0000"><b>One</b></span> more</p><ul><li>Two</li></ul>'; expect(boxWords(h)).toEqual(['One more', 'Two']);
    expect(setBoxWords(h, ['1 & 2', 'Two'])).toBe('<p style="margin:0"><span style="color:#FF0000"><b>1 &amp; 2</b></span></p><ul><li>Two</li></ul>');
  });
  it('in a deck: the slide itself stays as it was, and a copy of the slide changes only its own diagram', () => {
    const z = safeUnzip(new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-corpus/smartart-deck.pptx')))), part = Object.keys(z).find(n => /slides\/_rels\/slide\d+\.xml\.rels$/.test(n) && strFromU8(z[n]).includes('diagrams/drawing1.xml'))!;
    const rid = /<Relationship\b(?=[^>]*drawing1\.xml)[^>]*\bId="([^"]+)"/.exec(strFromU8(z[part]))![1];
    z['ppt/diagrams/data1.xml'] = strToU8(data.replace('RID', rid)); z['ppt/diagrams/drawing1.xml'] = strToU8(drawing);
    const o = zipSync(z), { slides } = pptxToSlides(o), s = slides.find(p => p.frames.some(f => f.src === 'ppt/diagrams/drawing1.xml#{P1}'))!; if (!s) throw new Error(JSON.stringify(slides.map(p => p.frames.map(f => [f.id, f.src, f.html])))); const sig = slideSig(s);
    const copy: DPage = structuredClone(s), edit = (p: DPage, w: string) => { const f = p.frames.find(x => x.src?.startsWith('ppt/diagrams/drawing1'))!; f.html = setBoxWords(f.html, [w, 'Why & how']); f.mEdit = true; };
    edit(copy, 'Copied'); expect(slideSig(copy)).toBe(sig); edit(s, 'Mine');
    const pages = [...slides, copy], own = <T extends { id: string }>(l: T[]) => l.filter(x => !/^(LY|KP)/.test(x.id));
    const fresh = slidesToPptx(pages.map(p => ({ ...p, covers: own(p.covers), pics: own(p.pics), frames: own(p.frames), boxes: own(p.boxes), ink: own(p.ink) })), { w: 960, h: 540 }, 'x');
    const b = mergePptx(o, fresh, pages.map(p => ({ slide: p.slide, changed: false, smart: p.frames.filter(f => f.mEdit).map(f => ({ part: f.src!.split('#')[0], id: f.src!.split('#')[1], lines: boxWords(f.html) })) }))), n = safeUnzip(b);
    expect(strFromU8(n[s.slide!])).toBe(strFromU8(z[s.slide!])); expect(strFromU8(n['ppt/diagrams/data1.xml'])).toContain('Mine');
    const back = pptxToSlides(b).slides, said = (p: DPage) => p.frames.filter(f => /diagrams/.test(f.src ?? '')).map(f => boxWords(f.html)[0]);
    expect(said(back[slides.indexOf(s)])).toContain('Mine'); expect(said(back[slides.length])).toContain('Copied');
  });
});

describe('video and sound', () => {
  it('are found in the file and laid where their picture is', async () => {
    const f = new Uint8Array(readFileSync(join(__dirname, 'fixtures/office-corpus/full-deck.pptx'))), p = pptxToSlides(f).slides.find(q => q.pics.some(x => x.media))!, pic = p.pics.find(x => x.media)!;
    expect(pic.media).toBe('ppt/media/media1.mp4'); expect(sanitizePage({ ...p, pics: [{ ...pic, src: 'data:image/png;base64,AA', media: '../../x' }] } as never).pics[0].media).toBeUndefined();
    const items = await mediaReader(() => f)(p, 960, 540); expect(items).toHaveLength(1); expect(items[0].type).toBe('video/mp4'); expect(items[0].blob.size).toBeGreaterThan(0); expect(items[0].box[0]).toBeCloseTo(pic.x / 960);
    expect(await mediaReader(() => undefined)(p, 960, 540)).toEqual([]); expect(mediaType('a/b.MP3')).toBe('audio/mpeg'); expect(mediaType('a/b.exe')).toBe('');
  });
  it('one still on the slide goes on playing; the others leave; a window without sound says so', async () => {
    URL.createObjectURL ??= () => 'blob:x'; URL.revokeObjectURL ??= () => {};
    const stage = document.createElement('div'), l = new MediaLayer(stage, {}), it = (id: string) => ({ id, type: 'video/mp4', blob: new Blob(['x']), box: [0, 0, 1, 1] as [number, number, number, number] });
    l.set([it('a'), it('b')]); const a = l.get('a')!; l.set([it('a')]); expect(l.get('a')).toBe(a); expect(stage.children).toHaveLength(1);
    const play = vi.fn().mockRejectedValueOnce(Object.assign(new Error('no'), { name: 'NotAllowedError' })).mockResolvedValue(undefined); a.play = play;
    expect(await l.start(a)).toBe(false); expect(a.muted).toBe(true); expect(await l.start(a)).toBe(true); l.end(); expect(stage.children).toHaveLength(0);
  });
});
