// Bangla, Hindi and the other Indic scripts in a PDF whose text is stored wrongly. Word (with Vrinda or Nirmala UI) and
// some other makers write a table that turns the shapes on the page back into letters, and for joined letters it often
// gives other letters: copying from the PDF, or reading it here, gives words that are not the words shown ("পরর" for
// "পরে", "িাড়া" for "ভাড়া"). Such a page is read by eye instead: PDFBrick's own offline OCR, which knows Bangla.

import { misplaced } from './repair';

/** Scripts read by eye when broken, and the OCR language for each. */
const SCRIPTS: [RegExp, string][] = [
  /* (Marathi by its own letters ळ and ऱ, before Hindi; Hindi by its letters, not the danda other scripts use too) */
  [/[ঀ-৿]/, 'ben'], [/[\u0933\u0931]/, 'mar'], [/[\u0900-\u0963\u0966-\u097F]/, 'hin'], [/[஀-௿]/, 'tam'], [/[ఀ-౿]/, 'tel'], [/[\u0A00-\u0A7F]/, 'pan'], [/[\u0E00-\u0E7F]/, 'tha'],
  /* (Urdu by its own letters (not ں or ھ, which a broken Persian line can show), then Persian by its own, before
     Arabic) */
  [/[\u0679\u0688\u0691\u06D2]/, 'urd'], [/[\u067E\u0686\u0698\u06AF\u06A9\u06CC]/, 'fas'], [/[\u0600-\u06FF]/, 'ara'],
  [/[\u0A80-\u0AFF]/, 'guj'], [/[\u0B00-\u0B7F]/, 'ori'], [/[\u0D00-\u0D7F]/, 'mal'], [/[\u0C80-\u0CFF]/, 'kan'], [/[\u0D80-\u0DFF]/, 'sin'],
  [/[\u1780-\u17FF]/, 'khm'], [/[\u0E80-\u0EFF]/, 'lao'], [/[\u1000-\u109F]/, 'mya'], [/[\u1200-\u139F\u2D80-\u2DDF]/, 'amh'], [/[\u10A0-\u10FF]/, 'kat'], [/[\u0530-\u058F]/, 'hye'],
  [/[\u0590-\u05FF]/, 'heb'], [/[\u0370-\u03FF\u1F00-\u1FFF]/, 'ell'],
];
const INDIC = /[ऀ-෿]/;
const CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/u, NOSPACE = /[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF]/u;

const CHILLU: Record<string, string> = { 'ണ': '\u0D7A', 'ന': '\u0D7B', 'ര': '\u0D7C', 'ല': '\u0D7D', 'ള': '\u0D7E', 'ക': '\u0D7F' };

/** The reader's text in the forms text is written and searched in, for a language (as "tam" or "ben+eng"). */
export function tidyOcr(text: string, lang: string): string {
  return text
    /* (without the direction marks the reader puts in, or the joiners it puts in Tamil, Hindi, Marathi, Punjabi,
       Malayalam, Kannada, Gujarati and Odia, which use none; Sinhala keeps its joiner, which makes its conjuncts) */
    .replace(/[\u200E\u200F]/g, '')
    /* (Malayalam's final consonants as the one letters they are now, not with a virama and a joiner) */
    .replace(/([ണനരലളക])\u0D4D\u200D/g, (m, c: string) => (lang.startsWith('mal') ? CHILLU[c] : m))
    .replace(/[\u200C\u200D]/g, m => (/^(tam|hin|mar|pan|mal|kan|guj|ori)/.test(lang) || (m === '\u200C' && lang.startsWith('sin')) ? '' : m))
    /* (Burmese's and Armenian's full stops, which the reader takes for a bracket or a colon) */
    .replace(/(?<=[\u1000-\u109F])[\]|](?=\s|$)/g, '\u104B').replace(/(?<=[\u0531-\u0587]):(?=\s|$)/g, '\u0589')
    /* (in the forms the text is searched in: Greek's μ, not the micro sign; Thai's ำ in one) */
    .replace(/\u00B5/g, lang.startsWith('ell') ? '\u03BC' : '\u00B5').replace(/\u0E4D\u0E32/g, '\u0E33')
    /* (Urdu: no word starts with the two-eyed ھ, which the reader takes the word-initial ہ of Nastaliq for) */
    .replace(/(^|[^\u0600-\u06FF])\u06BE/g, (m, a) => (lang.startsWith('urd') ? `${a}\u06C1` : m))
    /* (Amharic's full stop, which the reader gives as two word spaces) */
    .replace(/\u1361\u1361/g, m => (lang.startsWith('amh') ? '\u1362' : m))
    /* (modern Greek with one accent: the reader puts in ancient Greek's breathings and circumflexes) */
    .replace(/[\u1F00-\u1FFF]/g, m => (lang.startsWith('ell') ? m.normalize('NFD').replace(/[\u0313\u0314\u0345]/g, '').replace(/[\u0342\u0300]/g, '\u0301').normalize('NFC') : m)).normalize('NFC');
}

/** How tall a line's letters read best, in pixels, for a language (the Punjabi model reads nothing from big letters). */
export function letterPx(lang: string): number { return lang.startsWith('pan') ? 28 : 48; }

/* Hindi's and Marathi's most common words: Hindi has Marathi's letters too, in names ("तमिळ", "शेळके") */
const count = (s: string, words: string) => (s.match(new RegExp(`(?<![\\p{L}\\p{M}])(?:${words})(?![\\p{L}\\p{M}])`, 'gu')) ?? []).length;
const hindi = (s: string) => count(s, 'है|हैं|और|में|नहीं|था|थी|थे|के|को|से|यह|पर') > count(s, 'आहे|आहेत|आणि|होते|होता|होती|नाही|या|हे|ही|हा|तो|ते|व|मध्ये|केली|केले');

/** The OCR language for a piece of text in an Indic script (with English beside it when the line has English words:
 *  English alone beside the script makes the reader take some of its letters for Latin ones), or null for other text. */
export function ocrLangOf(text: string, page = ''): string | null {
  const first = SCRIPTS.find(([re]) => re.test(text));
  if (!first) return null;
  /* (a line without Marathi's own letters, on a page that has them, is Marathi too) */
  const lang = /^(hin|mar)$/.test(first[1]) && /[\u0933\u0931]/.test(text + page) ? (hindi(`${text}\n${page}`) ? 'hin' : 'mar') : first[1];
  /* (a word of another script in the line, three letters or more, is read with that script's reader beside it; stray
     letters are the file's mistakes) */
  const block = (l: string) => (/^(ara|urd|fas)$/.test(l) ? 'arabic' : /^(hin|mar)$/.test(l) ? 'deva' : l);
  const other = SCRIPTS.find(([re, l]) => block(l) !== block(lang) && re.test(text) && new RegExp(`(?:(?:${re.source})\\p{M}*){3}`, 'u').test(text));
  return [lang, ...(other ? [other[1]] : []), ...(/[A-Za-z]{2}/.test(text) ? ['eng'] : [])].join('+');
}

/** Whether the text of a page (its lines) is in an Indic script stored wrongly, so it must be read by eye. */
export function brokenIndic(lines: string[]): boolean {
  const text = lines.filter(l => INDIC.test(l)).join('\n');
  if (!text) return false;
  const letters = (text.match(/[ऀ-෿]/g) ?? []).length, stray = misplaced([text]);
  /* (a few stray signs can be typing slips or a list of signs; more, and about one in a hundred letters, is the PDF) */
  return stray >= Math.max(4, letters / 120);
}

export type Box = { x: number; y: number; w: number; h: number };
type Word = { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } };

export type Reader = { read(picture: HTMLCanvasElement, boxes: Box[], minConf?: number, line?: boolean): Promise<string[]>; done(): Promise<void> };

/** An OCR reader kept open for many pictures (a whole document): the language is loaded once. */
export async function openReader(lang: string): Promise<Reader> {
  const base = new URL('./ocr/', location.href).href;
  const { createWorker } = await import('tesseract.js');
  /* (a right-to-left language's words are read from the right) */
  const rtl = /^(ara|urd|fas|heb)/.test(lang);
  const { startLimited, readLimited } = await import('./ocr-limits');
  const worker = await startLimited(createWorker(lang.split('+'), 1, { workerPath: `${base}worker.min.js`, corePath: base, langPath: base, gzip: true, workerBlobURL: false, cacheMethod: 'none' } as never));
  return {
    async read(picture, boxes, minConf = 20, line = false) {
      /* (one line: read as one line of text) */
      await worker.setParameters({ tessedit_pageseg_mode: (line ? '7' : '3') as never });
      const res = await readLimited(worker, worker.recognize(picture, {} as never, { blocks: true } as never));
      const blocks = (res.data as unknown as { blocks?: { paragraphs: { lines: { words: Word[] }[] }[] }[] }).blocks ?? [];
      const words: Word[] = [];
      for (const b of blocks) for (const p of b.paragraphs) for (const l of p.lines) for (const w of l.words) if (w.text.trim() && w.confidence > minConf) words.push(w);
      /* (a word read unsurely, read again by itself: across a whole line the reader can run two words into one shape,
         "চ্ন্তা" for "চিন্তা ঘুরপাক") */
      if (line) for (let i = 0; i < words.length; i++) {
        const w = words[i];
        if (w.confidence >= 60) continue;
        const hgt = w.bbox.y1 - w.bbox.y0, px = Math.round(hgt * 0.3), x0 = Math.max(0, w.bbox.x0 - px), y0 = Math.max(0, w.bbox.y0 - px);
        const c = document.createElement('canvas'); c.width = Math.min(picture.width - x0, w.bbox.x1 - w.bbox.x0 + 2 * px); c.height = Math.min(picture.height - y0, hgt + 2 * px);
        if (c.width < 4 || c.height < 4) continue;
        const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(picture, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
        const again = await readLimited(worker, worker.recognize(c, {} as never, { blocks: true } as never));
        const got = ((again.data as unknown as { blocks?: { paragraphs: { lines: { words: Word[] }[] }[] }[] }).blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => l.words))).filter(x => x.text.trim());
        const sure = got.length ? got.reduce((a, x) => a + x.confidence, 0) / got.length : 0;
        if (sure > w.confidence + 15) { words.splice(i, 1, ...got.map(x => ({ ...x, bbox: { x0: x.bbox.x0 + x0, y0: x.bbox.y0 + y0, x1: x.bbox.x1 + x0, y1: x.bbox.y1 + y0 } }))); i += got.length - 1; }
      }
      /* (a word is one line's only: the one its middle is nearest to, where two lines' boxes both reach it) */
      const off = (w: Word, b: Box) => Math.abs((w.bbox.y0 + w.bbox.y1) / 2 - (b.y + b.h / 2));
      return boxes.map(b => {
        /* (a word belongs to the box its middle is in: across, a little either side; up and down, inside it; read as one
           line, a word whose marks reach far up or down is the line's still) */
        const pad = b.h * (line ? 0.6 : 0.15);
        return tidyOcr(words.filter(w => { const cx = (w.bbox.x0 + w.bbox.x1) / 2, cy = (w.bbox.y0 + w.bbox.y1) / 2; const on = (q: Box, p: number) => cx >= q.x - q.h && cx <= q.x + q.w + q.h && cy >= q.y - p && cy <= q.y + q.h + p; return on(b, pad) && !boxes.some(q => q !== b && on(q, q.h * (line ? 0.6 : 0.15)) && off(w, q) < off(w, b)); })
          .sort((p, q) => rtl ? q.bbox.x1 - p.bbox.x1 : p.bbox.x0 - q.bbox.x0)
          /* (no space between Chinese or Japanese characters, or Thai letters close together, which the reader gives a
             word each) */
          .reduce((o, w) => {
            /* (Burmese spaces its phrases, a narrower gap than the reader leaves between Thai words) */
            const t = w.text.trim(), last = o.last, close = last && w.bbox.x0 - last.bbox.x1 < (w.bbox.y1 - w.bbox.y0) * (/[\u1000-\u109F]/.test(t) ? 0.2 : 0.8);
            const tight = last && ((CJK.test(o.text.slice(-1)) && CJK.test(t.charAt(0))) || (close && NOSPACE.test(o.text.slice(-1)) && NOSPACE.test(t.charAt(0))));
            return { text: o.text + (o.text && !tight ? ' ' : '') + t, last: w };
          }, { text: '', last: null as Word | null }).text, lang);
      });
    },
    done: () => worker.terminate().then(() => undefined),
  };
}

/* readers kept warm between reads, a language each: loading one takes a second or more; let go after a while unused */
const pool = new Map<string, { reader: Promise<Reader>; queue: Promise<unknown>; busy: number; used: number; timer?: ReturnType<typeof setTimeout> }>();
const IDLE = 120_000;
function slot(lang: string) {
  let s = pool.get(lang);
  if (!s) {
    /* (two at most: each holds a model and the reader's memory; the one used longest ago goes, one at work only when
       both are) */
    if (pool.size >= 2) { const [old, o] = [...pool].sort((a, b) => Number(a[1].busy > 0) - Number(b[1].busy > 0) || a[1].used - b[1].used)[0]; pool.delete(old); clearTimeout(o.timer); void o.queue.then(() => o.reader).then(r => r.done()).catch(() => {}); }
    const made = { reader: openReader(lang), queue: Promise.resolve() as Promise<unknown>, busy: 0, used: 0 };
    s = made;
    pool.set(lang, made);
    /* (one that cannot load is not kept) */
    made.reader.catch(() => { if (pool.get(lang) === made) pool.delete(lang); });
  }
  return s;
}
function idle(lang: string) {
  const s = pool.get(lang);
  if (!s) return;
  clearTimeout(s.timer);
  /* (not while it reads; let go after the reads queued) */
  if (s.busy) return;
  s.timer = setTimeout(() => { if (pool.get(lang) === s && !s.busy) { pool.delete(lang); void s.queue.then(() => s.reader).then(r => r.done()).catch(() => {}); } }, IDLE);
}

/** Starts loading the reader for a language, so a read soon after is quick. */
export function warmReader(lang: string) { slot(lang); idle(lang); }

/** A reader for a language, shared and kept warm: reads one picture at a time; done() only lets it rest. */
export function sharedReader(lang: string): Reader {
  return {
    read(picture, boxes, minConf, line) {
      const s = slot(lang);
      /* (the one used last is kept longest) */
      s.used = Date.now();
      s.busy++; clearTimeout(s.timer);
      const run = s.queue.then(async () => { try { return await (await s.reader).read(picture, boxes, minConf, line); } finally { s.busy--; idle(lang); } });
      s.queue = run.catch(() => {});
      return run;
    },
    done: async () => { idle(lang); },
  };
}

/** The words on a picture read by eye, for each box (in the picture's pixels), with the language's shared reader. */
export async function readBoxes(picture: HTMLCanvasElement, boxes: Box[], lang: string, minConf = 20, line = false): Promise<string[]> {
  return sharedReader(lang).read(picture, boxes, minConf, line);
}
