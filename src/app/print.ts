import { keepTyping } from './typing';
import { ask, askText } from './form';
// Print Studio (Ctrl+P, the Print button). Choose what is being made (ordinary printing, several pages a sheet, a
// booklet, a poster, handouts, photos, labels, an engineering drawing at scale), the pages and the paper, and the marks
// to add; the preview shows each sheet as it will come out, because it is drawn from the same print-ready PDF that is
// printed or saved. Print Doctor checks the job first and offers fixes; the estimate counts the paper and measures the
// ink. In the Windows and Linux apps the printer, copies, two-sided printing, collating and colour are set here and the
// PDF goes to the printer as vector; elsewhere the sheets are drawn at the chosen quality and the system print window opens.
// Unsaved drawings print as they are, without being put into the file.
import { state, controller, renderer } from './state';
import { drawings } from '../draw/store';
import { toast, esc, download } from './dom';
import { fromDesktop, isTauri } from './native';
import { onLinux } from '../core/system';
import { counterReady, openCounter } from '../counter/shop';
import { may, refused, rightsOf } from '../core/rights';
import { chosenPages, perLabelSheet, layoutSheets, paperUse, duplexFor, marginOn, ONE_SIDED, areaFromDrag, textOver, fitToPrinter, PAPERS, PHOTOS, LABELS, MARGIN, type PrintOpts, type Sheet, type Handling, type Paper, type PaintKind, type Cell } from './print-layout';
import type { PDFDocument } from 'pdf-lib';
import type { NativePrinter, PaperPlan } from '../print/native';
import type { Finding } from '../print/doctor';
import type { Coverage, InkPrices } from '../print/ink';
import { MARKS } from '../ui/marks';
import { t, tn, locale } from '../i18n/i18n';

const KEY = 'pdfbrick.print';
const MM = 72 / 25.4;
const mm = (pt: number) => Math.round((pt / MM) * 10) / 10;

function remembered(): Partial<PrintOpts> { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } }
// Copies, labels already used, and the header, footer and watermark text belong to one job: kept, they would print
// five copies of the next file, or another file's name at its top. Saved settings (presets) keep them.
function remember(o: PrintOpts) { const { which: _w, range: _r, subset: _s, reverse: _v, area: _a, areaAll: _aa, paint: _p, skip: _k, hide: _hd, copies: _c, labelSkip: _l, header: _h, footer: _f, watermark: _m, ...keep } = o; try { localStorage.setItem(KEY, JSON.stringify(keep)); } catch { /* not kept */ } }

let busy = false;

/** The document as it looks now, unsaved drawings and text boxes included, without changing the file. */
export async function snapshot(id: string): Promise<Uint8Array> {
  keepTyping();
  const bytes = controller.current(id).bytes;
  if (!drawings.isDirty(id)) return bytes;
  const all = new Map(drawings.allPages(id));
  const { flowFrame, flowSize, documentOp } = await import('../office/flow');
  const flow = flowFrame(all.get(0));
  if (flow) { const [w, h] = flowSize(flow.flow); return (await documentOp(all, 'flatten', { w, h })).run(bytes); }
  const { saveDrawingsOp } = await import('../draw/pdf');
  const { layoutPages } = await import('../text/layout');
  /* (a deck prints its slides without the speaker's notes, as PowerPoint does) */
  const { isDeck } = await import('../office/hidden-slides');
  return saveDrawingsOp(all, 'flatten', await layoutPages(all), [], { slides: isDeck(id) }).run(bytes);
}

export async function printActive() {
  const id = state.activeDoc;
  if (!id) { toast(t('Open a file to print it.')); return; }
  if (!may(id, 'print')) { toast(refused('print', rightsOf(id)), 'bad'); return; }
  if (document.querySelector('.printdlg')) return;
  if (busy) { toast(t('Print Studio is opening…')); return; }
  /* the file's own tests first: a failing one stops it unless the person says to print anyway */
  if (!(await (await import('./doc-tests')).mayPublish(id, 'print'))) return;
  busy = true;
  try {
    let bytes = await snapshot(id);
    /* (a rights server can ask for the reader's name on what is printed, as on the screen) */
    const mark = rightsOf(id).mark;
    if (mark) bytes = await (await import('../tools/edit/watermark')).applyWatermark(bytes, { text: [mark, new Date().toLocaleDateString()].join('  '), layout: 'tile', size: 24, opacity: 22, color: '#808080' }, null);
    const pc = await import('../core/page-color');
    const { PDFDocument } = await import('pdf-lib');
    const colored = pc.hasPageColor(await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true }));
    const sizes = await renderer.withDoc(bytes, async (_e, doc) => doc.pages.map(p => ({ w: p.size.width, h: p.size.height })));
    const { hiddenSlides } = await import('../office/hidden-slides');
    await studio({ id, name: controller.get(id).name, bytes, sizes, colored, current: Math.min(state.currentPage, sizes.length - 1) }, { hide: hiddenSlides(id) });
  } catch (e) {
    toast(t('Could not print: {error}', { error: String((e as Error).message ?? e) }), 'bad');
  } finally { busy = false; }
}

/** Print Studio for bytes that are not an open file: several files at once, or what Document Factory just made. */
/** False when Print Studio is already open or opening, so the caller (Factory, Print several files) can keep the
 *  file and say so instead of the request vanishing. */
export async function printBytes(name: string, bytes: Uint8Array, start?: Partial<PrintOpts>): Promise<boolean> {
  if (busy || document.querySelector('.printdlg')) { toast(t('Print Studio is already open; {name} was not sent to it. Close it, then print {name} again.', { name })); return false; }
  busy = true;
  try {
    const pc = await import('../core/page-color');
    const { PDFDocument } = await import('pdf-lib');
    const colored = pc.hasPageColor(await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true }));
    const sizes = await renderer.withDoc(bytes, async (_e, doc) => doc.pages.map(p => ({ w: p.size.width, h: p.size.height })));
    await studio({ id: '', name, bytes, sizes, colored, current: 0 }, start);
    return true;
  } catch (e) {
    toast(t('Could not print: {error}', { error: String((e as Error).message ?? e) }), 'bad');
    return false;
  } finally { busy = false; }
}

interface Job { id: string; name: string; bytes: Uint8Array; sizes: { w: number; h: number }[]; colored: boolean; current: number }

type Opened = Parameters<Parameters<typeof renderer.withDoc>[1]>;
interface HeldDoc { render(page: number, scale: number): Promise<string>; close(): void }
/** A PDF kept open in PDFium until close(), so each of its pages can be drawn without opening it again. It is closed
 *  once the drawings already asked for have finished. */
function holdDoc(bytes: Uint8Array): HeldDoc {
  let release!: () => void, closed = false;
  const gate = new Promise<void>(r => { release = r; });
  const busy = new Set<Promise<unknown>>();
  const ready = new Promise<Opened>((ok, fail) => {
    renderer.withDoc(bytes, async (e, d) => { ok([e, d]); await gate; while (busy.size) await Promise.allSettled([...busy]); }).catch(fail);
  });
  ready.catch(() => { /* reported by render */ });
  return {
    async render(page, scale) {
      const [e, d] = await ready;
      if (closed) throw new Error(t('The preview was replaced.'));
      const p = e.renderPage(d, d.pages[page], { scaleFactor: scale, withAnnotations: false }).toPromise();
      busy.add(p);
      try { return URL.createObjectURL(await p as Blob); } finally { busy.delete(p); }
    },
    close() { closed = true; release(); },
  };
}

/** Runs work that can wait (sheets not on screen, the ink estimate) when the window has nothing else to do. */
function whenIdle(fn: () => Promise<void> | void) {
  const run = () => { void Promise.resolve().then(fn).catch(() => { /* drawn again when needed */ }); };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 1000 }); else setTimeout(run, 50);
}
/** Gives the window back between slices of long work, so a click or a key is answered in between. */
const idleSlice = () => new Promise<void>(r => whenIdle(r));

/* a function, so the names are in the language chosen when the window opens */
const MODES = (): [Handling, string][] => [['scale', t('Standard')], ['multi', t('Several a sheet')], ['booklet', t('Booklet')], ['tile', t('Poster')], ['handout', t('Handouts')], ['photo', t('Photos')], ['labels', t('Labels and cards')], ['engineering', t('Engineering')]];
const opt = (v: string, l: string, on: boolean) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(l)}</option>`;
const SEL = (name: string, value: string, opts: [string, string][], label?: string) => `<select name="${name}"${label ? ` aria-label="${esc(label)}"` : ''}>${opts.map(([v, l]) => opt(v, l, v === value)).join('')}</select>`;
const CHK = (name: string, on: boolean | undefined, label: string) => `<label class="chk"><input type="checkbox" name="${name}"${on ? ' checked' : ''}> ${label}</label>`;
const NUM = (name: string, v: number, min: number, max: number, step: number, unit: string, label: string) => `<span class="withunit"><input type="number" name="${name}" value="${v}" min="${min}" max="${max}" step="${step}" aria-label="${esc(label)}"><em>${unit}</em></span>`;
const LINE = (label: string, control: string) => `<div class="pline"><span>${label}</span>${control}</div>`;

async function studio(job: Job, start?: Partial<PrintOpts>) {
  const r = { ...remembered(), ...start };
  const o: PrintOpts = {
    which: 'all', range: '', subset: 'all', reverse: false, handling: r.handling ?? 'scale', sizing: r.sizing ?? 'fit', scale: r.scale ?? 100, paper: r.paper ?? 'auto',
    orient: r.orient ?? 'auto', perSheet: r.perSheet ?? 2, gray: r.gray ?? false, marks: r.marks ?? true, white: r.white ?? false,
    paperW: r.paperW ?? 612, paperH: r.paperH ?? 792, margin: r.margin ?? MARGIN, gutter: r.gutter ?? 0, overlap: r.overlap ?? 18, rightBind: r.rightBind ?? false, signature: r.signature ?? 0,
    cutGuides: r.cutGuides ?? false, borders: r.borders ?? false, tileLabels: r.tileLabels ?? true, assembly: r.assembly ?? true, ruler: r.ruler ?? true,
    header: '', footer: '', watermark: '', noteLines: r.noteLines ?? true, slideNumbers: r.slideNumbers ?? true, photo: r.photo ?? 'passport-us', photoFill: r.photoFill ?? true,
    label: r.label ?? 'avery-5160', labelRun: r.labelRun ?? 'repeat', labelSkip: 0, scaleFrom: r.scaleFrom ?? 1, scaleTo: r.scaleTo ?? 1, area: null, areaAll: false, paint: [], skip: [], hide: start?.hide ?? [],
    quality: r.quality ?? 'normal', copies: 1, duplex: r.duplex ?? 'off', collate: r.collate ?? true, printer: r.printer ?? '',
  };
  const total = job.sizes.length;
  const { printers, noPrinter, askPrinter, fitPaper } = await import('../print/native');
  const list = await printers();
  const native = !!list?.length;
  if (native && !list!.some(p => p.name === o.printer)) o.printer = list![0].name;
  /* the remembered two-sided setting is not shown, nor sent, for a printer that prints one side only */
  if (native) Object.assign(o, fitToPrinter(o, list!.find(p => p.name === o.printer && !p.unknown)));
  const { presets } = await import('../print/presets');

  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<form class="dialog printdlg studio" role="dialog" aria-modal="true" aria-label="${esc(t('Print'))}">
    <h2>${t('Print {name}', { name: `<span class="pname">${esc(job.name)}</span>` })}</h2>
    <div class="pmodes" role="radiogroup" aria-label="${esc(t('What to make'))}">${MODES().map(([v, l]) => `<label><input type="radio" name="handling" value="${v}"${v === o.handling ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>
    <div class="pcols">
      <div class="popts">
        ${native ? `<details class="pfold" data-fold="printer"><summary><b>${t('Printer')}</b><span class="psumm"></span></summary><div class="pfbody">
          <div class="pline"><span>${t('Printer')}</span><select name="printer" aria-label="${esc(t('Printer'))}">${list!.map(p => opt(p.name, p.isDefault ? t('{name} (default)', { name: p.name }) : p.name, p.name === o.printer)).join('')}</select></div>
          <div class="ptwo"><div class="pline"><span>${t('Copies')}</span>${NUM('copies', o.copies ?? 1, 1, 999, 1, '', t('Copies'))}</div>${LINE(t('Two-sided'), SEL('duplex', o.duplex!, [['off', t('Off')], ['long', t('Flip on long edge')], ['short', t('Flip on short edge')]], t('Two-sided')))}</div><p class="hint pduplex" hidden></p>
          <div class="pflags">${CHK('collate', o.collate, t('Collate'))}${CHK('gray', o.gray, t('Grayscale'))}<span class="pcaps hint"></span></div><p class="hint ppaperfit" role="status" hidden></p>
        </div></details>` : `<details class="pfold" data-fold="printer"><summary><b>${t('Printing')}</b><span class="psumm"></span></summary><div class="pfbody">
          <div class="ptwo">${LINE(t('Copies'), NUM('copies', o.copies ?? 1, 1, 999, 1, '', t('Copies')))}${LINE(t('Two-sided'), SEL('duplex', o.duplex!, [['off', t('Off')], ['long', t('Long edge')], ['short', t('Short edge')]], t('Two-sided')))}</div><p class="hint pduplex" hidden></p>
          <div class="pflags">${CHK('gray', o.gray, t('Grayscale'))}</div>
          ${noPrinter() ? `<p class="hint">${esc(noPrinter())} ${t('The pages come out smaller there, at about 80% of their size or less. Save as PDF keeps their exact size.')}</p>` : ''}<p class="hint">${t('Copies and two-sided count toward the estimate; set them again in the system print window.')}</p>
        </div></details>`}
        <details class="pfold" data-fold="pages"><summary><b>${t('Pages')}</b><span class="psumm"></span></summary><div class="pfbody">
          <div class="pwhich">
            <label class="chk"><input type="radio" name="which" value="current"> ${t('Current page ({n})', { n: job.current + 1 })}</label>
            <label class="chk"><input type="radio" name="which" value="all" checked> ${t('All {n}', { n: total })}</label>
            <div class="prow"><label class="chk"><input type="radio" name="which" value="custom"> ${t('Pages')}</label><div class="prange"><input name="range" placeholder="1-3, 5, 8-" autocomplete="off" spellcheck="false" aria-label="${esc(t('Pages to print'))}"><span>/ ${total}</span></div></div>
          </div>
          <div class="ptwo">${LINE(t('Subset'), SEL('subset', 'all', [['all', t('All in range')], ['odd', t('Odd only')], ['even', t('Even only')]]))}<div class="pflags">${CHK('reverse', false, t('Reverse'))}</div></div>
          <div class="ph" data-h="scale engineering"><div class="pflags">${CHK('part', false, t('Only part of the page'))}<span class="hint parthint" hidden>${t('Drag on the preview to choose it.')}</span><span class="ppartall" hidden>${CHK('partAll', !!o.areaAll, t('Same part of every page'))}</span><button type="button" class="linkbtn" data-area hidden>${t('Choose again')}</button></div><p class="hint partkept" hidden>${t('Only this part prints. Save as PDF keeps only this part too, as a picture of it.')}</p></div>
          <p class="phidden hint" hidden></p><p class="pskipped hint" hidden></p>
        </div></details>
        <details class="pfold pmode" data-fold="layout"><summary><b>${t('Layout')}</b><span class="psumm"></span></summary><div class="pfbody">
          <div class="ph" data-h="scale">
            <div class="pradios">${[['fit', t('Fit to the paper')], ['shrink', t('Shrink large pages only')], ['actual', t('Actual size')], ['custom', t('Custom scale')]].map(([v, l]) => `<label class="chk"><input type="radio" name="sizing" value="${v}"${o.sizing === v ? ' checked' : ''}> ${l}</label>`).join('')}</div>
            ${LINE(t('Scale'), NUM('scale', o.scale, 10, 400, 5, '%', t('Custom scale')))}
          </div>
          <div class="ph" data-h="multi">${LINE(t('Pages a sheet'), SEL('perMulti', String([2, 4, 6, 9, 16].includes(o.perSheet) ? o.perSheet : 2), [['2', '2'], ['4', '4'], ['6', '6'], ['9', '9'], ['16', '16']]))}</div>
          <div class="ph" data-h="booklet">
            <div class="ptwo">${LINE(t('Binding gutter'), NUM('gutter', mm(o.gutter ?? 0), 0, 40, 1, 'mm', t('Binding gutter')))}${LINE(t('Signatures'), SEL('signature', String(o.signature ?? 0), [['0', t('One folded stack')], ['4', tn(4, '{n} sheet each', '{n} sheets each')], ['5', tn(5, '{n} sheet each', '{n} sheets each')], ['8', tn(8, '{n} sheet each', '{n} sheets each')]]))}</div>
            <div class="pflags">${CHK('rightBind', o.rightBind, t('Bound on the right (right-to-left reading)'))}</div>
            <p class="hint">${t('Print on both sides, flipping on the short edge. Stack each signature, fold it, then stitch or glue.')}</p>
            <p class="hint pbookone" hidden>${t('This printer prints on one side only, so the sheets will not fold into a booklet. Choose a two-sided printer.')}</p>
          </div>
          <div class="ph" data-h="tile">
            <div class="ptwo">${LINE(t('Size'), NUM('tileScale', o.scale, 25, 1000, 25, '%', t('Poster size')))}${LINE(t('Overlap'), NUM('overlap', mm(o.overlap ?? 18), 0, 30, 1, 'mm', t('Overlap')))}</div>
            <div class="pflags">${CHK('assembly', o.assembly, t('Assembly guide sheet'))}${CHK('tileLabels', o.tileLabels, t('Name each sheet'))}</div>
          </div>
          <div class="ph" data-h="handout">
            <div class="ptwo">${LINE(t('Slides a sheet'), SEL('perHandout', String([1, 2, 3, 4, 6, 9].includes(o.perSheet) ? o.perSheet : 3), [['1', '1'], ['2', '2'], ['3', t('{n}, notes beside', { n: 3 })], ['4', '4'], ['6', '6'], ['9', '9']]))}<div></div></div>
            <div class="pflags">${CHK('noteLines', o.noteLines, t('Lines for notes'))}${CHK('slideNumbers', o.slideNumbers, t('Slide numbers'))}</div>
          </div>
          <div class="ph" data-h="photo">
            ${LINE(t('Photo size'), SEL('photo', o.photo!, Object.entries(PHOTOS).map(([k, v]) => [k, v[0]])))}
            <div class="pflags">${CHK('photoFill', o.photoFill, t('Fill the sheet with copies'))}</div>
            <p class="hint">${t("Each picture is cut to the photo's shape from its middle and printed at exactly that size. Check the passport office's rules for head size.")}</p>
          </div>
          <div class="ph" data-h="labels">
            ${LINE(t('Label sheet'), SEL('label', o.label!, Object.entries(LABELS).map(([k, v]) => [k, v.name])))}
            <div class="ptwo">${LINE(t('Fill'), SEL('labelRun', o.labelRun!, [['repeat', t('Each page fills a sheet')], ['sequence', t('One page a label')]]))}${LINE(t('Skip'), NUM('labelSkip', o.labelSkip ?? 0, 0, 79, 1, t('used'), t('Labels already used')))}</div>
            <p class="hint">${t('Print one sheet on plain paper first and hold it against a label sheet to check it lines up. For one label per spreadsheet row, make them with Document Factory, then print here.')}</p>
          </div>
          <div class="ph" data-h="engineering">
            <div class="ptwo">${LINE(t('Drawn at 1:'), NUM('scaleFrom', o.scaleFrom ?? 1, 1, 100000, 1, '', t('Drawing scale')))}${LINE(t('Print at 1:'), NUM('scaleTo', o.scaleTo ?? 1, 1, 100000, 1, '', t('Print scale')))}</div>
            <div class="pflags">${CHK('ruler', o.ruler, t('Calibration ruler'))}</div>
            <p class="hint">${esc(t('A drawing at 1:50 printed at 1:100 prints at half size. Turn off any "fit to page" in the printer\'s own settings.'))}</p>
          </div>
        </div></details>
        <details class="pfold" data-fold="paper"><summary><b>${t('Paper')}</b><span class="psumm"></span></summary><div class="pfbody">
          <div class="ptwo">${LINE(t('Size'), SEL('paper', o.paper, [['auto', t('Same as the pages')], ...Object.entries(PAPERS).map(([k, v]) => [k, v[0]] as [string, string]), ['custom', t('Custom…')]]))}${LINE(t('Turn'), SEL('orient', o.orient, [['auto', t('To suit each page')], ['portrait', t('Portrait')], ['landscape', t('Landscape')]]))}</div>
          <div class="ptwo pcustom">${LINE(t('Width'), NUM('paperW', mm(o.paperW!), 20, 2000, 1, 'mm', t('Paper width')))}${LINE(t('Height'), NUM('paperH', mm(o.paperH!), 20, 5000, 1, 'mm', t('Paper height')))}</div>
          ${LINE(t('Margins'), NUM('margin', mm(o.margin ?? MARGIN), 0, 50, 0.5, 'mm', t('Margins')))}
          <p class="hint pmargin" hidden></p>
        </div></details>
        <details class="pfold" data-fold="onpaper"><summary><b>${t('On the paper')}</b><span class="psumm"></span></summary><div class="pfbody">
          ${LINE(t('Print'), SEL('marks', o.marks ? 'yes' : 'no', [['yes', t('Document and markups')], ['no', t('Document only (form fields still print)')]]))}
          <div class="pflags">${job.colored ? CHK('white', o.white, t('White paper (no page colour)')) : ''}${CHK('cutGuides', o.cutGuides, t('Cutting guides'))}${CHK('borders', o.borders, t('Borders'))}</div>
          ${LINE(t('Header'), `<input name="header" placeholder="${esc(t('Example: {file} · {date}'))}" autocomplete="off">`)}
          ${LINE(t('Footer'), `<input name="footer" placeholder="${esc(t('Example: Sheet {sheet} of {sheets}'))}" autocomplete="off">`)}
          ${LINE(t('Watermark'), `<input name="watermark" placeholder="${esc(t('Pick one or type your own'))}" autocomplete="off">`)}
          <div class="pwm" role="group" aria-label="${esc(t('Ready-made watermarks'))}">${MARKS.map(([w, c]) => `<button type="button" class="pwmchip press" data-wm="${w}" style="--wm:${c}" aria-pressed="false">${w.charAt(0) + w.slice(1).toLowerCase()}</button>`).join('')}</div>
          <p class="hint ptextq" hidden></p>
        </div></details>
        <details class="pfold" data-fold="quality"><summary><b>${t('Quality')}</b><span class="psumm"></span></summary><div class="pfbody">
          ${LINE(t('Quality'), SEL('quality', o.quality!, [['draft', t('Draft')], ['normal', t('Normal')], ['high', t('High')]]))}
          <p class="hint pqhint"></p>
        </div></details>
      </div>
      <div class="pside">
        <div class="pprev">
          <div class="pinfo"><span>${t('Document')} <b class="pdoc"></b></span><span>${t('Paper')} <b class="ppaper"></b></span></div>
          <div class="pmarkbar" role="toolbar" aria-label="${esc(t('Marks for the printout'))}"><span class="pmlbl">${t('Mark')}</span><button type="button" class="pmtool press" data-tool="yellow" aria-pressed="false" title="${esc(t('Highlight (yellow)'))}" aria-label="${esc(t('Highlight yellow'))}"><i style="background:#FFE45C"></i></button><button type="button" class="pmtool press" data-tool="green" aria-pressed="false" title="${esc(t('Highlight (green)'))}" aria-label="${esc(t('Highlight green'))}"><i style="background:#9BE38B"></i></button><button type="button" class="pmtool press" data-tool="pink" aria-pressed="false" title="${esc(t('Highlight (pink)'))}" aria-label="${esc(t('Highlight pink'))}"><i style="background:#FF9EC7"></i></button><button type="button" class="pmtool press" data-tool="box" aria-pressed="false" title="${esc(t('Box around it'))}">${t('Box')}</button><button type="button" class="pmtool press" data-tool="cover" aria-pressed="false" title="${esc(t('Cover with black on the printout'))}">${t('Cover')}</button><button type="button" class="linkbtn" data-mundo hidden>${t('Undo mark')}</button><button type="button" class="linkbtn" data-mclear hidden>${t('Clear marks')}</button></div><p class="hint pmhint" hidden>${t('Drag on the preview. Marks go on the printout only; the file is not changed.')}</p><p class="hint pmcover" hidden>${t('Cover hides it on paper only; a saved PDF still has the text under it (Redact removes it).')}</p>
          <div class="pstage"><div class="psheet"><img alt=""><div class="parea" hidden></div></div><span class="pwait" hidden>${t('Drawing…')}</span></div>
          <div class="pnav"><button type="button" class="iconbtn press" data-p="prev" aria-label="${esc(t('Previous sheet'))}"><svg class="ico dirarrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg></button>
            <span class="pcount" aria-live="polite"></span>
            <button type="button" class="iconbtn press" data-p="next" aria-label="${esc(t('Next sheet'))}"><svg class="ico dirarrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></button></div>
        </div>
        <section class="pdoctor" aria-label="${esc(t('Print Doctor'))}"><div class="phead"><h3>${t('Print Doctor')}</h3><button type="button" class="linkbtn" data-check>${t('Check again')}</button></div><ul class="pfind"><li class="hint">${t('Checking the pages…')}</li></ul></section>
        <section class="pest" aria-label="${esc(t('Paper and ink estimate'))}"><div class="phead"><h3>${t('Paper and ink')}</h3><button type="button" class="linkbtn" data-prices aria-expanded="false">${t('Prices')}</button></div>
          <div class="pnums"></div>
          <div class="pprices" hidden></div>
          <p class="hint">${esc(t("Ink is measured from the sheets and set against the cartridge's rated pages (ISO, 5% a page). Real use varies with the printer and its settings."))}</p>
        </section>
      </div>
    </div>
    <div class="row pfoot">
      <select name="preset" aria-label="${esc(t('Saved settings'))}"><option value="">${t('Saved settings…')}</option>${presets().map(p => opt(p.name, p.name, false)).join('')}<option value="+">${t('Save these settings…')}</option><option value="-">${t('Delete saved settings…')}</option></select>
      ${native ? `<button type="button" class="secondary press" data-queue>${t('Queue')}</button>` : ''}
      ${counterReady() ? `<button type="button" class="secondary press" data-counter>${t('Print counter')}</button>` : ''}
      <span class="grow"></span>
      <button type="button" class="secondary press" data-save>${t('Save as PDF')}</button>
      <button type="button" class="secondary press" data-x>${t('Cancel')}</button><button type="button" class="primary press" data-go>${t('Print')}</button>
    </div>
  </form>`;
  document.body.append(wrap);
  const form = wrap.querySelector<HTMLFormElement>('form')!;
  const $ = <T extends Element = HTMLElement>(s: string) => wrap.querySelector<T>(s)!;
  const field = <T extends HTMLElement = HTMLInputElement>(n: string) => form.elements.namedItem(n) as unknown as T | null;
  const val = (n: string) => (field<HTMLInputElement>(n)?.value ?? '');
  const on = (n: string) => !!field<HTMLInputElement>(n)?.checked;
  const radio = (n: string) => (form.querySelector<HTMLInputElement>(`input[name="${n}"]:checked`)?.value ?? '');
  const num = (n: string, d: number, lo: number, hi: number) => { const v = Number(val(n)); return Number.isFinite(v) && val(n) !== '' ? Math.max(lo, Math.min(hi, v)) : d; };

  let sheets: Sheet[] = [], pages: number[] = [], at = 0, bad = '';
  let printerInfo: NativePrinter | undefined = list?.find(p => p.name === o.printer);
  const oneSided = () => !!printerInfo && !printerInfo.duplex;
  /** Linux: a printer found on the network is asked what it can do once it is chosen; until it said so nothing is sent. */
  const asking = new Set<string>(), silent = new Set<string>();
  const askNow = async (p: NativePrinter) => {
    if (asking.has(p.name) || silent.has(p.name)) return;
    asking.add(p.name);
    await askPrinter(p).catch(() => undefined);
    asking.delete(p.name); if (p.unknown) silent.add(p.name);
    if (wrap.isConnected) update();
  };

  const read = () => {
    o.handling = radio('handling') as Handling;
    o.which = radio('which') as PrintOpts['which']; o.range = val('range'); o.subset = val('subset') as PrintOpts['subset']; o.reverse = on('reverse');
    o.sizing = (radio('sizing') || 'fit') as PrintOpts['sizing'];
    o.scale = o.handling === 'tile' ? num('tileScale', 200, 25, 1000) : num('scale', 100, 10, 400);
    o.perSheet = o.handling === 'handout' ? Number(val('perHandout')) : Number(val('perMulti'));
    o.gutter = num('gutter', 0, 0, 40) * MM; o.signature = Number(val('signature')) || 0; o.rightBind = on('rightBind');
    o.overlap = num('overlap', 6.35, 0, 30) * MM; o.assembly = on('assembly'); o.tileLabels = on('tileLabels');
    o.noteLines = on('noteLines'); o.slideNumbers = on('slideNumbers');
    o.photo = val('photo') as PrintOpts['photo']; o.photoFill = on('photoFill');
    o.label = val('label') as PrintOpts['label']; o.labelRun = val('labelRun') as PrintOpts['labelRun']; o.labelSkip = num('labelSkip', 0, 0, perLabelSheet(o.label) - 1);
    /* (more than a sheet has is the last label of it: the box says so) */
    if (Number(val('labelSkip')) > o.labelSkip) field('labelSkip')!.value = String(o.labelSkip);
    o.scaleFrom = num('scaleFrom', 1, 1, 100000); o.scaleTo = num('scaleTo', 1, 1, 100000); o.ruler = on('ruler');
    o.paper = val('paper') as Paper; o.orient = val('orient') as PrintOpts['orient'];
    o.paperW = num('paperW', 215.9, 20, 2000) * MM; o.paperH = num('paperH', 279.4, 20, 5000) * MM; o.margin = num('margin', 6.35, 0, 50) * MM;
    o.marks = val('marks') === 'yes'; o.white = on('white'); o.cutGuides = on('cutGuides'); o.borders = on('borders');
    o.header = val('header'); o.footer = val('footer'); o.watermark = val('watermark');
    o.quality = val('quality') as PrintOpts['quality'];
    o.copies = Math.round(num('copies', 1, 1, 999)); o.duplex = val('duplex') as PrintOpts['duplex']; if (native || !onLinux()) o.collate = on('collate'); o.gray = on('gray'); /* (Linux without a printer has no such box: the setting is kept) */
    if (native) { o.printer = val('printer'); printerInfo = list!.find(p => p.name === o.printer); if (printerInfo?.unknown) void askNow(printerInfo); else Object.assign(o, fitToPrinter(o, printerInfo)); }
    if (!on('part') || !['scale', 'engineering'].includes(o.handling)) o.area = null;
    o.areaAll = on('partAll');
  };
  /** Puts settings back into the controls (a preset, or a Print Doctor fix). */
  const write = (x: Partial<PrintOpts>) => {
    const set = (n: string, v: string | number | boolean | undefined) => {
      if (v === undefined) return;
      const els = form.querySelectorAll<HTMLInputElement | HTMLSelectElement>(`[name="${n}"]`);
      els.forEach(e => {
        const before = e instanceof HTMLInputElement && (e.type === 'radio' || e.type === 'checkbox') ? e.checked : e.value;
        if (e instanceof HTMLInputElement && e.type === 'radio') e.checked = e.value === String(v);
        else if (e instanceof HTMLInputElement && e.type === 'checkbox') e.checked = !!v;
        else e.value = String(v);
        const after = e instanceof HTMLInputElement && (e.type === 'radio' || e.type === 'checkbox') ? e.checked : e.value;
        if (before !== after) { const d = e.closest('details'); if (d) d.open = true; }
      });
    };
    set('handling', x.handling); set('sizing', x.sizing);
    if (x.scale !== undefined) { set('scale', x.scale); set('tileScale', x.scale); }
    if (x.perSheet !== undefined) { set('perMulti', x.perSheet); set('perHandout', x.perSheet); }
    if (x.gutter !== undefined) set('gutter', mm(x.gutter)); set('signature', x.signature); set('rightBind', x.rightBind);
    if (x.overlap !== undefined) set('overlap', mm(x.overlap)); set('assembly', x.assembly); set('tileLabels', x.tileLabels);
    set('noteLines', x.noteLines); set('slideNumbers', x.slideNumbers); set('photo', x.photo); set('photoFill', x.photoFill);
    set('label', x.label); set('labelRun', x.labelRun); set('scaleFrom', x.scaleFrom); set('scaleTo', x.scaleTo); set('ruler', x.ruler);
    set('paper', x.paper); set('orient', x.orient);
    if (x.paperW !== undefined) set('paperW', mm(x.paperW));
    if (x.paperH !== undefined) set('paperH', mm(x.paperH));
    set('labelSkip', x.labelSkip); set('copies', x.copies);
    set('header', x.header); set('footer', x.footer); set('watermark', x.watermark);
    if (x.margin !== undefined) set('margin', mm(x.margin));
    if (x.marks !== undefined) set('marks', x.marks ? 'yes' : 'no');
    set('white', x.white); set('cutGuides', x.cutGuides); set('borders', x.borders);
    set('quality', x.quality); set('duplex', x.duplex); set('collate', x.collate); set('gray', x.gray);
    if (x.printer && list?.some(p => p.name === x.printer)) set('printer', x.printer);
    if (x.skip) o.skip = x.skip;
  };

  // ---------------------------------------------------------------- the print-ready PDF, kept between previews
  const { printSource, buildPrintPdf, canWrite, smallestLine } = await import('../print/build');
  const sources = new Map<string, Promise<PDFDocument>>();
  let colourless: Uint8Array | null = null;
  const sourceFor = async () => {
    let bytes = job.bytes;
    if (o.white && job.colored) { if (!colourless) { const pc = await import('../core/page-color'); colourless = await pc.withPageColor(job.bytes, null); } bytes = colourless; }
    const key = `${o.marks}|${o.white && job.colored}`;
    // every page is prepared once; a source is read for the whole document so any sheet can be built from it
    if (!sources.has(key)) sources.set(key, printSource(bytes, [...Array(total).keys()], o.marks));
    return sources.get(key)!;
  };
  /* Grayscale is part of the key: the print-ready PDF itself is greyed (core/gray.ts), not only the printer's setting */
  const optsKey = () => JSON.stringify({ ...o, copies: 0, duplex: 0, collate: 0, printer: 0, quality: 0 });
  let full: { key: string; pdf: Promise<Uint8Array> } | null = null;
  const fullPdf = () => {
    const key = optsKey();
    if (!full || full.key !== key) full = { key, pdf: sourceFor().then(src => buildPrintPdf(src, sheets, o, { name: job.name })) };
    return full.pdf;
  };

  // ---------------------------------------------------------------- preview
  const stage = $('.pstage'), sheetEl = $('.psheet'), img = $<HTMLImageElement>('.psheet img'), areaEl = $('.parea');
  const urls = new Map<string, string>();
  /* small blocks: a block is built in one go, which holds the window, so it is kept short */
  const BLOCK = 4;
  let held: { key: string; doc: HeldDoc } | null = null;
  let drawn = 0;
  const inches = (pt: { w: number; h: number }) => `${mm(pt.w)} × ${mm(pt.h)} mm`;
  const showArea = () => {
    const pick = on('part') && ['scale', 'engineering'].includes(o.handling);
    $('.parthint').hidden = !pick || !!o.area;
    $('[data-area]').hidden = !pick || !o.area;
    $('.ppartall').hidden = !pick || !o.area;
    $('.partkept').hidden = !pick || !o.area;
    sheetEl.classList.toggle('picking', pick && !o.area);
  };
  const draw = async () => {
    const me = ++drawn, sh = sheets[at];
    /* a booklet's sheets are printed on both sides: two of these are one sheet of paper, as the paper count says */
    const bk = o.handling === 'booklet';
    $('.pcount').textContent = bad || (sheets.length ? (bk ? (at % 2 ? t('Sheet {n} of {total}, back', { n: Math.floor(at / 2) + 1, total: Math.ceil(sheets.length / 2) }) : t('Sheet {n} of {total}, front', { n: Math.floor(at / 2) + 1, total: Math.ceil(sheets.length / 2) })) : t('Sheet {n} of {total}', { n: at + 1, total: sheets.length })) : '');
    ($('[data-p="prev"]') as HTMLButtonElement).disabled = at <= 0;
    ($('[data-p="next"]') as HTMLButtonElement).disabled = at >= sheets.length - 1;
    showArea();
    if (!sh) { img.removeAttribute('src'); sheetEl.style.width = sheetEl.style.height = '0'; return; }
    $('.ppaper').textContent = inches(sh);
    const k = Math.min((stage.clientWidth - 32) / sh.w, (stage.clientHeight - 32) / sh.h);
    sheetEl.style.width = `${sh.w * k}px`; sheetEl.style.height = `${sh.h * k}px`;
    sheetEl.dataset.k = String(k);
    const key = `${optsKey()}#${at}`;
    let url = urls.get(key);
    if (!url) {
      $('.pwait').hidden = false;
      try {
        // the sheets are built a few at a time and kept open, so moving to the next sheet only draws it. After a
        // change of settings the sheet on screen is built and drawn alone first; its block is built once the window
        // is idle (PT-353: building and drawing the block first held the window for up to 1.4 s on every change)
        const block = Math.floor(at / BLOCK), bkey = `${optsKey()}#${block}`, scale = Math.min(2, k * devicePixelRatio);
        if (held?.key === bkey) url = await held.doc.render(at - block * BLOCK, scale);
        else {
          /* the settings as they are now: the block built later must match the sheet shown */
          const S = sheets, O = { ...o }, src = await sourceFor();
          if (me !== drawn) return;
          const one = await buildPrintPdf(src, S, O, { name: job.name }, [at]);
          if (me !== drawn) return;
          url = await renderer.withDoc(one, async (e, d) => URL.createObjectURL(await e.renderPage(d, d.pages[0], { scaleFactor: scale, withAnnotations: false }).toPromise() as Blob));
          whenIdle(async () => {
            if (me !== drawn || held?.key === bkey) return;
            const ks = [...Array(Math.min(BLOCK, S.length - block * BLOCK)).keys()].map(j => block * BLOCK + j);
            const bytes = await buildPrintPdf(src, S, O, { name: job.name }, ks);
            if (me !== drawn || held?.key === bkey) return;
            held?.doc.close(); held = { key: bkey, doc: holdDoc(bytes) };
          });
        }
        /* the window was closed while this sheet was drawn: its pictures were already let go, so this one is too */
        if (!wrap.isConnected) { URL.revokeObjectURL(url); return; }
        urls.set(key, url);
        while (urls.size > 24) { const [k0, u0] = urls.entries().next().value as [string, string]; urls.delete(k0); URL.revokeObjectURL(u0); }
      } catch (e) { if (me === drawn) $('.pcount').textContent = t('The preview could not be drawn: {error}', { error: (e as Error).message }); return; }
      finally { if (me === drawn) $('.pwait').hidden = true; }
    }
    if (me !== drawn) return;
    img.src = url;
  };

  // ---------------------------------------------------------------- estimate (paper counted, ink measured)
  const { loadPrices, savePrices, coverageOf, estimate, inkKey } = await import('../print/ink');
  let prices: InkPrices = loadPrices();
  let cover: { list: Coverage[] } | null = null, coverRun = 0;
  /** Each sheet's measured ink, by what it depends on (inkKey). */
  const inked = new Map<string, Coverage>();
  const money = (n: number) => `${n < 10 ? n.toFixed(2) : n.toFixed(0)} ${prices.currency}`;
  /** Paper, ink and cost drawn as bars: what the job uses, which colours, how much of a cartridge, and which sheets
   *  take the most ink (a sheet's bar opens it in the preview). */
  const showEstimate = async () => {
    const use = paperUse(sheets.length, o, oneSided()), box = $('.pnums');
    const single = use.sides, most = Math.max(single, use.paper, 1);
    const bar = (label: string, n: number, cls: string, shown: string) => `<div class="gbar"><span class="glabel">${esc(label)}</span><span class="gtrack"><i class="${cls}" style="width:${(n / most) * 100}%"></i></span><span class="gval">${esc(shown)}</span></div>`;
    const paper = `<div class="gpart"><h4>${t('Paper')}</h4>${bar(t('This job'), use.paper, 'gpaper', tn(use.paper, '{n} sheet', '{n} sheets'))}${use.saved ? bar(t('One-sided'), single, 'gghost', tn(single, '{n} sheet', '{n} sheets')) : ''}${use.saved ? `<p class="gsave">${tn(use.saved, 'Two-sided saves {n} sheet.', 'Two-sided saves {n} sheets.')}</p>` : ''}</div>`;
    if (!sheets.length) { box.innerHTML = ''; return; }
    if (sheets.length > 400) { box.innerHTML = `${paper}<div class="gpart"><h4>${t('Ink')}</h4><p class="hint">${t('Too many sheets to measure.')}</p></div>`; return; }
    const me = ++coverRun, S = sheets, O = { ...o }, keys = S.map(sh => inkKey(sh, O));
    if (inked.size > 4000) inked.clear();
    // only sheets not measured before are built and measured: other pages, copies or a printer measure nothing again
    const todo = [...new Map(keys.map((k, i) => [k, i] as const).filter(([k]) => !inked.has(k))).values()];
    if (todo.length) {
      box.innerHTML = `${paper}<div class="gpart"><h4>${t('Ink')}</h4><p class="hint">${t('Measuring the sheets…')}</p></div>`;
      try {
        const src = await sourceFor();
        // a few sheets at a time, each slice when the window is idle: building all of them in one go held the window
        for (let j = 0; j < todo.length; j += 4) {
          await idleSlice();
          if (me !== coverRun) return;
          const part = todo.slice(j, j + 4), pdf = await buildPrintPdf(src, S, O, { name: job.name }, part);
          if (me !== coverRun) return;
          // each sheet drawn about 18 dpi: enough to measure how much of it is ink
          await renderer.withDoc(pdf, async (e, d) => {
            for (let n = 0; n < part.length; n++) {
              if (me !== coverRun) return;
              const px = await renderer.pixels(e, d, n, 0.25);
              inked.set(keys[part[n]], coverageOf(px.data, O.gray));
            }
          });
        }
        if (me !== coverRun) return;
      } catch { if (me === coverRun) box.innerHTML = `${paper}<div class="gpart"><h4>${t('Ink')}</h4><p class="hint">${t('Could not be measured.')}</p></div>`; return; }
      /* the settings changed while measuring: a newer estimate is on its way */
      if (S !== sheets) return;
    }
    const list3 = keys.map(k => inked.get(k));
    if (list3.some(c => !c)) return;
    cover = { list: list3 as Coverage[] };
    const est = estimate(cover.list, o.copies ?? 1, use.paper, prices);
    const pct = (v: number) => `${v * 100 < 10 ? (v * 100).toFixed(1) : Math.round(v * 100)}%`;
    // ink bars are drawn against the busiest colour (at least 20%), so light jobs still show their shape
    const chans: [string, string, number][] = o.gray ? [[t('Black'), 'gk', est.avg.k]] : [[t('Black'), 'gk', est.avg.k], [t('Cyan'), 'gc', est.avg.c], [t('Magenta'), 'gm', est.avg.m], [t('Yellow'), 'gy', est.avg.y]];
    const top = Math.max(0.2, ...chans.map(c => c[2]));
    const ink = `<div class="gpart"><h4>${t('Ink on an average side')}</h4>${chans.map(([l, c, v]) => `<div class="gbar"><span class="glabel">${l}</span><span class="gtrack"><i class="${c}" style="width:${(v / top) * 100}%"></i></span><span class="gval">${pct(v)}</span></div>`).join('')}</div>`;
    const gauge = (label: string, pages: number, rated: number, cls: string) => {
      const share = pages / Math.max(1, rated);
      return `<div class="ggauge"><div class="gline"><span>${label}</span><span class="gval">${t('{pct} of one', { pct: pct(share) })}</span></div><span class="gtrack tall"><i class="${cls}" style="width:${Math.min(100, share * 100)}%"></i></span><span class="hint">${t('{pages} of its {rated} rated pages', { pages: pages < 10 ? pages.toFixed(1) : Math.round(pages), rated: rated.toLocaleString(locale()) })}</span></div>`;
    };
    const carts = `<div class="gpart"><h4>${t('Cartridges')}</h4>${gauge(t('Black'), est.blackPages, prices.blackYield, 'gk')}${o.gray ? '' : gauge(t('Colour'), est.colourPages, prices.colourYield, 'gcmy')}</div>`;
    const totals = cover!.list.map(c => c.k + c.c + c.m + c.y), peak = Math.max(0.01, ...totals);
    const sheetsBar = totals.length > 1 ? `<div class="gpart"><h4>${t('Ink by sheet')}</h4><div class="pinkcols" role="list">${totals.slice(0, 120).map((v, i) => `<button type="button" role="listitem" class="gcol${i === at ? ' on' : ''}" data-sheet="${i}" title="${esc(t('Sheet {n}: {pct} covered', { n: i + 1, pct: pct(v) }))}" aria-label="${esc(t('Sheet {n}, {pct} covered', { n: i + 1, pct: pct(v) }))}"><i style="height:${Math.max(4, (v / peak) * 100)}%"></i></button>`).join('')}</div>${totals.length > 120 ? `<p class="hint">${t('First 120 of {n} sheets.', { n: totals.length })}</p>` : ''}</div>` : '';
    const cost = `<div class="gcost"><b>${money(est.total)}</b><span>${esc(t('estimated · ink {ink} · paper {paper}', { ink: money(est.blackCost + est.colourCost), paper: money(est.paperCost) }))}${(o.copies ?? 1) > 1 ? ` · ${tn(o.copies ?? 1, '{n} copy', '{n} copies')}` : ''}</span></div>`;
    box.innerHTML = cost + `<div class="ggrid">${paper}${carts}${ink}${sheetsBar}</div>`;
  };
  $('.pnums').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-sheet]'); if (b) { at = Number(b.dataset.sheet); void draw(); $('.pnums').querySelectorAll('.gcol').forEach((x, i) => x.classList.toggle('on', i === at)); } });
  const pricesEl = $('.pprices');
  const showPrices = () => {
    pricesEl.innerHTML = `<div class="ptwo">${LINE(t('Black cartridge'), NUM('blackPrice', prices.blackPrice, 0, 1000, 0.01, prices.currency, t('Black cartridge price')))}${LINE(t('Rated pages'), NUM('blackYield', prices.blackYield, 1, 100000, 1, '', t('Black cartridge pages')))}</div>
      <div class="ptwo">${LINE(t('Colour cartridge'), NUM('colourPrice', prices.colourPrice, 0, 1000, 0.01, prices.currency, t('Colour cartridge price')))}${LINE(t('Rated pages'), NUM('colourYield', prices.colourYield, 1, 100000, 1, '', t('Colour cartridge pages')))}</div>
      <div class="ptwo">${LINE(t('Paper, a sheet'), NUM('paperPrice', prices.paperPrice, 0, 10, 0.001, prices.currency, t('Paper price a sheet')))}${LINE(t('Currency'), `<input name="currency" value="${esc(prices.currency)}" maxlength="6" aria-label="${esc(t('Currency'))}">`)}</div>
      <p class="hint">${esc(t('The rated pages are on the cartridge box or the maker\'s site (for example "Approx. 1,000 pages").'))}</p>`;
  };
  pricesEl.addEventListener('input', () => {
    const n = (k: string, d: number) => { const v = Number(pricesEl.querySelector<HTMLInputElement>(`[name="${k}"]`)?.value); return Number.isFinite(v) && v >= 0 ? v : d; };
    prices = { blackPrice: n('blackPrice', prices.blackPrice), blackYield: Math.max(1, n('blackYield', prices.blackYield)), colourPrice: n('colourPrice', prices.colourPrice), colourYield: Math.max(1, n('colourYield', prices.colourYield)), paperPrice: n('paperPrice', prices.paperPrice), currency: (pricesEl.querySelector<HTMLInputElement>('[name="currency"]')?.value.trim() || prices.currency).slice(0, 6) };
    savePrices(prices); void showEstimate();
  });
  $('[data-prices]').addEventListener('click', e => { const b = e.currentTarget as HTMLElement; const open = pricesEl.hidden; pricesEl.hidden = !open; b.setAttribute('aria-expanded', String(open)); if (open) showPrices(); });

  // ---------------------------------------------------------------- Print Doctor
  let checkRun = 0;
  const fixes = new Map<string, Finding['fix']>();
  const { examine, doctorCache } = await import('../print/doctor');
  /* what each page holds and looks like is read once while the window is open; a change of settings only re-judges it */
  const doctorSeen = doctorCache();
  /** asked: Check again was pressed (a long job is only checked when asked) */
  const check = async (asked = false) => {
    const me = ++checkRun, ul = $('.pfind');
    if (!sheets.length) { ul.innerHTML = `<li class="hint">${esc(bad || t('Nothing to check.'))}</li>`; return; }
    if (pages.length > 300 && !asked && pages.some(i => !doctorSeen.looks.has(i))) { ul.innerHTML = `<li class="hint">${t('Long jobs are checked on request: press Check again.')}</li>`; return; }
    ul.innerHTML = `<li class="hint">${t('Checking the pages…')}</li>`;
    try {
      const found = await examine({ bytes: job.bytes, sizes: job.sizes, pages, sheets, o: { ...o }, colored: job.colored, renderer, cache: doctorSeen, stale: () => me !== checkRun }, (d, n) => { if (me === checkRun && n > 10) ul.innerHTML = `<li class="hint">${t('Checking page {d} of {n}…', { d, n })}</li>`; });
      if (me !== checkRun) return;
      fixes.clear();
      ul.innerHTML = found.map(f => { if (f.fix) fixes.set(f.id, f.fix); return `<li class="pf ${f.level}"><span class="pdot" aria-hidden="true"></span><div><b>${esc(f.title)}</b>${f.detail ? `<span>${esc(f.detail)}</span>` : ''}</div>${f.fix ? `<button type="button" class="secondary press sm" data-fix="${esc(f.id)}">${esc(f.fix.label)}</button>` : ''}${f.pages?.length ? `<button type="button" class="linkbtn" data-see="${f.pages[0]}">${t('See')}</button>` : ''}</li>`; }).join('');
      const warns = found.filter(f => f.level === 'warn').length, notes = found.filter(f => f.level === 'note').length, oks = found.length - warns - notes;
      $('.pdoctor h3').textContent = warns ? t('Print Doctor · {n} to look at', { n: warns }) : t('Print Doctor · ready');
      // the check at a glance: problems, things to know, all right
      const n = Math.max(1, found.length);
      $('.pdoctor .psum')?.remove();
      $('.pdoctor .phead').insertAdjacentHTML('afterend', `<div class="psum"><span class="psplit" aria-hidden="true">${warns ? `<i class="w" style="width:${(warns / n) * 100}%"></i>` : ''}${notes ? `<i class="n" style="width:${(notes / n) * 100}%"></i>` : ''}${oks ? `<i class="o" style="width:${(oks / n) * 100}%"></i>` : ''}</span><span class="pkey">${warns ? `<span><i class="w"></i>${t('{n} to fix', { n: warns })}</span>` : ''}${notes ? `<span><i class="n"></i>${t('{n} to know', { n: notes })}</span>` : ''}<span><i class="o"></i>${t('{n} fine', { n: oks })}</span></span></div>`);
    } catch (e) { if (me === checkRun) ul.innerHTML = `<li class="hint">${esc(t('The check could not finish: {error}', { error: (e as Error).message }))}</li>`; }
  };
  $('.pfind').addEventListener('click', e => {
    const el = e.target as HTMLElement;
    const fix = el.closest<HTMLElement>('[data-fix]');
    if (fix) { const f = fixes.get(fix.dataset.fix!); if (f) { const next = f.apply({ ...o }); write(next); o.skip = next.skip ?? o.skip; update(); void check(); } return; }
    const see = el.closest<HTMLElement>('[data-see]');
    if (see) {
      const i = Number(see.dataset.see), k = sheets.findIndex(s => s.cells.some(c => c.i === i));
      if (k >= 0) { at = k; void draw(); } else toast(t('Page {n} is not in this printout.', { n: i + 1 }));
    }
  });
  $('[data-check]').addEventListener('click', () => { void check(true); });

  // ---------------------------------------------------------------- picking part of a page
  let dragFrom: { x: number; y: number } | null = null;
  let tool: PaintKind | null = null;
  const toolSync = () => {
    wrap.querySelectorAll<HTMLElement>('[data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === tool)));
    sheetEl.classList.toggle('marking', !!tool); areaEl.dataset.kind = tool ?? '';
    $('.pmhint').hidden = !tool; $('.pmcover').hidden = !(o.paint ?? []).some(m => m.kind === 'cover');
    const n = o.paint?.length ?? 0; $('[data-mclear]').hidden = $('[data-mundo]').hidden = !n;
    $('[data-mclear]').textContent = n > 1 ? t('Clear {n} marks', { n }) : t('Clear marks');
  };
  $('.pmarkbar').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return;
    if (b.dataset.tool) tool = tool === b.dataset.tool ? null : b.dataset.tool as PaintKind;
    if (b.hasAttribute('data-mundo')) { o.paint = (o.paint ?? []).slice(0, -1); update(); }
    if (b.hasAttribute('data-mclear')) { o.paint = []; update(); }
    toolSync();
  });
  sheetEl.addEventListener('pointerdown', e => {
    if (tool) {
      const r = sheetEl.getBoundingClientRect(); dragFrom = { x: e.clientX - r.left, y: e.clientY - r.top };
      sheetEl.setPointerCapture(e.pointerId); areaEl.hidden = false; Object.assign(areaEl.style, { left: `${dragFrom.x}px`, top: `${dragFrom.y}px`, width: '0', height: '0' });
      return;
    }
    if (!sheetEl.classList.contains('picking')) return;
    const r = sheetEl.getBoundingClientRect(); dragFrom = { x: e.clientX - r.left, y: e.clientY - r.top };
    sheetEl.setPointerCapture(e.pointerId); areaEl.hidden = false; Object.assign(areaEl.style, { left: `${dragFrom.x}px`, top: `${dragFrom.y}px`, width: '0', height: '0' });
  });
  sheetEl.addEventListener('pointermove', e => {
    if (!dragFrom) return;
    const r = sheetEl.getBoundingClientRect(), x = Math.max(0, Math.min(r.width, e.clientX - r.left)), y = Math.max(0, Math.min(r.height, e.clientY - r.top));
    Object.assign(areaEl.style, { left: `${Math.min(x, dragFrom.x)}px`, top: `${Math.min(y, dragFrom.y)}px`, width: `${Math.abs(x - dragFrom.x)}px`, height: `${Math.abs(y - dragFrom.y)}px` });
  });
  sheetEl.addEventListener('pointerup', () => {
    if (!dragFrom) return;
    if (tool) { dragFrom = null; areaEl.hidden = true; addMark(); return; }
    dragFrom = null; areaEl.hidden = true;
    const k = Number(sheetEl.dataset.k) || 1, c = sheets[at]?.cells[0];
    if (!c) return;
    // from the preview's pixels to the page's points; the area keeps the page it was chosen on
    const box = { x: parseFloat(areaEl.style.left) / k, y: parseFloat(areaEl.style.top) / k, w: parseFloat(areaEl.style.width) / k, h: parseFloat(areaEl.style.height) / k };
    const a = areaFromDrag(box, c, job.sizes[c.i]);
    if (!a) { if (box.w > 2 && box.h > 2) toast(t('Drag over the page itself, not the margin around it.')); return; }
    o.area = a;
    update();
  });
  $('[data-area]').addEventListener('click', () => { o.area = null; update(); });
  /** The dragged box becomes a mark on the page under it, as fractions of that page as it shows on the sheet. */
  const addMark = () => {
    const k = Number(sheetEl.dataset.k) || 1, sh = sheets[at]; if (!sh || !tool) return;
    const X = parseFloat(areaEl.style.left) / k, Y = parseFloat(areaEl.style.top) / k, W = parseFloat(areaEl.style.width) / k, H = parseFloat(areaEl.style.height) / k;
    if (W < 3 || H < 3) { toast(t('Drag a box over what to mark.')); return; }
    const seen = (c: Cell) => c.clip ?? { x: c.x, y: c.y, w: c.w, h: c.h };
    const c = sh.cells.find(c => { const v = seen(c); return X + W / 2 >= v.x && X + W / 2 <= v.x + v.w && Y + H / 2 >= v.y && Y + H / 2 <= v.y + v.h; });
    if (!c) { toast(t('Drag over a page to mark it, not the margin around it.')); return; }
    const v = seen(c), x0 = Math.max(X, v.x), y0 = Math.max(Y, v.y), x1 = Math.min(X + W, v.x + v.w), y1 = Math.min(Y + H, v.y + v.h);
    if (x1 - x0 < 2 || y1 - y0 < 2) { toast(t('Drag over a page to mark it, not the margin around it.')); return; }
    o.paint = [...(o.paint ?? []), { i: c.i, x: (x0 - c.x) / c.w, y: (y0 - c.y) / c.h, w: (x1 - x0) / c.w, h: (y1 - y0) / c.h, kind: tool }];
    update();
  };

  // ---------------------------------------------------------------- printer details and the queue
  const showCaps = () => {
    const caps = $('.pcaps');
    if (!caps || !printerInfo) return;
    const plan = onLinux() && !printerInfo.unknown ? fitPaper(sheets.map(s => ({ width: s.w, height: s.h })), printerInfo) : null, fit = $('.ppaperfit');
    fit.textContent = !plan ? '' : plan.smaller.length ? smallerSay(plan) : plan.other ? t('It comes out at its real size, on {paper} paper.', { paper: plan.other }) : '';
    fit.hidden = !fit.textContent;
    if (printerInfo.unknown) { caps.textContent = silent.has(printerInfo.name) ? t('This printer does not say what it can do. Check that it is switched on.') : t('Asking the printer what it can do…'); return; }
    const two = field<HTMLSelectElement>('duplex')!;
    two.disabled = !printerInfo.duplex; if (!printerInfo.duplex) two.value = 'off';
    const g = field<HTMLInputElement>('gray')!;
    if (!printerInfo.colour) { g.checked = true; g.disabled = true; } else g.disabled = false;
    field<HTMLInputElement>('collate')!.disabled = !printerInfo.collate;
    caps.textContent = [printerInfo.duplex ? '' : t('one-sided only'), printerInfo.colour ? '' : t('black and white'), printerInfo.jobs ? t('{n} in its queue', { n: printerInfo.jobs }) : ''].filter(Boolean).join(' · ');
  };
  const smallerSay = (p: PaperPlan) => tn(p.smaller.length, '{n} sheet is larger than any paper this printer has: on {paper} it comes out smaller, at {pct}% of its size.', '{n} sheets are larger than any paper this printer has: on {paper} they come out smaller, down to {pct}% of their size.', { paper: p.other, pct: Math.floor(Math.min(...p.smaller.map(s => s.k)) * 100) });
  const qualityHint = () => {
    $('.pqhint').textContent = native && onLinux() ? t('Sent to the printer with the job: draft saves ink and time, high is for small print and photos. A printer with one quality uses that.') : native
      ? t('Text and drawings go to the printer as they are, at its full sharpness; quality sets how pictures are sent when the printer cannot take the PDF directly.')
      : { draft: t('Draft: 150 dots an inch, quick and light on memory.'), normal: t('Normal: 300 dots an inch, sharp text and lines.'), high: t('High: 600 dots an inch, for small print, QR codes and fine drawings. Slow on long jobs.') }[o.quality ?? 'normal'];
  };
  wrap.querySelector('[data-queue]')?.addEventListener('click', () => { void showQueue(o.printer ?? ''); });

  // ---------------------------------------------------------------- folding sections: a line of what each one is set to
  const FOLDKEY = 'pdfbrick.print.fold';
  const folds: Record<string, boolean> = (() => { try { return { printer: true, pages: true, layout: true, ...JSON.parse(localStorage.getItem(FOLDKEY) ?? '{}') }; } catch { return { printer: true, pages: true, layout: true }; } })();
  wrap.querySelectorAll<HTMLDetailsElement>('details.pfold').forEach(d => {
    d.open = !!folds[d.dataset.fold!];
    d.addEventListener('toggle', () => { folds[d.dataset.fold!] = d.open; try { localStorage.setItem(FOLDKEY, JSON.stringify(folds)); } catch { /* not kept */ } });
  });
  const optText = (n: string) => { const e = field<HTMLSelectElement>(n); return e?.selectedOptions?.[0]?.textContent?.replace(/\s*\(default\)$/, '') ?? ''; };
  const summarise = () => {
    const say = (id: string, text: string) => { const e = wrap.querySelector(`details[data-fold="${id}"] .psumm`); if (e) e.textContent = text; };
    const copies = tn(o.copies ?? 1, '{n} copy', '{n} copies'), two = duplexFor(o, oneSided()) === 'off' ? t('one-sided') : t('two-sided');
    /* the chosen printer's name (the option's value), not its text, which may carry a translated "(default)" */
    say('printer', [native ? field<HTMLSelectElement>('printer')?.value ?? '' : '', copies, two, o.gray ? t('grayscale') : ''].filter(Boolean).join(' · '));
    const which = o.which === 'current' ? t('Page {n}', { n: job.current + 1 }) : o.which === 'custom' && o.range.trim() ? t('Pages {range}', { range: o.range.trim() }) : t('All {n}', { n: total });
    say('pages', [o.area ? (o.areaAll ? t('Part of every page') : t('Part of page {n}', { n: (o.area.i ?? job.current) + 1 })) : which, o.subset !== 'all' && !o.area ? (o.subset === 'odd' ? t('odd only') : t('even only')) : '', o.reverse ? t('reversed') : ''].filter(Boolean).join(' · '));
    const lay: Record<string, string> = {
      scale: optText('sizing') || ({ fit: t('Fit to the paper'), shrink: t('Shrink large pages only'), actual: t('Actual size'), custom: `${o.scale}%` }[o.sizing] ?? ''),
      multi: t('{n} a sheet', { n: o.perSheet }), booklet: o.signature ? t('Signatures of {n} sheets', { n: o.signature }) : t('One folded stack'),
      tile: t('{n}% poster', { n: o.scale }), handout: t('{n} a sheet', { n: o.perSheet }), photo: optText('photo'), labels: optText('label'), engineering: t('1:{from} printed at 1:{to}', { from: String(o.scaleFrom), to: String(o.scaleTo) }),
    };
    say('layout', lay[o.handling] ?? '');
    say('paper', [o.handling === 'labels' ? t('From the label sheet') : optText('paper'), o.orient === 'auto' ? '' : optText('orient'), t('{n} mm margins', { n: mm(o.margin ?? MARGIN) })].filter(Boolean).join(' · '));
    const added = [(o.watermark ?? '').trim() ? t('Watermark {text}', { text: (o.watermark ?? '').trim() }) : '', (o.header ?? '').trim() ? t('header') : '', (o.footer ?? '').trim() ? t('footer') : '', o.cutGuides ? t('cutting guides') : '', o.borders ? t('borders') : '', !o.marks ? t('document only') : '', o.white ? t('white paper') : ''].filter(Boolean);
    say('onpaper', added.length ? added.join(' · ') : t('Nothing added'));
    say('quality', optText('quality'));
  };

  /** Says when a header, footer or watermark has letters no font here can print (they print as question marks). */
  let textRun = 0, textSeen: string | null = null;
  const textCheck = async () => {
    const typed = [o.header ?? '', o.footer ?? '', o.watermark ?? ''];
    const words = [...typed, typed.some(s => s.includes('{file}')) ? job.name : ''].map(s => s.replace(/\{(sheet|sheets|page|date|file)\}/g, '')).filter(s => s.trim());
    const over = sheets.length > 0 && textOver(sheets, o), wide = Math.min(...sheets.map(s => s.w));
    /* checked again only when the words, or what they are written on, changed, not on every other setting */
    const now = [...words, over, wide].join('\n');
    if (now === textSeen) return;
    textSeen = now;
    const me = ++textRun;
    let lost = false;
    for (const s of words) if (!await canWrite(s)) { lost = true; break; }
    const tiny = sheets.length > 0 && (await smallestLine(sheets, o, job.name)) < 5;
    if (me !== textRun) return;
    const say = [lost ? t('Some letters in the header, footer or watermark have no font here, so they print as question marks.') : '',
      tiny ? t('The header or footer is too long for this paper, so it prints very small. Shorten it to read it.') : '',
      over ? t('The header or footer prints over the page. Choose Fit, or larger paper, to keep them apart.') : ''].filter(Boolean);
    $('.ptextq').hidden = !say.length;
    $('.ptextq').textContent = say.join(' ');
  };

  // ---------------------------------------------------------------- update everything from the controls
  let checkTimer = 0, estTimer = 0, drawTimer = 0;
  const update = () => {
    read();
    $<HTMLInputElement>('input[name="range"]').classList.toggle('off', o.which !== 'custom');
    field<HTMLSelectElement>('subset')!.disabled = o.which === 'current';
    field<HTMLInputElement>('scale')!.disabled = o.sizing !== 'custom';
    $('.pcustom').hidden = o.paper !== 'custom';
    $('.pmode').hidden = false;
    wrap.querySelectorAll<HTMLElement>('.ph').forEach(p => { p.hidden = !p.dataset.h!.split(' ').includes(o.handling); });
    // labels bring their own paper; photos and posters choose theirs
    field<HTMLSelectElement>('paper')!.disabled = o.handling === 'labels';
    // a booklet's sheet lies sideways to fold, labels, photos and handouts with notes beside come upright: the Turn
    // control does nothing there
    field<HTMLSelectElement>('orient')!.disabled = ['booklet', 'labels', 'photo'].includes(o.handling) || (o.handling === 'handout' && o.perSheet === 3);
    $('.pbookone').hidden = !(o.handling === 'booklet' && oneSided());
    const range = field<HTMLInputElement>('range')!;
    range.setCustomValidity('');
    try { bad = ''; pages = chosenPages(o, total, job.current); sheets = layoutSheets(job.sizes, pages, o); }
    catch (e) { bad = (e as Error).message; sheets = []; pages = []; range.setCustomValidity(bad); }
    at = Math.min(at, Math.max(0, sheets.length - 1));
    const hid = $('.phidden');
    hid.hidden = !o.hide?.length;
    if (o.hide?.length) hid.innerHTML = `${esc(tn(o.hide.length, 'Leaving out {n} hidden slide ({pages}).', 'Leaving out {n} hidden slides ({pages}).', { pages: o.hide.map(i => i + 1).join(', ') }))} <button type="button" class="linkbtn" data-unhide>${t('Print them too')}</button>`;
    const skipped = $('.pskipped');
    skipped.hidden = !o.skip?.length;
    if (o.skip?.length) skipped.innerHTML = `${esc(t('Leaving out page {pages} (Print Doctor).', { pages: o.skip.map(i => i + 1).join(', ') }))} <button type="button" class="linkbtn" data-unskip>${t('Put them back')}</button>`;
    const first = sheets[0]?.cells[0] ? job.sizes[sheets[0].cells[0].i] : job.sizes[job.current];
    $('.pdoc').textContent = first ? inches(first) : '';
    const use = paperUse(sheets.length, o, oneSided());
    ($('[data-go]') as HTMLButtonElement).textContent = sheets.length ? tn(use.paper, 'Print {n} sheet', 'Print {n} sheets') : t('Print');
    showCaps(); qualityHint(); summarise(); toolSync(); void textCheck();
    // a booklet is always sent flipping on the short edge, and posters, labels and photos one-sided: the setting is
    // kept for the next job but not used for these
    const two = field<HTMLSelectElement>('duplex'), forced = o.handling === 'booklet' || ONE_SIDED.includes(o.handling);
    if (two) two.disabled = forced || oneSided();
    $('.pduplex').hidden = !forced || oneSided();
    $('.pduplex').textContent = o.handling === 'booklet' ? t('A booklet is printed on both sides, flipping on the short edge.') : t('This prints on one side of each sheet.');
    // margins wider than the paper allows are made smaller, and the window says so
    const sh0 = sheets[0], mUsed = sh0 ? marginOn(o.margin ?? MARGIN, sh0.w, sh0.h) : (o.margin ?? MARGIN);
    $('.pmargin').hidden = o.handling === 'labels' || mUsed >= (o.margin ?? MARGIN) - 0.01;
    $('.pmargin').textContent = t('These margins are too wide for the paper: {n} mm is used.', { n: mm(mUsed) });
    // the controls answer at once; the preview is redrawn once the changes pause (typing a number, clicking through
    // chips), not on every key
    clearTimeout(drawTimer); drawTimer = window.setTimeout(() => void draw(), 150);
    clearTimeout(estTimer); estTimer = window.setTimeout(() => void showEstimate(), 500);
  };
  const changed = (e: Event) => {
    const n = (e.target as HTMLInputElement).name;
    if (['blackPrice', 'blackYield', 'colourPrice', 'colourYield', 'paperPrice', 'currency'].includes(n)) return;
    if (n === 'preset') return;
    update();
    /* (a number of copies that cannot be printed, 0 or 1.5, becomes the one that will be, once the box is left) */
    if (n === 'copies' && e.type === 'change') field('copies')!.value = String(o.copies);
    // what the checks depend on: the pages and how they sit on the paper (not copies, printer or text marks)
    if (!['copies', 'duplex', 'collate', 'printer', 'header', 'footer', 'watermark', 'quality'].includes(n)) { clearTimeout(checkTimer); checkTimer = window.setTimeout(() => void check(), 900); }
  };
  // a ready-made watermark fills the box (pressed again, it clears); the box typed by hand unpresses them
  const wmBox = form.querySelector<HTMLInputElement>('[name="watermark"]')!;
  const wmSync = () => form.querySelectorAll<HTMLElement>('[data-wm]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.wm === wmBox.value.trim().toUpperCase())));
  form.querySelector('.pwm')!.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-wm]'); if (!b) return;
    wmBox.value = b.getAttribute('aria-pressed') === 'true' ? '' : b.dataset.wm!;
    wmBox.dispatchEvent(new Event('input', { bubbles: true }));
  });
  wmBox.addEventListener('input', wmSync);
  form.addEventListener('input', changed);
  form.addEventListener('change', changed);
  wrap.addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-unhide]')) { o.hide = []; update(); } });
  wrap.addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-unskip]')) { o.skip = []; update(); void check(); } });
  $('[data-p="prev"]').addEventListener('click', () => { if (at > 0) { at--; void draw(); } });
  $('[data-p="next"]').addEventListener('click', () => { if (at < sheets.length - 1) { at++; void draw(); } });
  field<HTMLInputElement>('range')!.addEventListener('focus', () => { (form.querySelector('input[name="which"][value="custom"]') as HTMLInputElement).checked = true; update(); });

  // presets
  const presetSel = field<HTMLSelectElement>('preset')!;
  presetSel.addEventListener('change', async () => {
    const v = presetSel.value; presetSel.value = '';
    const P = await import('../print/presets');
    if (v === '+') {
      const name = await askText('Name for these settings', o.handling === 'scale' ? t('My settings') : (MODES().find(m => m[0] === o.handling)?.[1] ?? t('My settings')));
      if (!name) return;
      try { P.savePreset(name, o, native ? o.printer : undefined); [...presetSel.options].find(x => x.value === name.trim())?.remove(); presetSel.querySelector('option[value="+"]')!.insertAdjacentHTML('beforebegin', opt(name.trim(), name.trim(), false)); toast(t('Saved "{name}".', { name: name.trim() })); }
      catch (e) { toast((e as Error).message, 'bad'); }
      return;
    }
    if (v === '-') {
      const mine = P.presets().filter(x => !x.builtIn);
      if (!mine.length) { toast(t('You have not saved any settings yet.')); return; }
      const got = await (await import('./form')).askForm(t('Delete saved settings'), [{ k: 'select', id: 'name', label: t('Saved settings'), value: mine[0].name, options: mine.map(x => [x.name, x.name]) }], t('Delete'));
      if (got) { P.deletePreset(String(got.name)); [...presetSel.options].find(x => x.value === got.name)?.remove(); }
      return;
    }
    const p = P.presets().find(x => x.name === v);
    if (!p) return;
    write({ ...p.opts, printer: p.printer });
    update(); wmSync(); void check();
  });

  // ---------------------------------------------------------------- finishing
  const rid = () => { urls.forEach(u => URL.revokeObjectURL(u)); urls.clear(); };
  // the settings are kept however the window closes (Cancel, Escape, Save as PDF), not only when it prints
  const done = () => { remember(o); clearTimeout(checkTimer); clearTimeout(estTimer); clearTimeout(drawTimer); checkRun++; coverRun++; drawn++; held?.doc.close(); held = null; wrap.remove(); removeEventListener('keydown', keys, true); rid(); };
  const keys = (e: KeyboardEvent) => { if (studioEscape(e)) { e.preventDefault(); done(); } };
  addEventListener('keydown', keys, true);
  $('[data-x]').addEventListener('click', done);
  wrap.querySelector('[data-counter]')?.addEventListener('click', () => { done(); void openCounter(); });
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) done(); });
  const stem = job.name.replace(/\.pdf$/i, '');
  $('[data-save]').addEventListener('click', async () => {
    update();
    if (bad || !sheets.length) { field<HTMLInputElement>('range')!.reportValidity(); return; }
    const b = $('[data-save]') as HTMLButtonElement; b.disabled = true;
    try {
      // part of a page: the saved copy holds only what shows, so nothing outside the part can be copied out of it
      /* (it keeps the limits its author set, as Save does) */
      const pdf = await (await import('./going-out')).goingOut(job.id, o.area ? await picturesOnly(await fullPdf()) : await fullPdf()), name = `${stem} (print layout).pdf`;
      if (isTauri()) { const { saveAsPath } = await import('./native'); const p = await saveAsPath(name, pdf); if (p) toast(t('Print layout saved.')); }
      else { download(name, pdf); toast(t('Print layout saved.')); }
    } catch (e) { toast(t('Not saved: {error}', { error: (e as Error).message }), 'bad'); }
    finally { b.disabled = false; }
  });
  // Enter in a field does not print: only the Print button does
  form.addEventListener('submit', e => e.preventDefault());
  $('[data-go]').addEventListener('click', async () => {
    update();
    if (bad || !sheets.length) { field<HTMLInputElement>('range')!.reportValidity(); return; }
    remember(o);
    const go = $('[data-go]') as HTMLButtonElement; go.disabled = true; go.textContent = t('Preparing…');
    try {
      const pdf = await fullPdf();
      if (native && o.printer) {
        const { printPdf } = await import('../print/native');
        /* (a page is never made smaller without being asked) */
        if (onLinux() && printerInfo) {
          if (printerInfo.unknown) { silent.delete(printerInfo.name); await askNow(printerInfo); }
          const plan = printerInfo.unknown ? null : fitPaper(sheets.map(s => ({ width: s.w, height: s.h })), printerInfo);
          if (plan?.smaller.length && !await ask(t('{what}\n\nPrint it so?', { what: smallerSay(plan) }))) { go.disabled = false; update(); return; }
        }
        // a booklet only folds when printed on both sides, its sideways sheets flipped on the short edge; posters,
        // labels and photos print on one side. Whatever was remembered from another job is not sent for these (a
        // long-edge flip prints a booklet's backs upside down, a back side spoils tiles and label sheets)
        const duplex = duplexFor(o, oneSided());
        const msg = await printPdf(pdf, { printer: o.printer, copies: o.copies ?? 1, duplex, collate: !!o.collate, gray: !!o.gray, name: job.name, ...(onLinux() ? { quality: o.quality } : {}) });
        done(); toast(`${msg} ${use()}`, 'ok', { label: t('Queue'), run: () => void showQueue(o.printer ?? '') });
        return;
      }
      /* (what is measured on paper: the hint under Printing is not enough) */
      const exact = ['photo', 'labels', 'engineering'].includes(o.handling) || (o.handling === 'scale' && ['actual', 'custom'].includes(o.sizing));
      if (onLinux() && isTauri() && exact && !await ask(t('This has to come out at its exact size, and the system print window makes the pages smaller, about {pct}% of their size. Save as PDF keeps the exact size.\n\nPrint it smaller?', { pct: windowSize(sheets) }))) { go.disabled = false; update(); return; }
      done();
      await rasterPrint(pdf, sheets, o);
    } catch (err) {
      go.disabled = false; update();
      // the app's own printing failed: offer the system print window instead of giving up
      const said = { error: String((err as Error).message ?? err) };
      if (native && await ask(onLinux() ? t('{error}\n\nPrint through the system print window instead? The pages come out smaller there, at about {pct}% of their size. Save as PDF keeps their exact size.', { ...said, pct: windowSize(sheets) }) : t('{error}\n\nPrint through the Windows print window instead?', said))) { const pdf = await fullPdf(); done(); await rasterPrint(pdf, sheets, o); return; }
      toast(t('Could not print: {error}', { error: String((err as Error).message ?? err) }), 'bad');
    }
  });
  const use = () => { const u = paperUse(sheets.length, o, oneSided()); return tn(u.paper, '{n} sheet of paper.', '{n} sheets of paper.'); };

  update();
  void check();
  form.querySelector<HTMLInputElement>('input[name="handling"]:checked')?.focus();
}

/** The print layout with only what shows on each sheet: every sheet drawn as a picture (300 dots an inch). Used when
 *  only part of a page is saved, so the rest of the page (its text, pictures and drawings outside the part, which a
 *  clip only hides) is not in the file at all. */
export async function picturesOnly(pdf: Uint8Array): Promise<Uint8Array> {
  const { PDFDocument } = await import('pdf-lib');
  const out = await PDFDocument.create(), DPI = 300;
  out.setProducer('PDFBrick'); out.setCreator('PDFBrick Print Studio');
  const shots = await renderer.withDoc(pdf, async (e, d) => {
    const list: { jpg: Uint8Array; w: number; h: number }[] = [];
    for (let i = 0; i < d.pages.length; i++) {
      const px = await renderer.pixels(e, d, i, DPI / 72);
      const c = new OffscreenCanvas(px.width, px.height), g = c.getContext('2d')!;
      g.fillStyle = '#fff'; g.fillRect(0, 0, px.width, px.height);
      const bmp = await createImageBitmap(new ImageData(new Uint8ClampedArray(px.data), px.width, px.height));
      g.drawImage(bmp, 0, 0); bmp.close(); /* its pixels let go now, not whenever the collector runs */
      list.push({ jpg: new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.92 })).arrayBuffer()), w: d.pages[i].size.width, h: d.pages[i].size.height });
    }
    return list;
  });
  for (const s of shots) out.addPage([s.w, s.h]).drawImage(await out.embedJpg(s.jpg), { x: 0, y: 0, width: s.w, height: s.h });
  return out.save();
}

/** How large the sheets come out in the Linux app's print window, in percent (the smallest): on paper of their own size, as
 *  wide as its printable part (a quarter of an inch off each side) or lower (see rasterPrint). */
export const windowSize = (sheets: { w: number; h: number }[]) => Math.floor(Math.min(1, ...sheets.map(s => { const wide = s.w - 36; return Math.min(wide / s.w, wide * (s.h >= s.w ? 1.24 : 0.64) / s.h); })) * 100);

/** Where the app cannot hand the PDF to a printer itself: each sheet is drawn at the chosen quality and the system
 *  print window opens. A job too large for that quality asks before it is drawn at less. */
async function rasterPrint(pdf: Uint8Array, sheets: Sheet[], o: PrintOpts) {
  let dpi = { draft: 150, normal: 300, high: 600 }[o.quality ?? 'normal'];
  const megapixels = sheets.reduce((s, sh) => s + (sh.w / 72) * (sh.h / 72) * dpi * dpi, 0) / 1e6;
  // the pictures are held until the print window has taken them: past about 1.5 billion pixels a webview runs short
  const LIMIT = 1500;
  if (megapixels > LIMIT) {
    const lower = Math.max(110, Math.floor(dpi * Math.sqrt(LIMIT / megapixels) / 10) * 10);
    if (!await ask(t('This job is large for {dpi} dots an inch. Print it at {lower} dots an inch instead? Text stays readable; small print and QR codes get softer.\n\nCancel to stop and print fewer pages at a time.', { dpi, lower }))) return;
    dpi = lower;
  }
  if (sheets.length > 20) toast(t('Getting {n} sheets ready to print…', { n: sheets.length }));
  const urls: string[] = [];
  try {
    await renderer.withDoc(pdf, async (e, doc) => {
      for (let i = 0; i < doc.pages.length; i++) {
        const blob = await e.renderPage(doc, doc.pages[i], { scaleFactor: dpi / 72, withAnnotations: false }).toPromise();
        urls.push(URL.createObjectURL(blob as Blob));
      }
    });
  } catch (e) { urls.forEach(u => URL.revokeObjectURL(u)); throw e; }
  document.querySelector('.printroot')?.remove();
  const root = document.createElement('div');
  root.className = 'printroot';
  root.setAttribute('aria-hidden', 'true');
  // one named @page per sheet size, so each sheet goes to the printer at its own size and orientation
  const names = new Map<string, string>();
  for (const sh of sheets) { const k = `${sh.w.toFixed(2)}x${sh.h.toFixed(2)}`; if (!names.has(k)) names.set(k, `ps${names.size}`); }
  /* the Linux app's print window (WebKitGTK) knows no @page: it lays the page out as wide as the paper inside margins of
     its own, and a sheet as tall as its paper ran over onto a second page. In a box this tall it fits, on A4 and Letter */
  const css = [...names].map(([k, n]) => { const [w, h] = k.split('x'); if (onLinux()) return `.psheet.${n} { width: 100%; aspect-ratio: 1 / ${Number(h) >= Number(w) ? 1.24 : 0.64}; } .psheet.${n} img { object-fit: contain; }`; return `@page ${n} { size: ${w}pt ${h}pt; margin: 0; } .psheet.${n} { page: ${n}; width: ${w}pt; height: ${h}pt; }`; }).join('\n') + (onLinux() ? '\n@media print { html, body { background: #FFF !important; } }' : '');
  /* (the PDF is grey already; WebKitGTK prints a filtered picture as a black page) */
  const filter = o.gray && !onLinux() ? ';filter:grayscale(1)' : '';
  root.innerHTML = `<style>${css}</style>${sheets.map((sh, i) => `<div class="psheet ${names.get(`${sh.w.toFixed(2)}x${sh.h.toFixed(2)}`)}"><img src="${urls[i]}" alt="" style="left:0;top:0;width:100%;height:100%${filter}"></div>`).join('')}`;
  document.body.append(root);
  await Promise.all([...root.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
  const done = () => { root.remove(); urls.forEach(u => URL.revokeObjectURL(u)); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
  // some webviews never send afterprint; clean up once the dialog has had time to take the pages
  setTimeout(done, 60_000);
}

/** Escape closes Print Studio only when its print queue is not open on top: that Escape is the queue's, wherever focus is. */
export const studioEscape = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.pqueue');

/** The printer's queue: each job, how far it got, and Cancel for the person's own. */
async function showQueue(printer: string) {
  if (!printer || document.querySelector('.pqueue')) return;
  const { jobs, cancelJob, queueWord } = await import('../print/native');
  const wrap = document.createElement('div');
  wrap.className = 'dialog-wrap';
  wrap.innerHTML = `<div class="dialog pqueue" role="dialog" aria-modal="true" aria-label="${esc(t('Print queue'))}"><h2>${esc(printer)}</h2><ul class="pjobs"><li class="hint">${t('Reading the queue…')}</li></ul><div class="row"><button type="button" class="secondary press" data-r>${t('Refresh')}</button><button type="button" class="primary press" data-c>${t('Close')}</button></div></div>`;
  document.body.append(wrap);
  const ul = wrap.querySelector('.pjobs')!;
  let busy = false;
  const fill = async () => {
    /* the 3-second refresh never overlaps a slow read (a network printer) */
    if (busy) return; busy = true;
    try {
      const list = (await jobs(printer)).filter(j => !j.over || j.status === 'Error');
      ul.innerHTML = list.length ? list.map(j => `<li><div><b>${esc(j.document || t('Untitled'))}</b><span>${esc(queueWord(j.status))}${j.pages ? ` · ${esc(t('{printed} of {pages} pages', { printed: j.printed, pages: j.pages }))}` : ''}</span></div>${j.mine ? `<button type="button" class="secondary press sm" data-cancel="${j.id}">${t('Cancel')}</button>` : ''}</li>`).join('') : `<li class="hint">${t('Nothing waiting.')}</li>`;
    } catch (e) { ul.innerHTML = `<li class="hint">${esc(fromDesktop(e))}</li>`; }
    finally { busy = false; }
  };
  const close = () => { clearInterval(timer); wrap.remove(); removeEventListener('keydown', keys, true); };
  const keys = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  addEventListener('keydown', keys, true);
  wrap.addEventListener('click', async e => {
    const t2 = e.target as HTMLElement;
    if (t2 === wrap || t2.closest('[data-c]')) { close(); return; }
    if (t2.closest('[data-r]')) { void fill(); return; }
    const c = t2.closest<HTMLElement>('[data-cancel]');
    if (c) { c.setAttribute('disabled', ''); try { await cancelJob(printer, Number(c.dataset.cancel)); toast(t('Cancelled. A page already at the printer may still come out.')); } catch (err) { toast(fromDesktop(err), 'bad'); } void fill(); }
  });
  /* (not while the window is minimised or hidden: nobody sees the queue then) */
  const timer = setInterval(() => { if (!document.hidden) void fill(); }, 3000);
  await fill();
}
