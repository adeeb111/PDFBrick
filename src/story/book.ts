// The photo book: a printable PDF. Full scenes get a page each; two half scenes in a row share
// a page. Text cards become text pages. Captions use the bundled fonts, so any language prints.
import { PDFDocument, rgb } from 'pdf-lib';
import type { Story, Scene } from './model';
import { Stamper, type Stamp } from '../tools/_text';
import { t } from '../i18n/i18n';
import { words } from './render';

const PAPER = { a4: [595.28, 841.89], letter: [612, 792] } as const;

/** What the photo book shortens in a scene's words (each output has its own room; the editor says so). */
export function bookCuts(s: Scene, paper: keyof typeof PAPER, first: boolean): string[] {
  const W = PAPER[paper][0], m = 48, out: string[] = [], over = (t: string, size: number, w: number, bold: boolean, max: number) => lines(t, size, w, bold, 999).length > max;
  if (s.kind === 'text') {
    if (over(s.caption || ' ', first ? 30 : 22, W - 2 * m, true, 4)) out.push('heading');
    if (s.text.trim() && over(s.text, 12, W - 2 * m - 40, false, 30)) out.push('text');
  } else if (s.caption.trim() && over(s.caption, 11, W - 2 * m, false, 3)) out.push('caption');
  return out;
}

let measurer: CanvasRenderingContext2D | null = null;
export function lines(text: string, size: number, width: number, bold = false, max = 8): string[] {
  measurer ??= document.createElement('canvas').getContext('2d')!;
  measurer.font = `${bold ? 600 : 400} ${size}px "Noto Sans", "Segoe UI", sans-serif`;
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const w of words(x => measurer!.measureText(x).width, para, width)) {
      const t = line ? `${line} ${w}` : w;
      if (measurer.measureText(t).width <= width || !line) line = t; else { out.push(line); line = w; }
    }
    /* a blank line between paragraphs stays a blank line */
    if (line || !para.trim()) out.push(line);
  }
  // the last line shortened until it fits with its …
  if (out.length > max) { out.length = max; let l = out[max - 1]; while (l && measurer.measureText(`${l}…`).width > width) l = l.slice(0, -1); out[max - 1] = `${l.trimEnd()}…`; }
  return out;
}

/** Whether a line reads right to left: its first letter is Hebrew, Arabic or another right-to-left script. */
const rtl = (s: string) => /^[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFE]/u.test(s.match(/\p{L}/u)?.[0] ?? '');

const dataBytes = (src: string) => Uint8Array.from(atob(src.slice(src.indexOf(',') + 1)), ch => ch.charCodeAt(0));

export async function photoBook(story: Story): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(story.title); doc.setCreator('PDFBrick'); doc.setProducer('PDFBrick');
  const st = new Stamper(doc);
  const [W, H] = PAPER[story.paper], m = 48, ink = story.theme === 'dark' ? '#F1F2F4' : '#1C1E22', muted = story.theme === 'dark' ? '#A3AAB6' : '#5B6270';
  const newPage = () => {
    const p = doc.addPage([W, H]);
    if (story.theme === 'dark') p.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(0.08, 0.09, 0.11) });
    return p;
  };

  // A picture in a box (top-based coordinates), with its caption under it.
  const picture = async (page: ReturnType<typeof newPage>, s: Scene, top: number, boxH: number, stamps: Stamp[]) => {
    const capLines = s.caption.trim() ? lines(s.caption, 11, W - 2 * m, false, 3) : [];
    const capH = capLines.length ? 10 + capLines.length * 15 : 0;
    // one damaged picture does not stop the whole book: it gets an empty frame that says so, the rest print
    let img: Awaited<ReturnType<typeof doc.embedPng>> | undefined;
    try { img = s.src.startsWith('data:image/png') ? await doc.embedPng(dataBytes(s.src)) : await doc.embedJpg(dataBytes(s.src)); } catch { img = undefined; }
    const iw = img?.width || 4, ih = img?.height || 3;
    const availH = boxH - capH, k = Math.min((W - 2 * m) / iw, availH / ih), w = iw * k, h = ih * k;
    const x = (W - w) / 2, y = top + (availH - h) / 2;
    if (img) page.drawImage(img, { x, y: H - y - h, width: w, height: h });
    else {
      page.drawRectangle({ x, y: H - y - h, width: w, height: h, borderColor: rgb(0.6, 0.62, 0.66), borderWidth: 1, borderDashArray: [6, 4] });
      stamps.push({ s: t('That picture could not be read.'), x: W / 2, y: y + h / 2, size: 12, color: muted, anchor: 'middle' });
    }
    capLines.forEach((l, i) => stamps.push({ s: l, x: W / 2, y: y + h + 18 + i * 15, size: 11, color: muted, anchor: 'middle' }));
  };

  const list = story.scenes;
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const page = newPage(), stamps: Stamp[] = [];
    if (s.kind === 'text') {
      const cover = i === 0;
      const ts = cover ? 30 : 22, title = lines(s.caption || ' ', ts, W - 2 * m, true, 4), body = s.text.trim() ? lines(s.text, 12, W - 2 * m - 40, false, 30) : [];
      // a right-to-left line starts at the right margin, as it is read
      const blockH = title.length * ts * 1.2 + (body.length ? 16 + body.length * 18 : 0);
      let y = cover ? (H - blockH) / 2 : m + 40;
      for (const l of title) { y += ts * 1.05; stamps.push({ s: l, x: cover ? W / 2 : rtl(l) ? W - m : m, y, size: ts, color: ink, anchor: cover ? 'middle' : rtl(l) ? 'end' : 'start', bold: true }); y += ts * 0.15; }
      y += 16;
      for (const l of body) { y += 18; stamps.push({ s: l, x: cover ? W / 2 : rtl(l) ? W - m : m, y, size: 12, color: muted, anchor: cover ? 'middle' : rtl(l) ? 'end' : 'start' }); }
    } else if (s.layout === 'half' && list[i + 1] && list[i + 1].kind !== 'text' && list[i + 1].layout === 'half') {
      const half = (H - 2 * m - 24) / 2;
      await picture(page, s, m, half, stamps);
      await picture(page, list[i + 1], m + half + 24, half, stamps);
      i++;
    } else if (s.layout === 'half') {
      // a half-page picture with no half-page picture after it keeps its size: the top half, the rest left blank
      await picture(page, s, m, (H - 2 * m - 24) / 2, stamps);
    } else await picture(page, s, m, H - 2 * m, stamps);
    if (!(i === 0 && s.kind === 'text')) stamps.push({ s: String(doc.getPageCount()), x: W / 2, y: H - 24, size: 9, color: muted, anchor: 'middle' });
    await st.draw(page, stamps);
  }
  await st.finish();
  return doc.save();
}
