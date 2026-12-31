// Edit workspace: Word-style text on PDF pages. Text boxes with Word's Font, Paragraph and
// Styles groups, Word tables, pictures, and replacing the PDF's own text. Text boxes are stored
// with the drawing layer, so "Keep editable" reopens them and "Flatten" makes them page content.
import { codeIn, recolour } from '../text/code';
import { typing, keepTyping } from '../app/typing';
import { state, controller, renderer, refresh, shownName, decks } from '../app/state';
import { undoByWords } from '../text/undo-words';
import { PHOTO_ACCEPT } from '../formats/registry';
import { step, undoStep, undoKeys } from '../text/undo-steps';
import { followSpelling, spellIn, spellPackage } from '../app/spelling';
import { esc, $, toast, openPicker } from '../app/dom';
import { drawings, numberSlide } from '../draw/store';
import { pageInk, toPrims, toSvg } from '../draw/display';
import { emptyPage, uid, type DPage } from '../draw/model';
import { withoutArt } from '../draw/pdf';
import { commitDrawings, movePages, onlySavedSince, pagesAfter, stepBack, flattenOnSave } from '../draw/commit';
import { isDeck as deckDoc } from '../office/hidden-slides';
import { notesText, setNotesText } from '../office/speaker-notes';
import { flowFrame, flowSize } from '../office/flow';
import { firstNumbers, showNumbers } from '../office/docx-lists';
import { sanitizeHtml } from '../text/sanitize';
import { defaultFamily, cssStack, installFontFaces } from '../text/fonts';
import { fontListHtml, showFontsWhenSeen } from './font-menu';
import * as W from '../text/word';
import { pastedTables, tablePlace, sizeTable } from '../text/paste-table';
import { replaceInPage, findPattern, wordCount } from '../text/replace';
import { pageLines, lineCopy, lineAt, growLine, knownFamilies, type Line } from '../text/pdf-lines';
import * as I from '../office/slide-items';
import type { Item } from '../app/contextmenu';
import { phoneTop, wirePhoneTop } from '../ui/phonetop';
import { onPhone } from '../app/kept';
import { rowEnds, ribbonPlain, syncRow } from '../app/onerow';
import type { Brick } from '../draw/bricks';
import { topLayer } from '../app/layers';
import { t, tn, currentLang, locale } from '../i18n/i18n';
import { todayHere } from '../core/today';
import { emptyDrop } from '../ui/drop';

const PT = 96 / 72;
let root: HTMLElement, layer: HTMLElement, svg: SVGSVGElement, unsub: (() => void) | null = null;
// Editable or Flatten is remembered between sessions
const MODE_KEY = 'pdfbrick.edit.mode';
flattenOnSave.set('edit', () => mode === 'flatten' && !docMode());
let pageW = 595, pageH = 842, baseFamily = 'Noto Sans', mode: 'editable' | 'flatten' = (() => { try { return localStorage.getItem(MODE_KEY) === 'flatten' ? 'flatten' : 'editable'; } catch { return 'editable'; } })();
let pickText = false, selBox: string | null = null, recentFonts: string[] = [];
const commitTimers = new Map<string, number>();
/** The file and page whose text boxes are on screen: what is typed in them goes there, also when another file or page is
 *  already the one in front. */
let shownFor: { doc: string; page: number } | null = null;
/* each box's stored text and that text as the editor gives it back once shown (the browser writes styles and
   attributes its own way): leaving a box that was only clicked into is no change, so the file stays saved */
const shownAs = new WeakMap<HTMLElement, { from: string; shown: string }>();

const docId = () => state.activeDoc!;
/** A Word-style document (one flowing body) rather than a PDF with text boxes. */
const docMode = () => !!flowFrame(drawings.page(state.activeDoc!, 0));
const page = (): DPage => drawings.page(docId(), state.currentPage);
const change = (fn: (p: DPage) => void) => drawings.change(docId(), state.currentPage, fn);
const ic = (d: string) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
/** An icon that points along the line: it turns round in a right-to-left window. */
const icd = (d: string) => `<svg class="ico dirarrow" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const glyph = (s: string, st = '') => `<span class="glyph" style="${st}">${s}</span>`;

const WORD_COLORS = ['#000000', '#FFFFFF', '#E7E6E6', '#44546A', '#4472C4', '#ED7D31', '#A5A5A5', '#FFC000', '#5B9BD5', '#70AD47',
  '#C00000', '#FF0000', '#FFC000', '#FFFF00', '#92D050', '#00B050', '#00B0F0', '#0070C0', '#002060', '#7030A0'];
const HIGHLIGHTS = ['#FFFF00', '#00FF00', '#00FFFF', '#FF00FF', '#0000FF', '#FF0000', '#000080', '#008080', '#008000', '#800080', '#800000', '#808000', '#808080', '#C0C0C0', '#000000'];

export function mountEdit(el: HTMLElement) {
  /* (Enter after a list or a picture starts a paragraph, never a <div>) */
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* an older web view */ }
  root = el;
  installFontFaces(); followSpelling();
  if (!state.activeDoc) {
    el.innerHTML = emptyDrop(t('Edit'), t('Open a PDF to add and format text, tables and pictures, or to change the PDF\'s own text.'));
    return;
  }
  void defaultFamily().then(f => { baseFamily = f; });
  try { recentFonts = JSON.parse(localStorage.getItem('pdfbrick.recentFonts') || '[]'); } catch { recentFonts = []; }
  const AI_ACTIONS: [string, string, string][] = [
    ['write', t('Write a document'), '<path d="M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h4"/>'],
    ['improve', t('Improve writing'), '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/>'],
    ['grammar', t('Check grammar'), '<path d="m4 12 5 5L20 6"/>'],
    ['summarize', t('Summarize'), '<path d="M4 6h16M4 12h10M4 18h6"/>'],
    ['translate', t('Translate'), '<path d="M4 5h8M8 3v2M6 5c0 4 3 7 6 8M10 5c0 4-3 7-6 8M13 21l4-9 4 9M14.5 18h5"/>'],
    ['continue', t('Continue writing'), '<path d="M5 12h14M13 6l6 6-6 6"/>'],
    ['facts', t('Review claims'), '<path d="M12 3l7 3v6c0 4.5-3 8-7 9-4-1-7-4.5-7-9V6z"/><path d="m9 12 2 2 4-4"/>'],
  ];
  const R = rowEnds();
  el.innerHTML = `${phoneTop([...(onPhone() && 'share' in navigator ? [['share', 'share', t('Share'), t('Mail, messages, Files, Drive')] as [string, string, string, string]] : []), ['pdf', 'pdf', t('Save as PDF'), t('Stays editable in PDFBrick')], ['word', 'doc', t('Save as Word'), '.docx'], ['ppt', 'slides', t('Save as PowerPoint'), '.pptx']])}
    <div class="wtrow"><span class="wtlead">${R.lead}</span><div class="wtabs" role="tablist" aria-label="${esc(t('Ribbon'))}">${([['home', t('Home')], ['insert', t('Insert')], ['layout', t('Layout')], ['review', t('Review')], ['assist', t('Assistant')], ['protect', t('Protect')], ['make', t('Make')], ['table', t('Table')], ['picture', t('Picture')], ['textbox', t('Text box')]] as const).map(([k, l]) => { const ctx = k === 'table' || k === 'picture' || k === 'textbox'; return `<button role="tab" class="wtab${ctx ? ' ctxtab' : ''}" data-tab="${k}" aria-selected="${k === 'home'}" tabindex="${k === 'home' ? 0 : -1}"${ctx ? ' hidden' : ''}>${esc(l)}</button>`; }).join('')}</div><span class="wtright">${R.right}</span></div>
    <div class="wribbon${ribbonPlain() ? ' plain' : ''}" role="toolbar" aria-label="${esc(t('Formatting'))}">
      <div class="rgroup" data-g="font" data-tabs="home">
        <div class="rrow">
          <button class="combo press" data-pop="family" aria-haspopup="listbox" title="${esc(t('Font'))}"><span data-v="family">${esc(t('Font'))}</span>${ic('<path d="m7 10 5 5 5-5"/>')}</button>
          <button class="combo sm press" data-pop="size" aria-haspopup="listbox" title="${esc(t('Font size'))}"><span data-v="size">11</span>${ic('<path d="m7 10 5 5 5-5"/>')}</button>
          <button class="rb press" data-cmd="grow" title="${esc(t('Increase font size (Ctrl+])'))}">${glyph('A<sup>+</sup>')}</button>
          <button class="rb press" data-cmd="shrink" title="${esc(t('Decrease font size (Ctrl+[)'))}">${glyph('A<sup>−</sup>', 'font-size:12px')}</button>
        </div>
        <div class="rrow">
          <button class="rb press" data-cmd="bold" data-state="bold" title="${esc(t('Bold (Ctrl+B)'))}">${glyph('B', 'font-weight:700')}</button>
          <button class="rb press" data-cmd="italic" data-state="italic" title="${esc(t('Italic (Ctrl+I)'))}">${glyph('I', 'font-style:italic;font-family:serif')}</button>
          <button class="rb press" data-cmd="underline" data-state="underline" title="${esc(t('Underline (Ctrl+U)'))}">${glyph('U', 'text-decoration:underline')}</button>
          <button class="rb press" data-cmd="strike" data-state="strike" title="${esc(t('Strikethrough'))}">${glyph('ab', 'text-decoration:line-through')}</button>
          <button class="rb press" data-cmd="sub" data-state="sub" title="${esc(t('Subscript (Ctrl+=)'))}">${glyph('x<sub>2</sub>')}</button>
          <button class="rb press" data-cmd="sup" data-state="sup" title="${esc(t('Superscript (Ctrl+Shift+=)'))}">${glyph('x<sup>2</sup>')}</button>
          <button class="rb press" data-pop="color" title="${esc(t('Font colour'))}">${glyph('A', 'border-bottom:3px solid var(--fc,#E5484D);line-height:1')}</button>
          <button class="rb press" data-pop="hilite" title="${esc(t('Text highlight colour'))}">${ic('<path d="m9 15 6-6 3 3-6 6H9z"/><path d="M4 21h16" stroke="#E5C000" stroke-width="3"/>')}</button>
          <button class="rb press" data-cmd="clear" title="${esc(t('Clear all formatting'))}">${ic('<path d="M6 5h12M12 5l-3 14M15 13l5 5M20 13l-5 5"/>')}</button>
          <button class="rb press" data-pop="fontmore" title="${esc(t('More font options: character spacing, all caps'))}">${ic('<path d="M14 4h6v6M20 4l-8 8"/>')}</button>
        </div>
        <span class="rlabel">${esc(t('Font'))}</span>
      </div>
      <div class="rgroup" data-g="para" data-tabs="home">
        <div class="rrow">
          <button class="rb press" data-cmd="bullets" data-state="ul" title="${esc(t('Bullets'))}">${ic('<circle cx="5" cy="7" r="1.2" fill="currentColor"/><circle cx="5" cy="12" r="1.2" fill="currentColor"/><circle cx="5" cy="17" r="1.2" fill="currentColor"/><path d="M9 7h11M9 12h11M9 17h11"/>')}</button>
          <button class="rb press" data-cmd="numbering" data-state="ol" title="${esc(t('Numbering'))}">${ic('<path d="M4 5h1.5v4M4 9h3M9 7h11M9 12h11M9 17h11M4 14h3l-3 4h3"/>')}</button>
          <button class="rb press" data-pop="numfmt" title="${esc(t('Numbering format'))}">${ic('<path d="m8 10 4 4 4-4"/>')}</button>
          <button class="rb press" data-cmd="outdent" title="${esc(t('Decrease indent'))}">${ic('<path d="M4 6h16M10 10h10M10 14h10M4 18h16M7 9l-3 3 3 3"/>')}</button>
          <button class="rb press" data-cmd="indent" title="${esc(t('Increase indent'))}">${ic('<path d="M4 6h16M10 10h10M10 14h10M4 18h16M4 9l3 3-3 3"/>')}</button>
        </div>
        <div class="rrow">
          <button class="rb press" data-cmd="left" data-align="left" title="${esc(t('Align left (Ctrl+L)'))}">${ic('<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>')}</button>
          <button class="rb press" data-cmd="center" data-align="center" title="${esc(t('Center (Ctrl+E)'))}">${ic('<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>')}</button>
          <button class="rb press" data-cmd="right" data-align="right" title="${esc(t('Align right (Ctrl+R)'))}">${ic('<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>')}</button>
          <button class="rb press" data-cmd="justify" data-align="justify" title="${esc(t('Justify (Ctrl+J)'))}">${ic('<path d="M4 6h16M4 10h16M4 14h16M4 18h16"/>')}</button>
          <button class="rb press" data-pop="spacing" title="${esc(t('Line and paragraph spacing'))}">${ic('<path d="M10 6h10M10 12h10M10 18h10M5 4v16M3 6l2-2 2 2M3 18l2 2 2-2"/>')}</button>
        </div>
        <span class="rlabel">${esc(t('Paragraph'))}</span>
      </div>
      <div class="rgroup" data-g="styles" data-tabs="home">
        <div class="gallery">${W.STYLES.slice(0, 5).map(s => `<button class="sty press" data-style="${s.id}" title="${W.styleName(s.label)}"><span style="${s.preview}">AaBbCc</span><small>${W.styleName(s.label)}</small></button>`).join('')}
          <button class="rb press more" data-pop="styles" title="${esc(t('All styles'))}">${ic('<path d="m7 10 5 5 5-5"/>')}</button></div>
        <span class="rlabel">${esc(t('Styles'))}</span>
      </div>
      <div class="rgroup" data-g="insert" data-tabs="home insert">
        <div class="rrow big">
          <button class="tool press" data-pop="newslide" hidden title="${esc(t('New slide after this one'))}">${ic('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M12 9v6M9 12h6"/>')}${esc(t('New slide'))}</button>
          <button class="tool press" data-cmd="textbox" title="${esc(t('Draw a text box'))}">${ic('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M8 9h8M12 9v7"/>')}${esc(t('Text box'))}</button>
          <button class="tool press" data-pop="table" title="${esc(t('Insert a table'))}">${ic('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 10h18M3 14.5h18M9 5v14M15 5v14"/>')}${esc(t('Table'))}</button>
          <button class="tool press" data-pack="dev" data-cmd="code" title="${esc(t('Insert a code block: paste code, it keeps its spacing and is coloured by language'))}">${ic('<path d="m8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>')}${esc(t('Code'))}</button>
          <button class="tool press" data-pack="dev" data-cmd="fmtcode" title="${esc(t('Tidy the code block the cursor is in (JSON, XML, HTML, JavaScript, CSS…)'))}">${ic('<path d="M4 6h10M4 12h16M4 18h12"/><path d="m17 4 3 2-3 2"/>')}${esc(t('Format'))}</button>
          <button class="tool press" data-cmd="picture" title="${esc(t('Insert a picture'))}">${ic('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m21 16-5-5-8 8"/>')}${esc(t('Picture'))}</button>
          <button class="tool press" data-cmd="own" aria-haspopup="dialog" aria-expanded="false" title="${esc(t('Your saved signatures, logos, banners and other drawings'))}">${ic('<path d="M4 17c3-6 5-9 7-9s-1 8 1 8 3-4 5-4 1 3 3 3"/><path d="M4 21h16"/>')}${esc(t('Your drawings'))}</button>
          <button class="tool press" data-pop="ccins" title="${esc(t('Form fields: text to fill in, a list to choose from, a date or a check box'))}">${ic('<rect x="3" y="7" width="18" height="10" rx="1.5"/><path d="M7 12h6M16 11l1.5 1.5L19 11"/>')}${esc(t('Field'))}</button>
          <button class="tool press" data-cmd="blocks" aria-haspopup="menu" title="${esc(t('Text blocks: keep text you use often (a signature, an address) and put it in any document'))}">${ic('<rect x="4" y="4" width="16" height="6" rx="1"/><rect x="4" y="14" width="10" height="6" rx="1"/><path d="M18 14v6M15 17h6"/>')}${esc(t('Blocks'))}</button>
          <button class="tool press" data-cmd="chart" title="${esc(t('Chart from Excel: pick a spreadsheet, the cells and the kind of chart'))}">${ic('<path d="M4 20V10M10 20V4M16 20v-7M3 20h18"/>')}${esc(t('Chart'))}</button>
          <button class="tool press doconly" data-cmd="review" aria-haspopup="menu" title="${esc(t('Review: comments, notes and tracked changes'))}">${ic('<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>')}${esc(t('Review'))}</button>
          <button class="tool press" data-cmd="mark" aria-haspopup="menu" title="${esc(t('Confidential, Internal only, Draft and more across every page; or a watermark, stamp, header or footer'))}">${ic('<path d="M5 19 19 5"/><path d="M4 9V5h4M20 15v4h-4"/>')}${esc(t('Mark'))}</button>
          <button class="tool press" data-cmd="pagecolor" aria-haspopup="menu" title="${esc(t('A soft colour on every page; Print can leave it out'))}">${ic('<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M5 15h14"/>')}${esc(t('Colour'))}</button>
          <button class="tool press" data-cmd="pdftext" data-state="pick" title="${esc(t('Click text on the page to change it'))}">${ic('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>')}${esc(t('Edit PDF text'))}</button>
        </div>
        <span class="rlabel">${esc(t('Insert'))}</span>
      </div>
      <div class="rgroup ctx" data-g="table" data-tabs="table" hidden>
        <div class="rrow">
          <button class="rb wide press" data-pop="tstyles" title="${esc(t('Table styles'))}">${ic('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 10h18" stroke-width="3"/>')}${esc(t('Styles'))}</button>
          <label class="chk"><input type="checkbox" data-topt="header"> ${esc(t('Header row'))}</label>
          <label class="chk"><input type="checkbox" data-topt="banded"> ${esc(t('Banded rows'))}</label>
          <label class="chk" title="${esc(t('The first row is shown again at the top of each page the table runs onto'))}"><input type="checkbox" data-topt="repeat"> ${esc(t('Repeat on each page'))}</label>
          <button class="rb press" data-pop="tborders" title="${esc(t('Borders'))}">${ic('<rect x="4" y="4" width="16" height="16"/><path d="M4 12h16M12 4v16" stroke-dasharray="2 2"/>')}</button>
          <button class="rb press" data-pop="shade" title="${esc(t('Shading'))}">${ic('<path d="m5 13 7-7 6 6-7 7z"/><path d="M19 15s2 2.5 2 4a2 2 0 0 1-4 0c0-1.5 2-4 2-4z"/>')}</button>
        </div>
        <div class="rrow">
          <button class="rb press" data-cmd="rowAbove" title="${esc(t('Insert row above'))}">${ic('<rect x="4" y="11" width="16" height="9" rx="1"/><path d="M12 3v6M9 6h6"/>')}</button>
          <button class="rb press" data-cmd="rowBelow" title="${esc(t('Insert row below'))}">${ic('<rect x="4" y="4" width="16" height="9" rx="1"/><path d="M12 15v6M9 18h6"/>')}</button>
          <button class="rb press" data-cmd="colLeft" title="${esc(t('Insert column left'))}">${ic('<rect x="11" y="4" width="9" height="16" rx="1"/><path d="M3 12h6M6 9v6"/>')}</button>
          <button class="rb press" data-cmd="colRight" title="${esc(t('Insert column right'))}">${ic('<rect x="4" y="4" width="9" height="16" rx="1"/><path d="M15 12h6M18 9v6"/>')}</button>
          <button class="rb press" data-cmd="merge" title="${esc(t('Merge cells'))}">${ic('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M8 12h8M10 10l-2 2 2 2M14 10l2 2-2 2"/>')}</button>
          <button class="rb press" data-cmd="distribute" title="${esc(t('Distribute columns'))}">${ic('<path d="M4 5v14M20 5v14M12 5v14M7 12h2M15 12h2"/>')}</button>
          <button class="rb press" data-cmd="splitcell" title="${esc(t('Split cells'))}">${ic('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M12 5v14M8 10l-2 2 2 2M16 10l2 2-2 2"/>')}</button>
          <button class="rb press" data-pop="tmore" title="${esc(t('More table tools'))}">${ic('<circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/>')}</button>
          <button class="rb press" data-pop="tdelete" title="${esc(t('Delete'))}">${ic('<path d="M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>')}</button>
        </div>
        <span class="rlabel">${esc(t('Table'))}</span>
      </div>
      <div class="rgroup ctx" data-g="box" data-tabs="textbox" hidden>
        <div class="rrow">
          <button class="rb press" data-pop="boxfill" title="${esc(t('Box fill'))}">${ic('<path d="m5 13 7-7 6 6-7 7z"/>')}</button>
          <button class="rb press" data-pop="boxline" title="${esc(t('Box outline'))}">${ic('<rect x="4" y="4" width="16" height="16" rx="1"/>')}</button>
        </div>
        <div class="rrow">
          <button class="rb press" data-cmd="lockbox" data-state="lock" title="${esc(t('Lock in place'))}">${ic('<rect x="5" y="11" width="14" height="9" rx="1.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>')}</button>
          <button class="rb press" data-cmd="smarttext" hidden title="${esc(t('SmartArt text'))}">${ic('<path d="M5 6h14M12 6v12"/><path d="M4 20h16"/>')}</button>
          <button class="rb press" data-cmd="delbox" title="${esc(t('Delete text box'))}">${ic('<path d="M5 7h14M6 7l1 13h10l1-13M9 7V4h6v3"/>')}</button>
        </div>
        <span class="rlabel">${esc(t('Text box'))}</span>
      </div>
      <div class="rgroup ctx" data-g="pic" data-tabs="picture" hidden>
        <div class="rrow">
          <button class="rb wide press doconly" data-pop="picwrap" title="${esc(t('How text goes round the picture'))}">${ic('<rect x="3" y="5" width="8" height="8" rx="1"/><path d="M14 6h7M14 10h7M3 17h18M3 20h12"/>')}${esc(t('Wrap'))}</button>
          <button class="rb wide press" data-pop="picsize" title="${esc(t('Picture width'))}">${ic('<path d="M4 12h16M4 12l3-3M4 12l3 3M20 12l-3-3M20 12l-3 3"/>')}${esc(t('Width'))}</button>
        </div>
        <div class="rrow">
          <button class="rb press" data-cmd="picrotl" title="${esc(t('Turn left'))}">${ic('<path d="M9 4 5 8l4 4"/><path d="M5 8h9a5 5 0 0 1 0 10h-3"/>')}</button>
          <button class="rb press" data-cmd="picrotr" title="${esc(t('Turn right'))}">${ic('<path d="m15 4 4 4-4 4"/><path d="M19 8h-9a5 5 0 0 0 0 10h3"/>')}</button>
          <button class="rb press" data-cmd="chartedit" title="${esc(t('Change the chart: its kind, title and numbers'))}">${ic('<path d="M4 20V4M4 20h16"/><path d="M8 16v-5M12 16V8M16 16v-3"/>')}</button>
          <button class="rb press" data-cmd="picflip" title="${esc(t('Flip across'))}">${ic('<path d="M12 3v18M9 7 4 12l5 5zM15 7l5 5-5 5z"/>')}</button>
          <button class="rb press" data-cmd="piccrop" title="${esc(t('Crop'))}">${ic('<path d="M6 2v14h14M2 6h14v14"/>')}</button>
        </div>
        <span class="rlabel">${esc(t('Picture'))}</span>
      </div>
      <div class="rgroup ctx" data-g="slide" data-tabs="layout" hidden>
        <div class="rrow">
          <button class="rb wide press" data-pop="newslide" title="${esc(t('New slide after this one'))}">${ic('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M12 9v6M9 12h6"/>')}${esc(t('New slide'))}</button>
          <button class="rb wide press" data-pop="slidebg" title="${esc(t('Slide background colour'))}">${ic('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="m3 15 5-5 4 4 3-3 6 6"/>')}${esc(t('Background'))}</button>
          <button class="rb wide press" data-pop="design" title="${esc(t('Design: fonts and colours for every slide, and the footer'))}">${ic('<circle cx="12" cy="12" r="8"/><circle cx="9" cy="10" r="1.2"/><circle cx="14" cy="9" r="1.2"/><circle cx="15.5" cy="13.5" r="1.2"/>')}${esc(t('Design'))}</button>
          <button class="rb wide press" data-pop="slidesize" title="${esc(t('Slide size'))}">${ic('<rect x="3" y="6" width="18" height="12" rx="1"/><path d="M7 10v4M17 10v4"/>')}${esc(t('Size'))}</button>
        </div>
        <div class="rrow">
          <button class="rb press" data-cmd="slidedup" title="${esc(t('Duplicate this slide'))}">${ic('<rect x="8" y="8" width="12" height="10" rx="1"/><path d="M4 14V5h12"/>')}</button>
          <button class="rb press" data-cmd="slidehide" data-state="hidden" title="${esc(t('Hide this slide when presenting'))}">${ic('<path d="M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6z"/><path d="M4 4l16 16"/>')}</button>
          <button class="rb press" data-cmd="slidesec" title="${esc(t('Sections of the deck'))}">${ic('<path d="M4 6h16M4 12h10M4 18h16"/><path d="M17 10l3 2-3 2"/>')}</button>
          <button class="rb press" data-cmd="anim" title="${esc(t('Transition and animations'))}">${ic('<path d="m12 4 2.2 5.2 5.8.4-4.4 3.7 1.4 5.6L12 15.9 7 18.9l1.4-5.6L4 9.6l5.8-.4z"/>')}</button>
          <button class="rb press" data-pop="spelling" title="${esc(t('Spelling: on or off, and the language checked'))}">${ic('<path d="M4 17 8 7l4 10M5.5 13.5h5"/><path d="m13 15 3 3 5-6"/>')}</button>
          <button class="rb press" data-cmd="editmaster" data-state="master" title="${esc(t('Edit the slide master: its texts change on every slide'))}">${ic('<rect x="3" y="4" width="18" height="14" rx="1.5"/><path d="M7 8h10M7 12h6"/><path d="m14 20 6-6"/>')}</button>
        </div>
        <span class="rlabel">${esc(t('Slide'))}</span>
      </div>
      <div class="rgroup ctx" data-g="arrange" data-tabs="layout textbox" hidden>
        <div class="rrow">
          <button class="rb wide press" data-pop="align" title="${esc(t('Line up or space evenly (Shift+click boxes to pick several)'))}">${ic('<path d="M4 3v18"/><rect x="7" y="6" width="11" height="4" rx="1"/><rect x="7" y="14" width="7" height="4" rx="1"/>')}${esc(t('Align'))}</button>
          <button class="rb wide press" data-pop="order" title="${esc(t('Bring to the front or send to the back'))}">${ic('<rect x="4" y="4" width="11" height="11" rx="1"/><rect x="9" y="9" width="11" height="11" rx="1"/>')}${esc(t('Order'))}</button>
        </div>
        <div class="rrow">
          <button class="rb press" data-cmd="boxsize" title="${esc(t('Exact place and size'))}">${ic('<rect x="5" y="5" width="14" height="14" rx="1"/><path d="M9 9h6v6"/>')}</button>
          <button class="rb press" data-cmd="group" title="${esc(t('Group: pick and move these together'))}">${ic('<rect x="4" y="4" width="9" height="9" rx="1"/><rect x="11" y="11" width="9" height="9" rx="1"/><path d="M4 17v3h3M17 4h3v3"/>')}</button>
          <button class="rb press" data-cmd="ungroup" title="${esc(t('Ungroup'))}">${ic('<rect x="3" y="3" width="8" height="8" rx="1"/><rect x="13" y="13" width="8" height="8" rx="1"/>')}</button>
          <button class="rb press" data-cmd="selpane" title="${esc(t('Everything on this slide: pick, hide or show items'))}">${ic('<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="19" cy="6" r="1"/>')}</button>
        </div>
        <span class="rlabel">${esc(t('Arrange'))}</span>
      </div>
      <div class="rgroup ctx" data-g="page" data-tabs="layout" hidden>
        <div class="rrow">
          <button class="rb wide press" data-pop="paper" title="${esc(t('Paper size'))}">${ic('<path d="M6 3h9l4 4v14H6z"/>')}${esc(t('Size'))}</button>
          <button class="rb wide press" data-pop="margins" title="${esc(t('Margins'))}">${ic('<rect x="4" y="3" width="16" height="18" rx="1"/><rect x="8" y="7" width="8" height="10" stroke-dasharray="2 2"/>')}${esc(t('Margins'))}</button>
        </div>
        <div class="rrow">
          <button class="rb wide press" data-cmd="hdrftr" title="${esc(t('Header, footer and page numbers'))}">${ic('<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M8 6.5h8M8 17.5h8"/>')}${esc(t('Header'))}</button>
          <button class="rb wide press" data-pop="spelling" title="${esc(t('Spelling: on or off, and the language checked'))}">${ic('<path d="M4 17 8 7l4 10M5.5 13.5h5"/><path d="m13 15 3 3 5-6"/>')}${esc(t('Spelling'))}</button>
          <button class="rb wide press" data-cmd="wordcount" title="${esc(t('Words, characters and paragraphs'))}">${ic('<path d="M4 6h16M4 10h16M4 14h10M4 18h7"/>')}${esc(t('Count'))}</button>
          <button class="rb wide press" data-cmd="section" title="${esc(t('This section: its margins, page numbers and headers, or a new section from here'))}">${ic('<path d="M4 4h16M4 9h16M4 15h16M4 20h16"/><path d="M2 12h20" stroke-dasharray="2 2"/>')}${esc(t('Section'))}</button>
          <button class="rb wide press" data-cmd="pbreak" title="${esc(t('Page break (Ctrl+Enter)'))}">${ic('<path d="M5 4v5h14V4M5 20v-5h14v5"/><path d="M3 12h3M9 12h2M14 12h2M19 12h2"/>')}${esc(t('Break'))}</button>
        </div>
        <span class="rlabel">${esc(t('Page'))}</span>
      </div>
      <div class="spacer"></div>
      <div class="rgroup" data-g="refs" data-tabs="insert">
        <div class="rrow big">
          <button class="tool press" data-cmd="ins:eq" title="${esc(t('Equation…'))}">${ic('<path d="M5 6h14M9 6v12M15 6c0 4 0 8 3 12"/>')}${esc(t('Equation'))}</button>
          <button class="tool press doconly" data-cmd="ins:chart" title="${esc(t('A chart: bars, lines, flows, maps, timelines and more, from a workbook, a database or a file'))}">${ic('<path d="M4 20V10M10 20V4M16 20v-7M3 20h18"/>')}${esc(t('Chart'))}</button>
          <button class="tool press doconly" data-cmd="ins:live" title="${esc(t('A value or chart from a project workbook, kept up to date'))}">${ic('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/><path d="m14 15 2 2 4-4"/>')}${esc(t('Live value'))}</button>
          <button class="tool press doconly" data-cmd="ins:cite" title="${esc(t('Citation…'))}">${ic('<path d="M7 7h4v4c0 3-2 5-4 6M14 7h4v4c0 3-2 5-4 6"/>')}${esc(t('Citation'))}</button>
          <button class="tool press doconly" data-cmd="ins:bib" title="${esc(t('Bibliography'))}">${ic('<path d="M5 4h4v16H5zM10 4h4v16h-4zM15 5l4 1-3 14-4-1z"/>')}${esc(t('Sources'))}</button>
          <button class="tool press doconly" data-cmd="rv:notes" title="${esc(t('Add one where the cursor is, or change the ones there are'))}">${ic('<path d="M5 5h14M5 10h14M5 15h8"/><path d="M17 17h3M18.5 15.5v3"/>')}${esc(t('Footnote'))}</button>
          <button class="tool press doconly" data-cmd="rv:xref" title="${esc(t('Points at a heading: shows its words or its page, kept up to date'))}">${ic('<path d="M10 14 4 20M4 14v6h6"/><path d="M14 4h6v6M20 4l-8 8"/>')}${esc(t('Reference'))}</button>
        </div>
        <span class="rlabel">${esc(t('References'))}</span>
      </div>
      <div class="rgroup" data-g="assist" data-tabs="assist">
        <div class="rrow big">${AI_ACTIONS.map(([a, l, path]) => `<button class="tool press" data-ai="${a}" title="${esc(l)}">${ic(path)}${esc(l)}</button>`).join('')}</div>
        <span class="rlabel">${esc(t('Ask PDFBrick'))}</span>
      </div>
      <div class="rgroup" data-g="words" data-tabs="review">
        <div class="rrow big">
          <button class="tool press doconly" data-pop="spelling" title="${esc(t('Spelling: on or off, and the language checked'))}">${ic('<path d="M4 17 8 7l4 10M5.5 13.5h5"/><path d="m14 15 2 2 4-5"/>')}${esc(t('Spelling'))}</button>
          <button class="tool press" data-pop="replace" title="${esc(t('Find and replace (Ctrl+H)'))}">${ic('<circle cx="10" cy="10" r="6"/><path d="m20 20-5.5-5.5"/>')}${esc(t('Replace'))}</button>
          <button class="tool press doconly" data-cmd="wordcount" title="${esc(t('Words, characters and paragraphs'))}">${ic('<path d="M4 6h16M4 10h16M4 14h10M4 18h7"/>')}${esc(t('Count'))}</button>
        </div>
        <span class="rlabel">${esc(t('Words'))}</span>
      </div>
      <div class="rgroup doconly" data-g="changes" data-tabs="review">
        <div class="rrow big">
          <button class="tool press" data-cmd="rv:track" data-state="track" title="${esc(t('Typing shows as an insertion, deleting as a deletion'))}">${ic('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 20h6"/>')}${esc(t('Track'))}</button>
          <button class="tool press" data-cmd="rv:accept" title="${esc(t('Keeps what was put in, drops what was taken out'))}">${ic('<path d="m5 12 5 5 9-10"/>')}${esc(t('Accept'))}</button>
          <button class="tool press" data-cmd="rv:reject" title="${esc(t('The other way round'))}">${ic('<path d="M6 6l12 12M18 6 6 18"/>')}${esc(t('Reject'))}</button>
          <button class="tool press" data-cmd="rv:acceptall" title="${esc(t('Accept all'))}">${ic('<path d="m3 12 4 4 7-8M10 15l1 1 9-10"/>')}${esc(t('Accept all'))}</button>
          <button class="tool press" data-cmd="rv:rejectall" title="${esc(t('Reject all'))}">${ic('<path d="M4 7l8 8M12 7l-8 8M13 7l8 8M21 7l-8 8"/>')}${esc(t('Reject all'))}</button>
        </div>
        <span class="rlabel">${esc(t('Changes'))}</span>
      </div>
      <div class="rgroup doconly" data-g="comments" data-tabs="review">
        <div class="rrow big">
          <button class="tool press" data-cmd="rv:comment" title="${esc(t('Select words in the text first, then add a comment on them'))}">${ic('<path d="M4 5h16v11H9l-5 4z"/><path d="M12 8v5M9.5 10.5h5"/>')}${esc(t('Comment'))}</button>
        </div>
        <span class="rlabel">${esc(t('Comments'))}</span>
      </div>
      <div class="rgroup" data-g="protect" data-tabs="protect">
        <div class="rrow big">
          <button class="tool press" data-cmd="tool:protect" title="${esc(t('A copy with a password, and whether printing, copying and changes are allowed. It opens in any PDF reader'))}">${ic('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>')}${esc(t('Password'))}</button>
          <button class="tool press" data-cmd="tool:cert-lock" title="${esc(t('Only the people whose certificates you choose can open it, each with their own. No password to share'))}">${ic('<path d="M5 4h14v8"/><path d="M5 4v12h6"/><path d="M8 8h8"/><rect x="13" y="15" width="8" height="6" rx="1"/><path d="M14.5 15v-1.5a2.5 2.5 0 0 1 5 0V15"/>')}${esc(t('Certificates'))}</button>
          <button class="tool press" data-cmd="tool:sign-cert" title="${esc(t('Sign with your certificate file, so any change made later shows'))}">${ic('<path d="M5 4h14v10H5z"/><circle cx="12" cy="15" r="3"/><path d="m10.5 17.5-1 4 2.5-1.5 2.5 1.5-1-4M8 8h8"/>')}${esc(t('Sign'))}</button>
          <button class="tool press" data-cmd="tool:redact" title="${esc(t('Take words or pictures out for good'))}">${ic('<path d="M4 6h16M4 18h10"/><rect x="4" y="10" width="16" height="4" fill="currentColor"/>')}${esc(t('Redact'))}</button>
          <button class="tool press" data-cmd="tool:secure-export" title="${esc(t('A copy without hidden details, attached files and scripts'))}">${ic('<path d="M12 3l7 3v6c0 4.5-3 8-7 9-4-1-7-4.5-7-9V6z"/><path d="m9 12 2 2 4-4"/>')}${esc(t('Clean copy'))}</button>
        </div>
        <span class="rlabel">${esc(t('Opens in any PDF reader'))}</span>
      </div>
      <div class="rgroup" data-g="protectfor" data-tabs="protect">
        <div class="rrow big">
          <button class="tool press" data-cmd="tool:protect-people" title="${esc(t('Only the people you choose can open it, and you can take access away later. It needs your own rights server. People read it in PDFBrick or in a browser'))}">${ic('<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.5 2.5-6 6-6 1.5 0 2.800.4 3.800 1.200"/><rect x="14" y="15" width="7" height="5" rx="1"/><path d="M15.5 15v-1.5a2 2 0 0 1 4 0V15"/>')}${esc(t('For people'))}</button>
        </div>
        <span class="rlabel">${esc(t('Opens in PDFBrick or a browser'))}</span>
      </div>
      <div class="rgroup" data-g="make" data-tabs="make">
        <div class="rrow big">
          <button class="tool press doconly" data-cmd="rv:toc" title="${esc(t('From the headings, with their page numbers; made again each time the document is saved'))}">${ic('<path d="M4 6h10M4 12h10M4 18h10M18 6h2M18 12h2M18 18h2"/>')}${esc(t('Contents'))}</button>
          <button class="tool press" data-cmd="mk:table" title="${esc(t('The selected lines as a table: cells split at tabs or commas'))}">${ic('<rect x="3" y="5" width="18" height="14" rx="1.5"/><path d="M3 10h18M3 15h18M10 5v14"/>')}${esc(t('To table'))}</button>
          <button class="tool press" data-cmd="mk:chart" title="${esc(t('The table the cursor is in as a chart: its first row and first column are the names, the rest the numbers'))}">${ic('<path d="M4 20V4M4 20h16"/><path d="M8 16v-5M12 16V8M16 16v-3"/>')}${esc(t('To chart'))}</button>
          <button class="tool press doconly" data-cmd="mk:vnotes" title="${esc(t('Visual notes from this document: its headings become hand-drawn sections'))}">${ic('<path d="M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6z"/><path d="M6 3v18M3 7h3M3 12h3M3 17h3"/>')}${esc(t('Visual notes'))}</button>
          <button class="tool press doconly" data-cmd="mk:diagram" title="${esc(t('A diagram from this document, or from the selected part: its steps, dates, links or headings, in Draw'))}">${ic('<rect x="3" y="3" width="7" height="5" rx="1"/><rect x="14" y="16" width="7" height="5" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/><path d="M6.5 8v8M6.5 12h11v4"/>')}${esc(t('Diagram'))}</button>
          <button class="tool press doconly" data-cmd="mk:deck" title="${esc(t('A deck from this document: a slide for each heading, with the text under it'))}">${ic('<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/>')}${esc(t('Deck'))}</button>
        </div>
        <span class="rlabel">${esc(t('Make from this'))}</span>
      </div>
      <div class="rgroup" data-g="pdfout" data-tabs="layout">
        <div class="rrow">
          <div class="seg mini" role="radiogroup" aria-label="${esc(t('When saving'))}"><button role="radio" data-mode="editable" title="${esc(t('Keep editable: PDFBrick can change the text boxes later'))}">${esc(t('Editable'))}</button><button role="radio" data-mode="flatten" title="${esc(t('Flatten: text becomes part of the page for good'))}">${esc(t('Flatten'))}</button></div>
        </div>
        <span class="rlabel">${esc(t('When saving'))}</span>
      </div>
      <div class="rgroup" data-g="save" data-tabs="home insert layout review protect make table picture textbox">
        <div class="rrow">
          <button class="rb press" data-cmd="undo" title="${esc(t('Undo (Ctrl+Z)'))}">${icd('<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>')}</button>
          <button class="rb press" data-cmd="redo" title="${esc(t('Redo (Ctrl+Y)'))}">${icd('<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>')}</button>
          <button class="rb press" data-cmd="nav" title="${esc(t('Navigation: the document\'s headings at the side'))}">${ic('<path d="M4 5h16M4 5v14h16V5M9 5v14"/><path d="M11.5 9h6M11.5 12h6M11.5 15h4"/>')}</button>
          <button class="rb press" data-pop="replace" title="${esc(t('Find and replace (Ctrl+H)'))}">${ic('<circle cx="10" cy="10" r="6"/><path d="m20 20-5.5-5.5"/><path d="M7.5 10h5"/>')}</button>
        </div>
        <div class="rrow"><button class="primary press rsave" data-cmd="save" title="${esc(t('Save (Ctrl+S): puts the text boxes and drawings into the PDF, then saves the file'))}">${esc(t('Save'))}</button><button class="rb press" data-pop="saveas" title="${esc(t('Save as PDF, Word, PowerPoint or Excel'))}">${ic('<path d="M12 4v11M7 10l5 5 5-5"/><path d="M5 20h14"/>')}</button><button class="rb press" data-cmd="print" title="${esc(t('Print (Ctrl+P)'))}" aria-label="${esc(t('Print'))}">${ic('<path d="M7 8V3h10v5"/><rect x="3" y="8" width="18" height="9" rx="2"/><path d="M7 14h10v7H7z"/>')}</button></div>
        <span class="rlabel">${esc(t('Save'))}</span>
      </div>
    </div>
    <div class="body">
      <div class="drawnav"><button class="iconbtn press" data-nav="-1" aria-label="${esc(t('Previous page'))}">${icd('<path d="m15 18-6-6 6-6"/>')}</button><span class="pg"></span><button class="iconbtn press" data-nav="1" aria-label="${esc(t('Next page'))}">${icd('<path d="m9 18 6-6-6-6"/>')}</button></div>
      <aside class="wnav" hidden aria-label="${esc(t('Navigation'))}"></aside><main class="viewer editstage" tabindex="-1" aria-label="${esc(t('Page'))}"><div class="page editpage"><img alt=""><svg class="ink" xmlns="http://www.w3.org/2000/svg"></svg><div class="frames"></div><div class="picklayer" hidden></div></div><div class="slidenotes" hidden><textarea aria-label="${esc(t('Notes'))}" placeholder="${esc(t('Click to add notes'))}" spellcheck="true"></textarea></div></main>
    </div>
    <div class="pop" hidden></div>`;
  layer = $('.frames', root)!;
  early = docMode() ? (early?.doc === docId() ? early : { doc: docId(), keys: '' }) : null;
  root.addEventListener('pointerdown', e => { if (early && (e.target as Element).closest('.editstage')) early.at = [e.clientX, e.clientY]; }, true);
  syncRow(document.body);
  svg = $('svg.ink', root) as unknown as SVGSVGElement;
  wireNotes();
  // with Track my edits on, typing and deleting in the document's text go in as tracked changes
  { const l = layer; void import('../office/track').then(m => { T = m; m.trackEdits(l, () => !!state.activeDoc && !!flowFrame(drawings.page(docId(), 0))?.flow?.track, sayUntracked); }); }
  wireRibbon();
  wirePhoneTop(root, ((d) => d ? shownName(d) : t('Document'))(controller.list().find(d => d.id === docId())), p => {
    if (p === 'undo' || p === 'redo') { run(p); return; }
    const k = p.slice(5);
    flushEdits();
    if (k === 'share') { void import('../app/sign').then(s => s.shareActive()); return; }
    void import('../office/saveas').then(x => x.saveAs(k as 'pdf'));
  }, () => docMode() ? [['nav', 'contents', t('Headings'), t('Go to a heading in this document'), () => void phoneHeadings()]] : [['slide', 'page', t('New slide'), t('A blank slide after this one'), () => void addSlide('blank')]]); wireStage();
  /* (a PDF's own text boxes keep the page and the ribbon) */
  if (onPhone() && (docMode() || isDeck())) void import('../mobile/writer').then(m => { if (root === el && el.isConnected) { phone = m; m.mountWriter(el, phoneEditor()); if (docMode()) sizeDocument(); } });
  unsub?.();
  unsub = drawings.on(() => { if (root.isConnected) { renderFrames(); paintArt(); updateRibbon(); sizeDocument(); refresh('chrome', 'status'); } });
  document.addEventListener('selectionchange', updateRibbon);
  document.addEventListener('selectionchange', citeUnderCaret);
  document.addEventListener('dblclick', onEqDblClick);
  document.addEventListener('keydown', onKey, true); document.addEventListener('paste', pasteOnSlide);
  /* the shell keeps the last page on screen until this one is drawn (a save lays the document out again) */
  void loadPage().catch(e => { early = null; throw e; }).finally(() => el.dispatchEvent(new Event('ws-ready')));
}

/** The phone's screens for Write and Slides (mobile/writer.ts), once they are on. */
let phone: typeof import('../mobile/writer') | undefined;
/** A text box's height on its page. Laid out for a phone its height on screen is not that: a document's body keeps the
 *  one it has (its pages are laid out from the text), a slide's box is measured at its own width. */
function pageHeight(ed: HTMLElement, f?: import('../draw/model').DFrame): number {
  if (!f || !phone?.reflowed()) return ed.offsetHeight;
  if (f.flow) return f.h;
  const box = document.createElement('div'), c = ed.cloneNode(true) as HTMLElement;
  box.className = 'ork-box'; box.style.cssText = `visibility:hidden;left:0;top:0;width:${f.w}px`;
  c.style.zoom = ''; box.append(c); document.body.append(box);
  const h = c.offsetHeight; box.remove();
  return h;
}
const phoneEditor = (): import('../mobile/writer').Editor => ({
  doc: docMode, deck: isDeck, id: docId, name: () => { const d = controller.list().find(x => x.id === docId()); return d ? shownName(d) : t('Document'); },
  run, pop: applyPop, openPop, saveSel: W.saveSel, restoreSel: W.restoreSel, forgetSel: W.forgetSel, insertHtml: W.insertHtml, after, format: W.currentFormat,
  camera: () => pickPicture(true), headings: () => void phoneHeadings(),
  addSlide: () => addSlide('content'), copySlide: duplicateSlide,
  dropSlide: async () => {
    flushEdits();
    const op = (await import('../core/ops')).deletePages([state.currentPage]);
    await movePages(docId(), op, op.pageMap!);
    state.currentPage = Math.max(0, state.currentPage - 1); refresh('doc', 'status');
  },
  go: async page => { flushEdits(); state.currentPage = page; selBox = null; selMany.clear(); await loadPage(true); refresh('status'); },
});

/** The text being typed kept now (before another file opens over it). */
export function flushEdits() { const at = shownFor; for (const id of [...commitTimers.keys()]) flush(id, at); saveNotes(); }
typing.add(flushEdits);

/** The citation the cursor is in, if it rests on a collected passage: its card shows the passage beside the page. */
function citeUnderCaret() {
  const n = getSelection()?.anchorNode, el = (n instanceof HTMLElement ? n : n?.parentElement)?.closest<HTMLElement>('span[data-cite][data-ev]') ?? null;
  if (!el && !document.querySelector('.evcard')) return;
  void import('../research/write-cite').then(m => m.evidenceCard(el));
}
/** A save lays the text on screen into the PDF, which changes nothing here: Edit stays as it is, cursor, typing and
 *  scroll with it, and only the page under it is brought up to date. (Drawn again, the cursor went to the start of the
 *  document, so what was typed after Ctrl+S landed there, and a slide's notes being typed were lost.) False when
 *  something else changed, and Edit has to be drawn again. */
export function keepsUp(): boolean {
  const id = state.activeDoc;
  if (!id || !root?.isConnected || shownFor?.doc !== id || shownFor.page !== state.currentPage || !onlySavedSince(id, shownRev)) return false;
  shownRev = controller.current(id).id;
  void loadPage(true).catch(e => console.warn('[PDFBrick] the page under the text', e));
  return true;
}
/** The version of the file Edit shows. */
let shownRev: number | null = null;

export function unmountEdit() {
  flushEdits();
  phone?.unmountWriter(); phone = undefined;
  /* (the strip of notes left behind loses the keyboard a moment later: by then it speaks for no slide) */
  notesAt = null;
  shownFor = null; shownRev = null;
  document.removeEventListener('selectionchange', updateRibbon);
  document.removeEventListener('selectionchange', citeUnderCaret);
  document.removeEventListener('dblclick', onEqDblClick);
  void import('../research/write-cite').then(m => m.evidenceCard(null));
  document.removeEventListener('keydown', onKey, true); document.removeEventListener('paste', pasteOnSlide);
  unsub?.(); unsub = null;
}

let baseKey = '', fitted = '';
/** What the person did on a document's page before its text was there: where they clicked, and what they typed. */
let early: { doc: string; at?: [number, number]; keys: string } | null = null;
/** The text is there: the cursor goes where the person clicked meanwhile (else at the start), and what they typed goes in. */
function settleEarly() {
  const was = early?.doc === docId() ? early : null; early = null;
  const ed = layer.querySelector<HTMLElement>('.ork-box .ork-frame'); if (!ed || W.activeFrame()) return;
  ed.focus({ preventScroll: true });
  if (was?.at) {
    const b = ed.getBoundingClientRect(), x = Math.min(Math.max(was.at[0], b.left + 1), b.right - 1), y = Math.min(Math.max(was.at[1], b.top + 1), b.bottom - 1);
    const r = document.caretRangeFromPoint?.(x, y);
    if (r && ed.contains(r.startContainer)) { const sel = getSelection()!; sel.removeAllRanges(); sel.addRange(r); }
  }
  for (const line of was?.keys.split(/(\n)/) ?? []) {
    if (!line) continue;
    /* (told as typing is, so tracked edits are marked) */
    const type = line === '\n' ? 'insertParagraph' : 'insertText';
    if (ed.dispatchEvent(new InputEvent('beforeinput', { inputType: type, data: line, bubbles: true, cancelable: true }))) document.execCommand(type, false, line);
  }
}
/* (once for each document) */
const saidUntracked = new Set<string>();
function sayUntracked() {
  if (saidUntracked.has(docId())) return; saidUntracked.add(docId());
  toast(t('Changes to how text looks (bold, size, lists) are not tracked.'));
}

/** A slide after the one in view, the same size, with the boxes of the layout chosen and the deck's design and footer. */
async function addSlide(layout: I.SlideLayout) {
  flushEdits();
  const id = docId(), at = state.currentPage + 1;
  const { PDFDocument } = await import('pdf-lib');
  const S = await import('../office/slide-tools');
  await movePages(id, {
    kind: 'insert-blank', label: t('Added a slide'),
    async run(bytes) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      (await import('../core/page-size')).insertPageLike(doc, at, doc.getPage(Math.min(state.currentPage, doc.getPageCount() - 1)));
      return doc.save();
    },
  /* the slides after it move down one place, with their text boxes and shapes, and Undo brings them back */
  }, pagesAfter(at), undefined, () => {
  const th = deckTheme(id), z = slideSize(), design = th?.name ? th : undefined, spell = drawings.page(id, at - 1).spell;
  /* (a deck whose design was not chosen here: the background, colours and footer of the slide before it) */
  const prev = drawings.page(id, at - 1), bg = design?.bg ?? prev.covers.find(c => c.id.startsWith('CV:bg'))?.fill, first = prev.frames.find(f => /^(ctrT|t)itle/.test(f.ph ?? '')), head = /color:\s*(#[0-9a-f]{6})/i.exec(first?.html ?? '')?.[1];
  const look = design ?? (bg ? { accent: head ?? pageInk(prev), text: pageInk(prev) } : undefined);
  const foot = th ? [] : prev.frames.filter(f => f.id.startsWith('FT:')).map(f => ({ ...structuredClone(f), id: `${f.id.slice(0, 4)}${at + 1}` }));
  const frames = [...foot, ...I.layoutFrames(layout, z, { title: t('Click to add a title'), sub: t('Subtitle'), text: t('Click to add text') }, () => uid('TF:'), look), ...(th && !(th.noTitle && layout === 'title') ? S.footerFrames(th.footer ?? '', !!th.numbers, at + 1, z, th.text, footDate(th.date)) : [])];
  if (frames.length || bg || spell) drawings.change(id, at, q => {
    q.frames.push(...frames);
    if (bg) q.covers.unshift({ id: `CV:bg${Math.random().toString(36).slice(2, 8)}`, x: 0, y: 0, w: z.w, h: z.h, fill: bg });
    if (spell) q.spell = spell;
    numberSlide(q, at);
  });
  });
  state.currentPage = at;
  refresh('doc', 'status');
}
/** The deck's design and footer (on its first slide, unless that has moved). */
const deckTheme = (id: string) => [...Array(controller.current(id).pageCount).keys()].map(i => drawings.page(id, i).theme).find(Boolean);
/** The footer's date: today's, kept up to date ('auto'), or the words typed. */
const footDate = (d?: string) => (!d ? undefined : d === 'auto' ? { auto: true, text: new Date().toLocaleDateString(locale()) } : { auto: false, text: d });
/** Shows the page a step just undone or done again was on: undone out of sight, it was taken for one that did nothing. */
function showStep(id: string, page: number | undefined) {
  if (page === undefined || docMode() || page === state.currentPage || page >= controller.current(id).pageCount) return;
  state.currentPage = page; refresh('doc', 'status');
}
async function loadPage(kept = false) {
  const id = docId(), rev = controller.current(id); shownRev = rev.id;
  const base = await withoutArt(rev.bytes);
  // a PDF with no drawn art is the same file: its own copy in the page renderer is used, not a second one
  const key = baseKey = base === rev.bytes ? id : `${id}#base`;
  const l = await renderer.sync(key, rev.id, base);
  if (state.activeDoc !== id) return;
  /* (the page shown may be gone: the slide added last was undone) */
  const there = docMode() ? 0 : Math.max(0, Math.min(state.currentPage, l.doc.pages.length - 1));
  if (there !== state.currentPage) { state.currentPage = there; refresh('status'); }
  const pg = l.doc.pages[state.currentPage];
  pageW = pg.size.width; pageH = pg.size.height;
  // a page wider than the screen (a phone, a tablet held upright) opens at the screen's width; zooming afterwards is kept
  const room = $('.editstage', root)!.clientWidth - 16;
  if (fitted !== id) { fitted = id; if (room > 0 && pageW * PT * state.zoom > room) state.zoom = Math.max(0.25, room / (pageW * PT)); }
  const k = PT * state.zoom;
  const box = $('.editpage', root)!;
  box.classList.toggle('docpage', docMode());
  box.style.background = docMode() ? flowFrame(page())?.flow?.bg ?? '' : '';
  $('.drawnav', root)!.toggleAttribute('hidden', docMode());
  root.querySelector<HTMLElement>('[data-cmd="nav"]')!.hidden = !docMode();
  paintNav();
  /* a slide's words are its own text boxes, typed into as they are: the PDF's text under them is never picked (it
     would lie over the boxes and take their clicks) */
  root.querySelector<HTMLElement>('[data-cmd="pdftext"]')!.hidden = docMode() || slides();
  if (slides() && pickText) { pickText = false; setPressed('pdftext', false); $('.picklayer', root)!.hidden = true; }
  // documents always stay editable; the choice only matters for text boxes on PDFs
  $('[data-g="pdfout"]', root)!.hidden = docMode();
  root.querySelector<HTMLElement>('[data-cmd="textbox"]')!.hidden = docMode();
  Object.assign(box.style, { width: `${pageW * k}px`, height: `${pageH * k}px` });
  svg.setAttribute('viewBox', `0 0 ${pageW} ${pageH}`);
  // a document's sheet grows taller than one page (sizeDocument): keep the art at the top, not centred
  svg.setAttribute('preserveAspectRatio', 'xMinYMin meet');
  Object.assign(layer.style, { width: `${pageW}px`, height: `${pageH}px`, transform: `scale(${k})` });
  const pl = $('.picklayer', root)!; Object.assign(pl.style, { width: `${pageW}px`, height: `${pageH}px`, transform: `scale(${k})` });
  $<HTMLImageElement>('img', box)!.src = await renderer.page(key, state.currentPage, k * (devicePixelRatio || 1));
  $('.pg', root)!.textContent = t('Page {page} of {pages}', { page: state.currentPage + 1, pages: rev.pageCount });
  /* (the page was drawn again: the document's page lines and count are worked out afresh) */
  delete $('.editpage', root)!.dataset.sig;
  paintArt(); renderFrames(); updateRibbon(); sizeDocument();
  if (pickText) void showPickable();
  if (docMode() && !kept) requestAnimationFrame(() => { if (state.activeDoc === id) settleEarly(); });
}

/** In a document the sheet grows with the text; dashed lines show where pages will break. */
function sizeDocument() {
  if (phone?.reflowed()) return;
  const f = flowFrame(page());
  const box = $('.editpage', root)!;
  if (!f) { box.querySelector('.pagelines')?.remove(); return; }
  /* (the page's top and bottom margins: the file's own when they differ from the left one) */
  const k = PT * state.zoom, mt = f.flow!.sides?.[0] ?? f.flow!.margin, mb = f.flow!.sides?.[2] ?? f.flow!.margin, m = (mt + mb) / 2, content = pageH - mt - mb;
  const ed = layer.querySelector<HTMLElement>(`.ork-box[data-id="${CSS.escape(f.id)}"] .ork-frame`);
  const h = Math.max(f.h, ed?.offsetHeight ?? 0), n = Math.max(1, Math.ceil((h + 1) / content));
  /* (nothing is touched while the page count and sizes are as they were: a change on every key ends the browser's
     typing step, so Ctrl+Z would take back one letter at a time) */
  const sig = `${n}|${k}|${mt}|${mb}|${content}|${currentLang()}`;
  if (box.dataset.sig === sig && box.querySelector('.pagelines')) return;
  box.dataset.sig = sig;
  box.querySelector('.pagelines')?.remove();
  box.style.height = `${(2 * m + n * content) * k}px`;
  layer.style.height = `${2 * m + n * content}px`;
  const lines = document.createElement('div');
  lines.className = 'pagelines';
  lines.innerHTML = Array.from({ length: n - 1 }, (_, i) => `<div style="top:${(mt + (i + 1) * content) * k}px"><span>${esc(t('Page {n}', { n: i + 2 }))}</span></div>`).join('');
  box.append(lines);
  const pg = $('.pg', root)!, words = tn(n, 'About {n} page', 'About {n} pages');
  if (pg.textContent !== words) pg.textContent = words;
}

/** Drawing art (and covers) under the text boxes; not interactive here. */
function paintArt() {
  /* a deck's speaker notes are the presenter's own: shown in the strip under the slide, never on it */
  const p = page(), s = toSvg(toPrims(I.without({ ...p, frames: [] }, hiddenBoxes), { notes: !slides() }));
  paintNotes();
  // typing in a text box changes only the box: the art under it is not rebuilt
  if (s === artShown && svg.isConnected && (svg.childElementCount || !s)) return;
  artShown = s; svg.innerHTML = s;
}
let artShown = '';
/** The prompts a new slide shows in its boxes until they are clicked. */
const isPrompt = (ed: HTMLElement) => !!ed.querySelector('p[data-prompt]') || (ed.textContent ?? '').trim() === t('Click to add a title');
/** Edit master is on (for this document): the slide master's texts can be typed into */
let masterEdit = '';
const masterOn = () => !!masterEdit && masterEdit === state.activeDoc;

// ---------------------------------------------------------------- text boxes
function renderFrames() {
  /* another file or page came in front while a box still had typing to keep: kept first, where it was typed (what that
     change draws again waits for this one) */
  if (leavingBoxes) return;
  if (shownFor && (shownFor.doc !== docId() || shownFor.page !== state.currentPage)) { leavingBoxes = true; try { flushEdits(); } finally { leavingBoxes = false; } }
  if (shownFor?.doc !== docId() || shownFor.page !== state.currentPage) shownFor = { doc: docId(), page: state.currentPage };
  const p = page(), seen = new Set<string>();
  for (const f of p.frames) {
    seen.add(f.id);
    let box = layer.querySelector<HTMLElement>(`.ork-box[data-id="${CSS.escape(f.id)}"]`);
    if (!box) {
      box = document.createElement('div');
      box.className = 'ork-box'; box.dataset.id = f.id;
      box.innerHTML = `<div class="grip" title="${esc(t('Drag to move. Click to select the box.'))}"></div><div class="ork-frame" contenteditable="true" spellcheck="true" lang="${currentLang()}"></div><div class="wgrip" title="${esc(t('Drag to change the width'))}"></div>`;
      layer.append(box);
      wireFrame(box, f.id);
    }
    /* text from the slide master or layout (LY), or kept as PowerPoint wrote it (KP), is shown, never typed into: a
       change there could not be saved back (a master text can be typed into while the master is being edited: Edit
       master) */
    if (/^(LY|KP)/.test(f.id)) {
      const fr = box.querySelector<HTMLElement>('.ork-frame')!, open = masterOn() && !!f.src && /^LY/.test(f.id);
      fr.contentEditable = open ? 'true' : 'false';
      fr.title = open ? t('This text is on the slide master: it changes on every slide that shows it.') : /^LY/.test(f.id) ? (f.src ? t('This text is on the slide master. Turn on Edit master to change it.') : t('This text is on the slide master. Change it in PowerPoint.')) : f.src?.startsWith('ppt/diagrams/') ? t('SmartArt: double-click to change its words.') : t('PowerPoint keeps this as it is. Change it in PowerPoint.');
      box.classList.toggle('masterbox', open);
    }
    Object.assign(box.style, { left: `${f.x}px`, top: `${f.y}px`, width: `${f.w}px` });
    box.classList.toggle('locked', !!f.lock);
    // a document's spelling: checked in its own language (the system's dictionaries, offline), or not at all
    if (f.flow) { const fr = box.querySelector<HTMLElement>('.ork-frame')!; fr.spellcheck = f.flow.spell !== false; fr.lang = f.flow.lang ?? currentLang(); }
    else if (isDeck()) { const fr = box.querySelector<HTMLElement>('.ork-frame')!; fr.spellcheck = p.spell !== 'off'; fr.lang = p.spell && p.spell !== 'off' ? p.spell : currentLang(); }
    box.classList.toggle('flowbox', !!f.flow);
    box.classList.toggle('picked', selBox === f.id || selMany.has(f.id));
    box.hidden = hiddenBoxes.has(f.id);
    const ed = box.querySelector<HTMLElement>('.ork-frame')!;
    ed.style.fontFamily = cssStack(baseFamily);
    ed.style.background = f.fill || '';
    ed.style.outline = f.border ? `0.75px solid ${f.border}` : '';
    // only replace the content when the stored text changed elsewhere (undo, another view), never
    // because of our own save, so the caret and any saved selection stay valid. While the box has the caret it is
    // replaced only when nothing typed is waiting to be saved and what it shows is not already the stored text (an
    // undo from the toolbar, or a change made in Inspect ▸ Side by side): otherwise leaving the box would write the
    // old text back over the change
    if (ed.dataset.src !== f.html && (!ed.contains(document.activeElement) || (!commitTimers.has(f.id) && firstNumbers(sanitizeHtml(ed.innerHTML, true)) !== f.html))) { ed.innerHTML = f.html; ed.dataset.src = f.html; lockToc(ed); shownAs.set(ed, { from: f.html, shown: firstNumbers(sanitizeHtml(ed.innerHTML, true)) }); }
    else if (ed.dataset.src !== f.html && !commitTimers.has(f.id)) ed.dataset.src = f.html;
  }
  layer.querySelectorAll<HTMLElement>('.ork-box').forEach(b => { if (!seen.has(b.dataset.id!)) b.remove(); });
  renderItems();
}
/** A deck: slides opened or made as slides (a PDF has its pages, not slides). */
const isDeck = () => !!state.activeDoc && decks.has(state.activeDoc) && !docMode();
/** Slides, also while a PowerPoint file is still being opened (its pages say they are slides before the deck is
 *  counted as one): their speaker notes are kept off the slide, and the PDF's text is not picked over their boxes. */
const slides = () => !!state.activeDoc && !docMode() && deckDoc(state.activeDoc);

// ---------------------------------------------------------------- speaker notes
/** The slide the notes strip holds the words of, and the words typed there that are waiting to be saved. */
let notesAt: { doc: string; page: number } | null = null, notesTimer = 0;
function wireNotes() {
  const ta = $<HTMLTextAreaElement>('.slidenotes textarea', root)!;
  ta.addEventListener('focus', () => { notesAt = { doc: docId(), page: state.currentPage }; });
  /* (saved a moment after typing stops, as a text box is, and at once when the strip is left) */
  ta.addEventListener('input', () => { window.clearTimeout(notesTimer); notesTimer = window.setTimeout(saveNotes, 600); });
  ta.addEventListener('blur', saveNotes);
}
/** The words in the strip into the slide they were typed for (a step Undo takes back). */
function saveNotes() {
  window.clearTimeout(notesTimer); notesTimer = 0;
  const ta = root?.querySelector<HTMLTextAreaElement>('.slidenotes textarea'), at = notesAt;
  /* (only a strip that has been given that slide's words: one just drawn is empty, and would take the notes away) */
  if (!ta || !at || ta.dataset.at !== `${at.doc}|${at.page}` || !controller.get(at.doc)) return;
  if (document.activeElement !== ta) notesAt = null;
  const text = ta.value.replace(/\s+$/, '');
  if (text === notesText(drawings.page(at.doc, at.page)).replace(/\s+$/, '')) return;
  drawings.change(at.doc, at.page, p => setNotesText(p, text));
}
/** The strip shows the slide's speaker notes, as wide as the slide; never changed under the caret. */
function paintNotes() {
  const box = root?.querySelector<HTMLElement>('.slidenotes'); if (!box) return;
  box.hidden = !slides(); if (box.hidden) return;
  box.style.width = `${pageW * PT * state.zoom}px`;
  const ta = $<HTMLTextAreaElement>('textarea', box)!;
  const at = `${docId()}|${state.currentPage}`, here = document.activeElement === ta;
  if (here && ta.dataset.at === at) return;
  /* (another slide came while it was typed in: those words are kept with theirs first) */
  if (here) { saveNotes(); notesAt = { doc: docId(), page: state.currentPage }; }
  const words = notesText(page());
  if (ta.value !== words) ta.value = words;
  ta.dataset.at = at;
}
/** A slide's shapes, pictures, tables and ink, drawn under the text boxes: an area over each one, to pick and move it. */
function renderItems() {
  let host = layer.querySelector<HTMLElement>('.ork-items');
  const items = isDeck() ? I.itemsOf(page()).filter(i => i.kind !== 'frame' && !i.fixed && !hiddenBoxes.has(i.id)) : [];
  if (!items.length) { host?.remove(); return; }
  if (!host) { host = document.createElement('div'); host.className = 'ork-items'; layer.prepend(host); }
  const old = new Map([...host.children].map(e => [(e as HTMLElement).dataset.item!, e as HTMLElement]));
  items.forEach((i, n) => {
    let el = old.get(i.id);
    if (el) old.delete(i.id);
    else { el = document.createElement('div'); el.className = 'ork-item'; el.dataset.item = i.id; el.title = t('Drag to move. Click to pick it.'); const d = el; d.addEventListener('pointerdown', e => dragItems(e, d, i.id)); }
    /* (a thin line has room round it to be caught) */
    const px = Math.max(0, (10 - i.w) / 2), py = Math.max(0, (10 - i.h) / 2);
    Object.assign(el.style, { left: `${i.x - px}px`, top: `${i.y - py}px`, width: `${i.w + 2 * px}px`, height: `${i.h + 2 * py}px` });
    el.classList.toggle('picked', selBox === i.id || selMany.has(i.id)); el.classList.toggle('locked', i.lock);
    if (host!.children[n] !== el) host!.insertBefore(el, host!.children[n] ?? null);
  });
  old.forEach(e => e.remove());
}
/** Picks an item, with its group. */
function pickItem(id: string | null) {
  selMany.clear(); selBox = id;
  if (id) { const all = I.withGroups(page(), [id]); if (all.length > 1) all.forEach(i => selMany.add(i)); }
  renderFrames(); updateRibbon();
}
/** A press on an item or a text box's grip: Shift picks it too; a drag moves all that is picked, and its groups. */
function dragItems(e: PointerEvent, el: HTMLElement, id: string) {
  if (drawingBox || pickText || e.button) return;
  if (e.shiftKey) {
    e.preventDefault();
    const mine = I.withGroups(page(), [id]);
    if (selBox && !selMany.size) selMany.add(selBox);
    if (selMany.has(id)) { mine.forEach(i => selMany.delete(i)); selBox = [...selMany].pop() ?? null; } else { mine.forEach(i => selMany.add(i)); selBox = id; }
    renderFrames(); updateRibbon(); return;
  }
  const had = selBox === id || selMany.has(id);
  /* (typing elsewhere ends, so the arrow keys move what is picked) */
  if (el.classList.contains('ork-item')) (document.activeElement as HTMLElement | null)?.blur?.();
  if (!selMany.has(id)) pickItem(id); else { selBox = id; renderFrames(); updateRibbon(); }
  const it = I.itemsOf(page()).find(x => x.id === id);
  /* (a finger on something not picked yet scrolls the page) */
  if (it?.lock || it?.fixed || (e.pointerType === 'touch' && !had && el.classList.contains('ork-item'))) return;
  e.preventDefault(); el.setPointerCapture(e.pointerId);
  const k = PT * state.zoom, sx = e.clientX, sy = e.clientY, ids = new Set(selMany.size ? selMany : [id]);
  const free = new Set(I.itemsOf(page()).filter(x => ids.has(x.id) && !x.lock && !x.fixed).map(x => x.id)), els = [...layer.querySelectorAll<HTMLElement>('.ork-box, .ork-item')].filter(b => free.has(b.dataset.id ?? b.dataset.item ?? ''));
  const move = (m: PointerEvent) => { for (const b of els) b.style.transform = `translate(${(m.clientX - sx) / k}px, ${(m.clientY - sy) / k}px)`; };
  const end = (m: PointerEvent) => {
    el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', end); el.removeEventListener('pointercancel', end);
    for (const b of els) b.style.transform = '';
    const dx = (m.clientX - sx) / k, dy = (m.clientY - sy) / k;
    if (m.type === 'pointercancel' || Math.hypot(dx, dy) < 1) return;
    change(q => I.moveItems(q, free, dx, dy));
  };
  el.addEventListener('pointermove', move); el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}

function wireFrame(box: HTMLElement, id: string) {
  const ed = box.querySelector<HTMLElement>('.ork-frame')!;
  /* (a changed line of a PDF's own text grows to the right as it is typed into, not onto a second line) */
  ed.addEventListener('input', () => { schedule(id); if (docMode()) sizeDocument(); else growLine(ed, pageW); });
  /* Ctrl+Z takes back a word at a time, as Word does */
  undoByWords(ed, root); undoKeys(ed); showNumbers(ed);
  ed.addEventListener('focusout', e => {
    if (box.contains(e.relatedTarget as Node)) return;
    // colour code blocks once typing is done here, so the cursor never jumps while typing
    if (ed.querySelector('[data-code]')) { const at = shownFor; void recolour(ed, () => shownFor === at, codeWas).then(() => { if (shownFor === at) flush(id); }); } else flush(id);
  });
  /* the code blocks' words as they were when the text was clicked into */
  let codeWas = codeIn(ed);
  ed.addEventListener('focusin', e => {
    if (!box.contains(e.relatedTarget as Node)) codeWas = codeIn(ed);
    selBox = id; selMany.clear(); layer.querySelectorAll('.ork-box, .ork-item').forEach(b => b.classList.toggle('picked', b === box)); updateRibbon();
    /* a new slide's prompt (Click to add a title, Subtitle) goes as soon as the box is clicked, as in PowerPoint */
    if (isPrompt(ed)) { const p = ed.querySelector('p'); if (p) { p.removeAttribute('data-prompt'); p.innerHTML = '<br>'; ed.replaceChildren(p); const r = document.createRange(); r.selectNodeContents(p); r.collapse(true); const sel = getSelection()!; sel.removeAllRanges(); sel.addRange(r); } }
  });
  /* SmartArt's words: picked by a click, changed in a form (its shapes are PowerPoint's) */
  ed.addEventListener('click', () => { if (isSmart(id)) pickItem(id); });
  ed.addEventListener('dblclick', e => { if (isSmart(id)) { e.preventDefault(); void smartForm(id); } });
  ed.addEventListener('paste', e => void onPaste(e, id));
  /* a footnote mark is a mark only: typing at it goes after it, never into it (nor into the next paragraph's copy of it) */
  ed.addEventListener('beforeinput', e => {
    /* (handled already: tracked typing puts it in itself) */
    if (e.defaultPrevented) return;
    const sel = getSelection(); if (!sel?.rangeCount || !sel.isCollapsed) return;
    const at = sel.anchorNode, before = at?.nodeType === 1 ? at.childNodes[sel.anchorOffset - 1] as Element | undefined : undefined;
    const sup = (before?.nodeType === 1 && before.matches('sup[data-fn]') ? before as HTMLElement : null) ?? (at?.nodeType === 1 ? at as Element : at?.parentElement)?.closest<HTMLElement>('sup[data-fn]');
    if (!sup || !ed.contains(sup)) return;
    const r = document.createRange();
    if (e.inputType === 'insertText' && e.data) {
      e.preventDefault();
      /* (a space typed there is a fixed one, as the browser makes it, or the line would hide it and put the next letter back in the mark) */
      /* (put in as the browser's own typing, after the mark, so Ctrl+Z takes it back; one place-holder, kept) */
      const nx = sup.nextSibling, tx = nx?.nodeType === 3 && (nx as Text).data.startsWith('\u200b') ? nx as Text : sup.parentNode!.insertBefore(document.createTextNode('\u200b'), sup.nextSibling);
      r.setStart(tx, 1); r.setEnd(tx, 1);
      sel.removeAllRanges(); sel.addRange(r);
      /* (an empty-looking mark holds the place; it is not kept when the text is saved: text/sanitize.ts) */
      document.execCommand('insertText', false, e.data.replace(/ /g, '\u00a0'));
      return;
    }
    r.setStartAfter(sup); r.collapse(true); sel.removeAllRanges(); sel.addRange(r);
  }, true);
  ed.addEventListener('keydown', e => {
    /* a picture clicked: Delete or Backspace takes it away (not text where the cursor last was) */
    if ((e.key === 'Delete' || e.key === 'Backspace') && picSel?.isConnected && ed.contains(picSel) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      const img = picSel; picSel = null; img.classList.remove('picsel');
      const r = document.createRange(); r.selectNode(img); const s0 = getSelection(); s0?.removeAllRanges(); s0?.addRange(r);
      document.execCommand('delete'); updateRibbon(); schedule(id); return;
    }
    /* a text box read from a Word file: Backspace at the start of the paragraph after it, or Delete at the end of the
       one before it, does not pull that paragraph into the box (nor the box's text out) */
    if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const s1 = getSelection();
      if (s1?.isCollapsed && s1.rangeCount) {
        const n = s1.anchorNode, blk = (n?.nodeType === 1 ? n as Element : n?.parentElement)?.closest('p,h1,h2,h3,h4,h5,h6,li,div[data-txbx]');
        const edge = (start: boolean) => { if (!blk) return false; const r = document.createRange(); r.selectNodeContents(blk); r.collapse(start); return s1.getRangeAt(0).compareBoundaryPoints(Range.START_TO_START, r) === 0; };
        const top = (el: Element | null | undefined) => { let x = el; while (x && x.parentElement && !x.parentElement.classList.contains('ork-frame') && x.parentElement.tagName !== 'TD' && x.parentElement !== ed) x = x.parentElement; return x; };
        const b = top(blk), boxNear = (el: Element | null | undefined) => !!el && el.tagName === 'DIV' && !!(el as HTMLElement).dataset.txbx;
        const inBox = !!blk?.closest('div[data-txbx]');
        /* (an emptied box: Backspace takes the box itself away) */
        const box = blk?.closest<HTMLElement>('div[data-txbx]');
        if (box && e.key === 'Backspace' && !(box.textContent ?? '').trim() && !box.querySelector('img,table')) { e.preventDefault(); const r = document.createRange(); r.selectNode(box); s1.removeAllRanges(); s1.addRange(r); document.execCommand('delete'); schedule(id); return; }
        if (b && ((e.key === 'Backspace' && edge(true) && (inBox ? b === blk?.closest('div[data-txbx]') && blk === b.firstElementChild : boxNear(b.previousElementSibling))) || (e.key === 'Delete' && edge(false) && (inBox ? blk === blk?.closest('div[data-txbx]')?.lastElementChild : boxNear(b.nextElementSibling))))) { e.preventDefault(); return; }
      }
    }
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      /* Tab stays in the text, as in Word: the next cell in a table, a list item a level in or out, else a tab */
      e.preventDefault();
      /* in a form field: the next field, or with Shift the one before */
      const n0 = getSelection()?.anchorNode, field = (n0?.nodeType === 1 ? n0 as Element : n0?.parentElement)?.closest<HTMLElement>('span[data-cc]');
      if (field && ed.contains(field)) {
        const all = [...ed.querySelectorAll<HTMLElement>('span[data-cc]')].filter(c => !c.contains(field) || c === field), to = all[all.indexOf(field) + (e.shiftKey ? -1 : 1)];
        if (to) { const r = document.createRange(); r.selectNodeContents(to); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); to.scrollIntoView({ block: 'nearest' }); return; }
      }
      if (W.tabInTable(e.shiftKey)) { schedule(id); return; }
      const at = getSelection()?.anchorNode, li = (at?.nodeType === 1 ? at as Element : at?.parentElement)?.closest('li');
      if (li && ed.contains(li)) { if (e.shiftKey) W.outdent(); else W.indent(); }
      else if (!e.shiftKey) document.execCommand('insertHTML', false, '<span style="white-space:pre">\t</span>');
      schedule(id); return;
    }
    /* a list, date or check box field the cursor is in: Enter (or Alt+Down, or Space on a check box) fills it in */
    const at = getSelection()?.anchorNode, cc = (at?.nodeType === 1 ? at as Element : at?.parentElement)?.closest<HTMLElement>('span[data-cc]');
    /* (not with Shift, Ctrl or Cmd; Enter and Space with the cursor just after the field type as usual) */
    const sel = getSelection(), atEnd = !!cc && !!sel?.isCollapsed && !!sel.rangeCount && (() => { const r = document.createRange(); r.selectNodeContents(cc!); r.collapse(false); return sel.getRangeAt(0).compareBoundaryPoints(Range.START_TO_START, r) >= 0; })();
    const plainKey = !e.shiftKey && !e.ctrlKey && !e.metaKey;
    if (cc && cc.dataset.cc !== 'text' && ed.contains(cc) && plainKey && ((e.altKey && e.key === 'ArrowDown') || (!e.altKey && !atEnd && (e.key === 'Enter' || (e.key === ' ' && cc.dataset.cc === 'check'))))) { e.preventDefault(); void fillField(cc); }
  });
  // move by the grip, width by the right edge
  const grip = box.querySelector<HTMLElement>('.grip')!, wgrip = box.querySelector<HTMLElement>('.wgrip')!;
  grip.addEventListener('pointerdown', e => dragItems(e, grip, id));
  wgrip.addEventListener('pointerdown', e => {
    if (!selMany.has(id)) selMany.clear();
    selBox = id; renderFrames(); updateRibbon();
    const f = page().frames.find(x => x.id === id); if (!f || f.lock) return;
    e.preventDefault(); wgrip.setPointerCapture(e.pointerId);
    const k = PT * state.zoom, sx = e.clientX, w = f.w, to = (m: PointerEvent) => Math.max(30, w + (m.clientX - sx) / k);
    const move = (m: PointerEvent) => { box.style.width = `${to(m)}px`; };
    const up = (m: PointerEvent) => {
      wgrip.removeEventListener('pointermove', move); wgrip.removeEventListener('pointerup', up);
      if (Math.abs(to(m) - w) < 1) return;
      change(q => { const x = q.frames.find(y => y.id === id); if (x) x.w = to(m); });
      requestAnimationFrame(() => measure(id));
    };
    wgrip.addEventListener('pointermove', move); wgrip.addEventListener('pointerup', up);
  });
}

/* a table of contents is made from the headings each time: words typed into it would be lost, so it is not typed in */
const lockToc = (ed: HTMLElement) => { ed.querySelectorAll<HTMLElement>('div[data-toc]').forEach(b => { b.contentEditable = 'false'; }); ed.querySelectorAll<HTMLElement>('span[data-xref]').forEach(s => { s.contentEditable = 'false'; }); };
/** The document's own text (a Write document's flowing text box), when the page is one. */
const docEditor = (): HTMLElement | null => { const f0 = state.activeDoc ? flowFrame(drawings.allPages(docId()).get(0)) : undefined; return f0 ? layer?.querySelector<HTMLElement>(`.ork-box[data-id="${CSS.escape(f0.id)}"] .ork-frame`) ?? null : null; };
/** On a phone: the document's headings in a sheet; a tap goes to one. */
async function phoneHeadings() {
  const N = await import('../office/write-nav'), { sheet } = await import('../mobile/shell'), ed = docEditor(), heads = ed ? N.headingsIn(ed) : [];
  if (!heads.length) { toast(t('This document has no headings yet.')); return; }
  sheet(t('Headings'), heads.map((h, i) => `<button class="mb-row press" data-h="${i}" style="padding-inline-start:${12 + (Number(h.tagName[1]) - 1) * 16}px"><span><b>${esc(N.headingWords(h))}</b></span></button>`).join(''), (s, close) => s.addEventListener('click', e => {
    const h = heads[Number((e.target as Element).closest<HTMLElement>('[data-h]')?.dataset.h ?? -1)]; if (!h) return;
    close(); N.goTo(h);
  }));
}
/** The navigation pane: shown for a document when asked for, its headings kept up to date. */
let navTimer = 0;
function paintNav() {
  const pane = root?.querySelector<HTMLElement>('.wnav'); if (!pane) return;
  void import('../office/write-nav').then(async N => {
    /* the references shown keep up with their headings (words as typed, pages as last laid out) */
    const ed = docEditor(), f0 = docMode() ? flowFrame(drawings.allPages(docId()).get(0)) : undefined;
    if (ed && f0 && ed.querySelector('span[data-xref], [data-hid]')) {
      const pages = (await import('../office/flow')).lastHeadingPages.get(f0.id);
      if (pages) N.notePages(pages);
      if (N.freshenRefs(ed)) ed.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const on = docMode() && N.navWanted();
    pane.hidden = !on;
    root.querySelector('[data-cmd="nav"]')?.setAttribute('aria-pressed', String(on));
    if (on) N.fillNav(pane, docEditor());
  });
}
/* the tracked-changes module, once loaded */
let T: typeof import('../office/track') | undefined;
/** Typing is saved to the drawing (one undo step) after a short pause, and when the box loses focus. */
function schedule(id: string) {
  clearTimeout(commitTimers.get(id));
  commitTimers.set(id, window.setTimeout(() => flush(id), 700));
}
let leavingBoxes = false;
function flush(id: string, at = shownFor) {
  clearTimeout(commitTimers.get(id)); commitTimers.delete(id);
  const ed = layer?.querySelector<HTMLElement>(`.ork-box[data-id="${CSS.escape(id)}"] .ork-frame`);
  if (!ed || !at) return;
  const { doc, page: n0 } = at, flowing = !!flowFrame(drawings.page(doc, 0));
  /* (a changed line of a PDF's own text is kept as wide as it grew, so it is saved on one line) */
  const w = flowing || !ed.isConnected || phone?.reflowed() ? 0 : growLine(ed, pageW);
  const f = drawings.page(doc, n0).frames.find(x => x.id === id);
  /* (a box already taken off the screen has no height to measure) */
  const html = firstNumbers(sanitizeHtml(ed.innerHTML, true)), h = ed.isConnected || !f ? pageHeight(ed, f) : f.h;
  ed.dataset.src = html;
  /* a master text: the same text on every slide that shows it (its box stays the master's) */
  if (f?.src && /^LY/.test(f.id)) {
    if (f.html === html) return;
    const src = f.src, n = controller.current(doc).pageCount;
    drawings.changeMany(doc, [...Array(n).keys()], q => { for (const x of q.frames) if (x.src === src) { x.html = html; x.mEdit = true; } });
    return;
  }
  /* (a document's body has no height of its own: its pages are laid out from the text, so its height alone is no
     change) */
  const base = shownAs.get(ed), same = !!f && (f.html === html || (base?.from === f.html && base.shown === html));
  if (!f || (same && (!!f.flow || Math.abs(f.h - h) < 0.5))) return;
  /* (a PowerPoint chart: changed only when what it holds changed, not because the text box was clicked into) */
  const chart = !!f.src?.startsWith('ppt/charts/') && sanitizeHtml(f.html, true) !== html;
  drawings.change(doc, n0, q => { const x = q.frames.find(y => y.id === id); if (x) { x.html = html; x.h = h; if (w && Math.abs(x.w - w) > 0.5) x.w = w; if (chart) x.mEdit = true; } });
}
function measure(id: string) {
  const ed = layer.querySelector<HTMLElement>(`.ork-box[data-id="${CSS.escape(id)}"] .ork-frame`);
  const f = page().frames.find(x => x.id === id);
  const h = ed ? pageHeight(ed, f) : 0;
  if (ed && f && Math.abs(f.h - h) > 0.5) change(q => { const x = q.frames.find(y => y.id === id); if (x) x.h = h; });
}

function newFrame(x: number, y: number, w: number, html = '<p data-style="normal" style="' + W.STYLES[0].css + '"><br></p>', instead?: string): string {
  const id = uid('TF:');
  change(q => { if (instead) q.frames = q.frames.filter(f => f.id !== instead); q.frames.push({ id, x, y, w, h: 20, html }); });
  requestAnimationFrame(() => {
    const ed = layer.querySelector<HTMLElement>(`.ork-box[data-id="${CSS.escape(id)}"] .ork-frame`);
    if (ed) { ed.focus({ preventScroll: true }); const r = document.createRange(); r.selectNodeContents(ed.querySelector('p, h1, td') ?? ed); r.collapse(true); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); }
  });
  return id;
}

// ---------------------------------------------------------------- the stage: drawing new boxes, picking PDF text
let drawingBox = false;
function wireStage() {
  const stage = $('.editpage', root)!;
  /* a click on a line of a PDF's own text changes it, as Learn says ("click any text to change it"), without Edit PDF
     text turned on first; a click that only lets a picked box go, or ends drawing a text box, does not (a slide's and a
     document's words are their own text boxes, typed into as they are) */
  let letGo = false;
  void import('../draw/own').then(O => O.takeOwnDrops(stage, dropOwn));
  stage.addEventListener('pointerdown', () => { letGo = drawingBox || !!(selBox || selMany.size); });
  stage.addEventListener('click', e => {
    const at = e.target as Element;
    if (letGo || e.button || drawingBox || pickText || reading || docMode() || slides() || at.closest('.ork-box, .ork-item, .picklayer')) return;
    const k = PT * state.zoom, r = stage.getBoundingClientRect(), x = (e.clientX - r.left) / k, y = (e.clientY - r.top) / k, pg = state.currentPage, doc = docId();
    void pageLines(baseKey || `${doc}#base`, pg).then(lines => {
      const l = lineAt(lines, x, y, page().covers);
      if (l && state.currentPage === pg && docId() === doc) void replaceLine(l, lines);
    }).catch(() => undefined);
  });
  /* a click on the slide or the grey round it (not on a box) lets the picked box go, and its tab with it */
  stage.addEventListener('pointerdown', e => { if (!drawingBox && !(e.target as Element).closest('.ork-box, .ork-item') && (selBox || selMany.size)) { selBox = null; selMany.clear(); layer.querySelectorAll('.picked').forEach(b => b.classList.remove('picked')); updateRibbon(); } });
  root.querySelector('.editstage')?.addEventListener('pb-menu', e => stageMenu(e.target as HTMLElement, (e as CustomEvent<Item[]>).detail));
  root.querySelector('.editstage')?.addEventListener('pointerdown', e => { if (!(e.target as Element).closest('.editpage') && (selBox || selMany.size)) { selBox = null; selMany.clear(); layer.querySelectorAll('.picked').forEach(b => b.classList.remove('picked')); updateRibbon(); } });
  stage.addEventListener('pointerdown', e => {
    if (!drawingBox || (e.target as Element).closest('.ork-box')) return;
    e.preventDefault();
    const k = PT * state.zoom, r = stage.getBoundingClientRect();
    const x0 = (e.clientX - r.left) / k, y0 = (e.clientY - r.top) / k;
    const ghost = document.createElement('div'); ghost.className = 'ghostbox'; layer.append(ghost);
    const move = (m: PointerEvent) => { const x1 = (m.clientX - r.left) / k, y1 = (m.clientY - r.top) / k; Object.assign(ghost.style, { left: `${Math.min(x0, x1)}px`, top: `${Math.min(y0, y1)}px`, width: `${Math.abs(x1 - x0)}px`, height: `${Math.abs(y1 - y0)}px` }); };
    const up = (m: PointerEvent) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); ghost.remove();
      const x1 = (m.clientX - r.left) / k, w = Math.abs(x1 - x0);
      drawingBox = false; setPressed('textbox', false);
      ribbonTab = 'textbox'; newFrame(Math.min(x0, x1), y0, w > 20 ? w : 220);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  });
  { const pane = root.querySelector<HTMLElement>('.wnav')!; void import('../office/write-nav').then(N => N.wireNav(pane, docEditor, () => (controller.list().find(d => d.id === docId())?.name ?? '').replace(/\.[^.]+$/, ''))); }
  layer.addEventListener('click', e => { if ((e.target as HTMLElement).closest?.('span[data-xref]')) void import('../office/write-nav').then(N => N.followRef(e.target)); });
  /* a form field clicked: a check box ticks, a list or a date asks for its value */
  layer.addEventListener('click', e => { const cc = (e.target as HTMLElement).closest?.('.ork-frame span[data-cc]') as HTMLElement | null; if (cc && cc.dataset.cc !== 'text') void fillField(cc); });
  /* a picture clicked in the text is the one the Picture tools work on */
  layer.addEventListener('pointerdown', e => {
    const img = (e.target as HTMLElement).closest?.('.ork-frame img') as HTMLImageElement | null;
    picSel?.classList.remove('picsel'); picSel = img; if (img) lastPic = null;
    img?.classList.add('picsel');
    updateRibbon();
  });
  root.querySelector('.drawnav')!.addEventListener('click', e => {
    const d = Number((e.target as HTMLElement).closest<HTMLElement>('[data-nav]')?.dataset.nav);
    if (!d) return;
    const n = controller.current(docId()).pageCount, next = state.currentPage + d;
    if (next < 0 || next >= n) return;
    for (const id of [...commitTimers.keys()]) flush(id);
    state.currentPage = next; selBox = null; selMany.clear(); void loadPage(); refresh('status');
  });
}


/** Shows the page's own text as clickable lines. */
async function showPickable() {
  const pl = $('.picklayer', root)!;
  const lines = await pageLines(baseKey || `${docId()}#base`, state.currentPage);
  /* (a page whose lines will be read by eye: the reader starts loading now, so a click reads at once) */
  void Promise.all([import('../text/indic-ocr'), import('../text/line-eye')]).then(async ([I, E]) => {
    /* (two languages at most: as many readers as are kept) */
    for (const lang of [...new Set((await E.linesForEye(lines)).values())].slice(0, 2)) I.warmReader(lang);
  });
  pl.innerHTML = lines.map((l, i) => `<button class="pickline" data-i="${i}" style="left:${l.x - 1}px;top:${l.y - 1}px;width:${l.w + 2}px;height:${l.h + 2}px" title="${esc(t('Click to change this text'))}"></button>`).join('');
  pl.hidden = false;
  pl.onclick = e => {
    const i = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i;
    if (i == null) return;
    pickText = false; setPressed('pdftext', false); pl.hidden = true;
    void replaceLine(lines[Number(i)], lines);
  };
}

/** Covers a line of the PDF's text and puts an editable copy on top in the closest font. */
let reading = false;
async function replaceLine(l: Line, all: Line[] = [l]) {
  if (reading) return;
  /* (one line at a time from the first moment: the second press of a double click made a second copy on top) */
  reading = true;
  try { await copyLine(l, all); } finally { reading = false; }
}
async function copyLine(l: Line, all: Line[]) {
  const fill = sampleBackground(l), pg = state.currentPage, doc = docId();
  /* text the PDF stores wrongly, that could not be mended (a Bangla page from Word, letters the file cannot name):
     the line is read by eye, as it shows */
  const lang = (await (await import('../text/line-eye')).linesForEye(all)).get(all.indexOf(l));
  if (lang) {
    toast(t('This PDF stores its text wrongly; reading the line as it shows…'));
    const read = await readLineByEye(l, lang, all).catch(() => '');
    /* (another page or document opened meanwhile: nothing is put on it) */
    if (state.currentPage !== pg || docId() !== doc) return;
    if (read) l = { ...l, text: read };
    else toast(t('The line could not be read; its text may come out wrong.'), 'bad');
  }
  const coverId = uid('CV:');
  const c = lineCopy(l, fill);
  change(q => q.covers.push({ ...c.cover, id: coverId }));
  const id = newFrame(c.frame.x, c.frame.y, c.frame.w, c.frame.html);
  toast(t('The line is now an editable copy. When saved, the old words are taken out of the page.'));
  void id;
}

/** A line of the page as shown, read by eye. */
async function readLineByEye(l: Line, lang: string, all: Line[]): Promise<string> {
  const E = await import('../text/line-eye'), img = await E.sharpPage(baseKey || `${docId()}#base`, state.currentPage);
  return img ? E.readLine(img, pageW, l, lang, all) : '';
}

function sampleBackground(l: Line): string {
  try {
    const img = $<HTMLImageElement>('.editpage img', root)!;
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0);
    const k = img.naturalWidth / pageW;
    const pts = [[l.x - 2, l.y - 2], [l.x + l.w + 2, l.y - 2], [l.x - 2, l.y + l.h + 2], [l.x + l.w + 2, l.y + l.h + 2]];
    const cols = pts.map(([x, y]) => [...g.getImageData(Math.max(0, Math.round(x * k)), Math.max(0, Math.round(y * k)), 1, 1).data.slice(0, 3)]);
    const avg = [0, 1, 2].map(i => Math.round(cols.reduce((a, v) => a + v[i], 0) / cols.length));
    return '#' + avg.map(v => v.toString(16).padStart(2, '0')).join('');
  } catch { return '#FFFFFF'; }
}

// ---------------------------------------------------------------- ribbon
/** The ribbon's tab on screen (Home, Insert, Layout, Review, Make; Table, Picture, Text box when one is in use). */
let ribbonTab = 'home', lastPic: HTMLImageElement | null = null;
function showTab(k: string) {
  /* (the tab asked for is kept: a table's tab comes back with the cursor in the table; Home is shown meanwhile) */
  ribbonTab = k;
  const tabs = [...root.querySelectorAll<HTMLButtonElement>('.wtab')], b = tabs.find(x => x.dataset.tab === k);
  if (!b || b.hidden) k = 'home';
  $('.wribbon', root)!.dataset.on = k;
  for (const x of tabs) { const on = x.dataset.tab === k; x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1; }
  root.querySelectorAll<HTMLElement>('.wribbon .rgroup[data-tabs]').forEach(g => g.classList.toggle('offtab', !(g.dataset.tabs ?? '').split(' ').includes(k)));
}
/** The tabs of what is in use (a table, a picture, a text box) shown while it is; a picture clicked opens its tab. */
function syncTabs() {
  const has = (g: string) => !$(`[data-g="${g}"]`, root)!.hidden;
  const ctx: Record<string, boolean> = { table: has('table'), picture: has('pic'), textbox: has('box') };
  root.querySelectorAll<HTMLButtonElement>('.wtab.ctxtab').forEach(x => { x.hidden = !ctx[x.dataset.tab!]; });
  /* (outside a document Review would hold only Replace, which Home has) */
  const rv = root.querySelector<HTMLButtonElement>('.wtab[data-tab="review"]'); if (rv) rv.hidden = !docMode();
  $('.wribbon', root)!.classList.toggle('deck', !docMode());
  /* (a picture in a table, clicked while the table's tools are shown: they stay) */
  if (picSel && picSel !== lastPic && !(ribbonTab === 'table' && ctx.table)) ribbonTab = 'picture';
  lastPic = picSel;
  showTab(ribbonTab);
}

/** The table the cursor is in as a chart, put under it: its first row the series' names, its first column the names
 *  along the bottom, the rest the numbers. The chart button changes it afterwards. */
async function makeChart() {
  W.saveSel(); W.restoreSel();
  const tb = W.currentCell()?.closest('table') as HTMLTableElement | null;
  if (!tb) { toast(t('Click in a table with numbers first.')); return; }
  const rows = [...tb.rows].map(r => [...r.cells].map(c => (c.textContent ?? '').trim()));
  const M = await import('../text/make'), spec = await M.rowsToChart(rows);
  if (!spec) { toast(t('The table needs a row of names and at least one row of numbers.')); return; }
  /* (on a slide: a box of its own beside the table's, so it does not run off the slide) */
  if (!docMode()) { const box = tb.closest<HTMLElement>('.ork-box'), f = page().frames.find(x => x.id === box?.dataset.id), w0 = Math.min(480, Math.round(pageW * 0.5)), to = f ? M.chartPlace({ ...f, h: Math.max(f.h, tb.closest<HTMLElement>('.ork-frame')?.offsetHeight ?? 0) }, pageW, pageH, w0) : null, w = to?.w ?? w0; const img = await M.chartImg(spec, w); newFrame(to?.x ?? Math.max(20, pageW - w - 20), to?.y ?? Math.max(20, pageH - w * 0.6 - 30), w, `<p style="margin:0">${img}</p>`); toast(t('Chart made from the table. Click it, then the chart button, to change it.')); return; }
  const img = await M.chartImg(spec, Math.min(Math.round(tb.offsetWidth || 400), 520));
  const r = document.createRange(); r.setStartAfter(tb); r.collapse(true); const sel = getSelection()!; sel.removeAllRanges(); sel.addRange(r);
  W.insertHtml(`<p data-style="normal" style="${W.STYLES[0].css}">${img}</p>`);
  after(); toast(t('Chart made from the table. Click it, then the chart button, to change it.'));
}

/** Make > Diagram: the selected part of the document, when some text is selected, or else the whole document, drawn
 *  as a diagram in Draw. */
async function makeDiagram() {
  const sel = getSelection(), frame = W.activeFrame();
  let part = '';
  if (sel && sel.rangeCount && !sel.isCollapsed && frame && frame.contains(sel.getRangeAt(0).commonAncestorContainer) && sel.toString().trim()) {
    const r = sel.getRangeAt(0), box = document.createElement('div');
    /* A selection inside one list, table or paragraph clones as bare items, rows or text: put them back in a copy of
     * their container so they read as a list, a table or a heading. */
    let holder: Node | null = r.commonAncestorContainer;
    while (holder && !(holder instanceof HTMLElement && /^(OL|UL|TABLE|P|H[1-6]|PRE)$/.test(holder.tagName))) {
      if (holder === frame) { holder = null; break; }
      holder = holder.parentNode;
    }
    const wrap = holder instanceof HTMLElement && holder !== frame ? holder.cloneNode(false) as HTMLElement : box;
    wrap.append(r.cloneContents()); if (wrap !== box) box.append(wrap); part = box.innerHTML;
  }
  flushEdits();
  const f0 = flowFrame(drawings.allPages(docId()).get(0));
  if (!f0 && !part) { toast(t('Nothing to draw: add headings, numbered steps, dates, or lines like "A sends to B".'), 'bad'); return; }
  const d0 = controller.list().find(x => x.id === docId()), nm = (d0 ? shownName(d0) : t('Document')).replace(/\.[^.]+$/, '');
  const { docTextFromHtml } = await import('../draw/fromdoc-html');
  await (await import('../draw/fromdoc-ui')).openDocDiagram(docTextFromHtml(part || f0!.html), nm);
}
/** A new deck from this document: a title slide from its first heading, then a slide for each heading with what is
 *  under it (lists, paragraphs, a table), in a fresh tab. The document stays as it is. */
async function makeDeck() {
  flushEdits();
  const f0 = flowFrame(drawings.allPages(docId()).get(0)); if (!f0) return;
  const size = { w: 960, h: 540 }, pages = (await import('../text/make')).deckFromHtml(f0.html, size);
  if (!pages.length) { toast(t('Give the document headings first: each heading becomes a slide.')); return; }
  const d0 = controller.list().find(x => x.id === docId()), name = `${(d0 ? shownName(d0) : t('Document')).replace(/\.[^.]+$/, '')} ${t('slides')}.pdf`;
  await (await import('../office/newfile')).newPresentation(pages, size, name);
  toast(tn(pages.length, 'A deck of {n} slide was made from the headings.', 'A deck of {n} slides was made from the headings.'));
}

function wireRibbon() {
  const rb = $('.wribbon', root)!;
  /* the tabs: a click, or the arrow keys, Home and End along them */
  const tl = $('.wtabs', root)!;
  tl.addEventListener('mousedown', e => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); });
  tl.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.wtab'); if (b) showTab(b.dataset.tab!); });
  tl.addEventListener('keydown', e => {
    const all = [...tl.querySelectorAll<HTMLButtonElement>('.wtab:not([hidden])')], at = all.findIndex(x => x.dataset.tab === ribbonTab), rtl = getComputedStyle(tl).direction === 'rtl';
    const to = ({ ArrowRight: at + (rtl ? -1 : 1), ArrowLeft: at + (rtl ? 1 : -1), Home: 0, End: all.length - 1 } as Record<string, number>)[e.key];
    if (to === undefined) return;
    e.preventDefault(); const b = all[(to + all.length) % all.length]; showTab(b.dataset.tab!); b.focus();
  });
  // ribbon buttons must not take focus from the text being formatted
  rb.addEventListener('mousedown', e => { if ((e.target as HTMLElement).closest('button')) e.preventDefault(); });
  rb.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b) return;
    if (b.dataset.pop) { openPop(b.dataset.pop, b); return; }
    if (b.dataset.ai) { void import('../ai/assistant').then(m => m.open(b.dataset.ai as never, after)); return; }
    if (b.dataset.style) { W.saveSel(); if (W.restoreSel()) { W.setStyle(b.dataset.style); after(); } else toast(t('Click into a text box first.')); return; }
    if (b.dataset.mode) { mode = b.dataset.mode as typeof mode; try { localStorage.setItem(MODE_KEY, mode); } catch { /* this session */ } updateRibbon(); return; }
    run(b.dataset.cmd!);
  });
  rb.addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.topt === 'repeat') { W.restoreSel(); W.repeatHeader(t.checked); after(); }
    else if (t.dataset.topt) { W.restoreSel(); W.tableOption(t.dataset.topt as 'header' | 'banded', t.checked); after(); }
  });
  rb.addEventListener('pointerdown', () => W.saveSel(), true);
}

/** The section ids from the document's start to the cursor's section ('' is the first section, which has none). */
function sectionChain(): string[] {
  const ed = docEditor(), sel = getSelection(), at = sel?.anchorNode;
  if (!ed) return [];
  let top: Node | null = at && ed.contains(at) ? at : null;
  while (top && top.parentNode !== ed) top = top.parentNode;
  const out: string[] = [];
  for (const el of ed.querySelectorAll<HTMLElement>(':scope > [data-sect][data-sid]')) {
    if (top && el !== top && !(el.compareDocumentPosition(top) & Node.DOCUMENT_POSITION_FOLLOWING)) break;
    if (!top) break;
    out.push(el.dataset.sid!);
  }
  return out;
}
/** The section the cursor is in: its margins, page numbers and own headers; or a new section started at the cursor. */
async function sectionForm() {
  const pages = drawings.allPages(docId()), f0 = flowFrame(pages.get(0));
  if (!f0) { toast(t('Sections belong to documents: start one with New, Document.')); return; }
  W.restoreSel();
  const chain = sectionChain(), sid = chain[chain.length - 1] ?? '', fl = f0.flow!;
  const own = sid ? fl.sects?.[sid] : undefined;
  /* the margins it has now: its own, else those of the sections before it */
  const M0: [number, number, number, number] = [fl.margin, fl.sides?.[0] ?? fl.margin, fl.sides?.[1] ?? fl.margin, fl.sides?.[2] ?? fl.margin];
  const mar = [...chain].reverse().map(id => fl.sects?.[id]?.margins).find(Boolean) ?? M0;
  const { PAGE_FMTS } = await import('../draw/model');
  const fmtName: Record<string, string> = { decimal: '1, 2, 3', lowerRoman: 'i, ii, iii', upperRoman: 'I, II, III', lowerLetter: 'a, b, c', upperLetter: 'A, B, C' };
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Section'), [
    { k: 'check', id: 'new', label: t('Start a new section at the cursor (on a new page)'), value: false },
    { k: 'number', id: 'l', label: t('Left margin'), value: mar[0], min: 0, max: 300, unit: 'pt' },
    { k: 'number', id: 't', label: t('Top margin'), value: mar[1], min: 0, max: 300, unit: 'pt' },
    { k: 'number', id: 'r', label: t('Right margin'), value: mar[2], min: 0, max: 300, unit: 'pt' },
    { k: 'number', id: 'b', label: t('Bottom margin'), value: mar[3], min: 0, max: 300, unit: 'pt' },
    { k: 'text', id: 'start', label: t('Page numbers start at (empty: they go on)'), value: String((sid ? own?.start : fl.pageStart) ?? ''), raw: true },
    { k: 'select', id: 'fmt', label: t('Page numbers as'), value: (sid ? own?.fmt : fl.pageFmt) ?? 'decimal', raw: true, options: PAGE_FMTS.map(k => [k, fmtName[k]] as [string, string]) },
    /* (the first section always has its own: this is for a later one, or the new one) */
    { k: 'check', id: 'own', label: t('Its own headers and footers (not those of the section before)'), value: !!own?.hf },
  ], t('Apply'), t('A section is a part of the document with its own margins, page numbers and headers, starting on a new page.'));
  if (!v) return;
  const start = String(v.start ?? '').trim();
  if (start && !/^\d{1,4}$/.test(start)) { toast(t('Type a whole number for where the page numbers start, or leave it empty.')); return; }
  const m: [number, number, number, number] = [Number(v.l), Number(v.t), Number(v.r), Number(v.b)];
  /* the margins leave room for the text (an inch each way at least); the first section's left one is at most 200 pt */
  const [pw, ph] = flowSize(fl);
  if (!m.every(Number.isFinite) || pw - m[0] - m[2] < 72 || ph - m[1] - m[3] < 72 || (!sid && !v.new && m[0] > 200)) { toast(t('These margins leave too little room for the text.'), 'bad'); return; }
  let target = sid;
  if (v.new) {
    /* back where the cursor was before the form opened; a section starts between paragraphs, not in a list or table */
    W.restoreSel();
    const at = getSelection()?.anchorNode, host = at && (at.nodeType === 1 ? at as Element : at.parentElement);
    if (host?.closest('li, td, th')) { toast(t('Put the cursor in a paragraph outside lists and tables to start a section there.')); return; }
    /* the new section's first paragraph carries its paper (that of the section it is cut from) and its id */
    const ed = docEditor(), prevMark = chain.length ? ed?.querySelector<HTMLElement>(`[data-sid="${CSS.escape(sid)}"]`)?.dataset.sect : undefined;
    const paper = prevMark ?? `${fl.paper ?? 'a4'}${fl.landscape ? '-land' : ''}`;
    target = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    W.insertHtml(`<p data-style="normal" data-break="1" data-sect="${paper}" data-sid="${target}" style="margin:0"><br></p>`);
  }
  drawings.change(docId(), 0, q => {
    const f = flowFrame(q); if (!f) return;
    const F = f.flow!;
    if (!target) {
      /* the first section: the document's own settings */
      F.margin = m[0]; F.sides = [m[1], m[2], m[3]]; f.x = m[0]; f.y = m[1]; f.w = flowSize(F)[0] - m[0] - m[2];
      if (start) F.pageStart = Number(start); else delete F.pageStart;
      if (v.fmt && v.fmt !== 'decimal') F.pageFmt = v.fmt as typeof F.pageFmt; else delete F.pageFmt;
      return;
    }
    const sects = F.sects ?? (F.sects = {}), sc = sects[target] ?? (sects[target] = {});
    sc.margins = m;
    if (start) sc.start = Number(start); else delete sc.start;
    if (v.fmt && v.fmt !== 'decimal') sc.fmt = v.fmt as typeof sc.fmt; else delete sc.fmt;
    /* its own headers start as a copy of those it went on with, to change from there */
    /* (or those it had, put away when the box was unticked) */
    if (v.own && !sc.hf && sc.hfOff) { sc.hf = sc.hfOff; delete sc.hfOff; }
    if (v.own && !sc.hf) { const from = [...chain].reverse().find(id => id !== target && F.sects?.[id]?.hf); sc.hf = structuredClone(from ? F.sects![from].hf! : F.hf ?? {}); }
    if (!v.own && sc.hf) { sc.hfOff = sc.hf; delete sc.hf; }
  });
  after();
}
function after() { const f = W.activeFrame(); const id = f?.closest<HTMLElement>('.ork-box')?.dataset.id; if (id) schedule(id); updateRibbon(); }

/** What the Review menu does (and the Review tab's own buttons): comments, notes, contents, cross-references, tracking. */
async function reviewAction(k: string) {
  const f0 = flowFrame(drawings.allPages(docId()).get(0));
  if (!f0) { toast(t('Tracked changes belong to documents: start one with New, Document.')); return; }
  const T = await import('../office/track');
  const ed = layer?.querySelector<HTMLElement>(`.ork-box[data-id="${CSS.escape(f0.id)}"] .ork-frame`), on = !!f0.flow!.track;
  if (k === 'comment') { W.restoreSel(); run('comments'); return; }
  if (k === 'notes') { W.restoreSel(); run('notes'); return; }
  if (k === 'xref') { const ed = docEditor(); if (!ed) return; void import('../office/write-nav').then(N => N.insertXref(ed, () => { W.restoreSel(); }, on).then(ok => { if (ok) after(); })); return; }
  if (k === 'toc') {
    // after the paragraph the cursor is in (the contents are filled in when the document is laid out)
    const fr = W.restoreSel() ?? W.activeFrame(), sel = getSelection();
    if (!fr || fr.closest<HTMLElement>('.ork-box')?.dataset.id !== f0.id || !sel?.rangeCount) { toast(t('Click in the text where the contents go.')); return; }
    const block = (sel.anchorNode?.nodeType === 1 ? sel.anchorNode as Element : sel.anchorNode?.parentElement)?.closest('p,h1,h2,h3,ul,ol,table,div[data-toc]');
      /* put in as typing would (after the paragraph the cursor is in), so Ctrl+Z takes it out */
      const html = `<div data-toc="1" contenteditable="false"><p>${esc(t('The table of contents is made when the document is saved.'))}</p></div>`;
      const at = document.createRange();
      if (block && fr.contains(block)) { at.setStartAfter(block); } else at.setStart(fr, 0);
      at.collapse(true); sel.removeAllRanges(); sel.addRange(at);
      document.execCommand('insertHTML', false, html);
      if (!fr.querySelector('[data-toc]')) { const box = document.createElement('div'); box.dataset.toc = '1'; box.contentEditable = 'false'; box.innerHTML = `<p>${esc(t('The table of contents is made when the document is saved.'))}</p>`; step(fr, () => { if (block && fr.contains(block)) block.after(box); else fr.prepend(box); }); }
    fr.dispatchEvent(new Event('input', { bubbles: true })); after();
    return;
  }
  if (k === 'track') { drawings.change(docId(), 0, q => { const f = flowFrame(q); if (f) f.flow!.track = !on || undefined; }); toast(on ? t('Edits are no longer tracked.') : t('Your edits are tracked now: typing shows as an insertion, deleting as a deletion.')); return; }
  if (!ed) { toast(t('Click in the text first.')); return; }
  W.restoreSel();
  const done = T.decide(ed, k.startsWith('accept'), k.endsWith('all'));
  /* (Ctrl+Z right after is for the text) */
  if (done && !W.activeFrame()) ed.focus({ preventScroll: true });
  toast(done ? tn(done, '{n} change decided.', '{n} changes decided.') : k.endsWith('all') ? t('There are no tracked changes in this document.') : t('There is no change at the cursor.'));
  after();
}

function run(cmd: string) {
  /* the tabs' own buttons: Insert's references, Review's actions, Make's */
  if (cmd === 'ins:chart') { W.saveSel(); void insertViz(); return; }
  if (/^ins:(eq|cite|bib|live)$/.test(cmd)) { W.saveSel(); applyPop('ccins', cmd.slice(4)); return; }
  if (cmd.startsWith('rv:')) { W.saveSel(); void reviewAction(cmd.slice(3)); return; }
  /* (words still being typed go into the page first, as for Save) */
  if (cmd.startsWith('tool:')) { flushEdits(); void import('../app/actions').then(a => a.runTool(cmd.slice(5))); return; }
  if (cmd === 'mk:table') { W.saveSel(); applyPop('table', 'fromtext'); return; }
  if (cmd === 'mk:chart') { void makeChart(); return; }
  if (cmd === 'mk:deck') { void makeDeck(); return; }
  if (cmd === 'mk:diagram') { void makeDiagram(); return; }
  if (cmd === 'mk:vnotes') { flushEdits(); const f0 = flowFrame(drawings.allPages(docId()).get(0)); if (!f0) return; const d0 = controller.list().find(x => x.id === docId()), nm = (d0 ? shownName(d0) : t('Document')).replace(/\.[^.]+$/, ''); void import('../vnotes/parse').then(P => import('../vnotes/studio').then(S => S.openVisualNotes({ text: P.notesFromHtml(f0.html, /^#\s/m.test(P.notesFromHtml(f0.html)) ? '' : nm), name: nm }))); return; }
  const textCmds: Record<string, () => unknown> = {
    bold: W.bold, italic: W.italic, underline: W.underline, strike: W.strike, sub: W.sub, sup: W.sup, clear: W.clearFormatting,
    grow: () => W.grow(1), shrink: () => W.grow(-1), bullets: W.bullets, numbering: W.numbering, indent: W.indent, outdent: W.outdent,
    left: () => W.align('left'), center: () => W.align('center'), right: () => W.align('right'), justify: () => W.align('justify'),
    rowAbove: () => W.insertRow('above'), rowBelow: () => W.insertRow('below'), colLeft: () => W.insertCol('left'), colRight: () => W.insertCol('right'),
    merge: () => { if (W.mergeCells() === false) toast(t('Select two or more cells to merge.')); }, distribute: W.distributeCols,
    splitcell: W.splitCell,
  };
  if (textCmds[cmd]) {
    if (!W.restoreSel() && !W.activeFrame()) { toast(t('Click into a text box first, or draw one with Text box.')); return; }
    textCmds[cmd](); after(); return;
  }
  if (cmd === 'textbox') { drawingBox = !drawingBox; setPressed('textbox', drawingBox); if (drawingBox) toast(t('Drag on the page to draw a text box, or click for a standard width.')); return; }
  if (cmd === 'picture') { void pickPicture(); return; }
  if (cmd === 'own') { void pickOwn(); return; }
  if (cmd === 'chart') { void insertChart(); return; }
  if (cmd === 'wordcount') {
    const fr = W.activeFrame() ?? root.querySelector<HTMLElement>('.ork-box .ork-frame');
    if (!fr) { toast(t('Click into the text first.')); return; }
    const n = wordCount(fr), loc = currentLang();
    /* a document's footnotes and endnotes count too, as in Word (not those whose mark is gone) */
    const own = flowFrame(drawings.allPages(docId()).get(0));
    if (own && fr.closest<HTMLElement>('.ork-box')?.dataset.id === own.id) for (const x of own.flow!.notes ?? []) {
      if (!fr.querySelector(`sup[data-fn="${CSS.escape(x.id)}"]`)) continue;
      const d = new DOMParser().parseFromString(`<body>${x.html}</body>`, 'text/html'), k = wordCount(d.body);
      n.words += k.words; n.chars += k.chars; n.paras += k.paras;
    }
    toast(`${tn(n.words, '{n} word', '{n} words', { n: n.words.toLocaleString(loc) })} · ${tn(n.chars, '{n} character', '{n} characters', { n: n.chars.toLocaleString(loc) })} · ${tn(n.paras, '{n} paragraph', '{n} paragraphs', { n: n.paras.toLocaleString(loc) })}`);
    return;
  }
  if (cmd === 'pagecolor') { const b = root.querySelector<HTMLElement>('[data-cmd="pagecolor"]')!; void import('../office/finish').then(m => m.addPageColor(b)); return; }
  if (cmd === 'mark') { const b = root.querySelector<HTMLElement>('[data-cmd="mark"]')!; void import('../office/finish').then(m => m.addMark(b)); return; }
  if (cmd === 'code') { void insertCode(); return; }
  if (cmd === 'fmtcode') { void formatBlock(); return; }
  if (cmd === 'pdftext') { pickText = !pickText; setPressed('pdftext', pickText); if (pickText) void showPickable(); else $('.picklayer', root)!.hidden = true; return; }
  if (cmd === 'undo' || cmd === 'redo') {
    /* while tracking, the steps tracked here are undone here (the browser's undo does not know them) */
    /* (with nothing left to undo in the text, the slide's own steps: a box moved, a background) */
    if (W.activeFrame() && ((T && T.undoTracked(layer, cmd === 'redo')) || undoStep(W.activeFrame(), cmd === 'redo') || (document.queryCommandEnabled(cmd) && document.execCommand(cmd)))) return;
    /* the boxes' own steps first; with none left, the document's (a slide added, a page turned), as Ctrl+Z did before */
    const id = docId();
    showStep(id, stepBack(id, cmd === 'redo'));
    return;
  }
  if (cmd === 'nav') { void import('../office/write-nav').then(N => { N.setNavWanted(!N.navWanted()); paintNav(); }); return; }
  if (cmd === 'blocks') {
    const b = root.querySelector<HTMLElement>('[data-cmd="blocks"]')!, ed = docEditor() ?? W.activeFrame();
    const sel = getSelection(), range = ed && sel?.rangeCount && !sel.isCollapsed && ed.contains(sel.getRangeAt(0).commonAncestorContainer) ? sel.getRangeAt(0).cloneRange() : null;
    W.saveSel();
    void Promise.all([import('../office/finish'), import('../office/write-nav')]).then(([F, N]) => F.menu(b, N.blockItems(!!range), k => {
      const doc = flowFrame(drawings.allPages(docId()).get(0)), inDoc = !!doc && ed?.closest<HTMLElement>('.ork-box')?.dataset.id === doc.id;
      if (k === 'keep') { void N.saveBlock(range, inDoc ? doc.flow!.notes : []); return; }
      if (k === 'remove') { void N.askRemoveBlock(); return; }
      const blk = N.readBlocks()[Number(k.slice(4))];
      if (!blk || !ed) { if (!ed) toast(t('Click in the text where the block goes.')); return; }
      W.restoreSel(); if (N.putBlock(ed, blk, inDoc ? ns => drawings.change(docId(), 0, q => { const f = flowFrame(q); if (f) f.flow!.notes = [...(f.flow!.notes ?? []), ...ns]; }) : undefined)) after();
    }));
    return;
  }
  if (cmd === 'review') {
    const b = root.querySelector<HTMLElement>('[data-cmd="review"]')!, f0 = flowFrame(drawings.allPages(docId()).get(0));
    if (!f0) { toast(t('Tracked changes belong to documents: start one with New, Document.')); return; }
    W.saveSel();
    void Promise.all([import('../office/finish'), import('../office/track')]).then(([F, T]) => {
      const ed = layer?.querySelector<HTMLElement>(`.ork-box[data-id="${CSS.escape(f0.id)}"] .ork-frame`);
      const on = !!f0.flow!.track, n = ed ? T.count(ed) : (f0.html.match(/<(ins|del)\b[^>]*data-rev/g) ?? []).length;
      const item = (k: string, label: string, hint: string) => `<button role="menuitem" data-k="${k}" class="logoitem"><span><b>${esc(label)}</b><span>${esc(hint)}</span></span></button>`;
      const nc = (f0.flow!.comments ?? []).filter(c => !c.parent).length;
      F.menu(b, [
        item('comment', t('Comments'), nc ? tn(nc, '{n} comment: reply, resolve or delete; select words to add one', '{n} comments: reply, resolve or delete; select words to add one') : t('Select words in the text first, then add a comment on them')),
        item('notes', t('Footnotes and endnotes'), t('Add one where the cursor is, or change the ones there are')),
        item('toc', t('Table of contents'), t('From the headings, with their page numbers; made again each time the document is saved')),
        item('xref', t('Cross-reference'), t('Points at a heading: shows its words or its page, kept up to date')),
        item('track', on ? t('Stop tracking my edits') : t('Track my edits'), on ? t('Edits go in as they are') : t('Typing shows as an insertion, deleting as a deletion')),
        ...(n ? [item('accept', t('Accept at the cursor'), t('Keeps what was put in, drops what was taken out')), item('reject', t('Reject at the cursor'), t('The other way round')),
          item('acceptall', t('Accept all'), tn(n, '{n} change', '{n} changes')), item('rejectall', t('Reject all'), tn(n, '{n} change', '{n} changes'))] : []),
      ].join(''), k => reviewAction(k));
    });
    return;
  }
  if (cmd === 'comments') {
    const f0 = flowFrame(drawings.allPages(docId()).get(0));
    if (!f0) { toast(t('Comments belong to documents: start one with New, Document.')); return; }
    const ed = W.activeFrame()?.closest<HTMLElement>('.ork-box')?.dataset.id === f0.id ? W.activeFrame()! : null;
    const sel = getSelection(), range = ed && sel?.rangeCount && !sel.isCollapsed && ed.contains(sel.getRangeAt(0).commonAncestorContainer) ? sel.getRangeAt(0).cloneRange() : null;
    void Promise.all([import('../office/hf-edit'), import('../office/track'), import('../office/docx-io')]).then(async ([H, T, D]) => {
      const got = await H.editComments(f0.flow!.comments ?? [], range?.toString().trim() ?? '', T.author());
      if (!got) return;
      const host = ed ?? layer?.querySelector<HTMLElement>(`.ork-box[data-id="${CSS.escape(f0.id)}"] .ork-frame`) ?? null;
      // a deleted comment's words are no longer marked
      if (host) for (const id of got.deleted) host.querySelectorAll<HTMLElement>(`span[data-c="${CSS.escape(id)}"]`).forEach(e => e.replaceWith(...e.childNodes));
      // a new comment marks the selected words, paragraph by paragraph
      if (got.added && range && host) {
        const blocks = [...host.querySelectorAll('p,h1,h2,h3,li,td,th')].filter(b => range.intersectsNode(b) && !b.querySelector('p,h1,h2,h3,li,td,th'));
        for (const b of blocks.length ? blocks : [host]) {
          const r = document.createRange(); r.selectNodeContents(b);
          if (b.contains(range.startContainer)) r.setStart(range.startContainer, range.startOffset);
          if (b.contains(range.endContainer)) r.setEnd(range.endContainer, range.endOffset);
          if (r.collapsed) continue;
          const span = document.createElement('span'); span.dataset.c = got.added.id; span.setAttribute('style', D.COMMENT_BG);
          span.append(r.extractContents()); r.insertNode(span);
        }
      }
      host?.dispatchEvent(new Event('input', { bubbles: true }));
      /* a deleted comment's replies go with it, and replies to them */
      const gone = new Set(got.deleted); for (let more = true; more;) { more = false; for (const c of got.comments) if (c.parent && gone.has(c.parent) && !gone.has(c.id)) { gone.add(c.id); more = true; } }
      const keep = got.comments.filter(c => !gone.has(c.id));
      drawings.change(docId(), 0, q => { const f = flowFrame(q); if (f) f.flow!.comments = [...keep, ...(got.added ? [got.added] : [])]; });
      after();
    });
    return;
  }
  if (cmd === 'notes') {
    const f0 = flowFrame(drawings.allPages(docId()).get(0));
    if (!f0) { toast(t('Footnotes belong to documents: start one with New, Document.')); return; }
    // the note's number goes where the cursor is in the document's text (not in a text box, not nowhere)
    if (W.activeFrame()?.closest<HTMLElement>('.ork-box')?.dataset.id !== f0.id) { toast(t('Click in the text where the note goes.')); return; }
    W.saveSel();
    void import('../office/hf-edit').then(async m => {
      const live = W.activeFrame()?.innerHTML ?? f0.html;
      const got = await m.editNotes(live, f0.flow!.notes ?? []);
      if (!got) return;
      drawings.change(docId(), 0, q => { const f = flowFrame(q); if (f) f.flow!.notes = [...got.notes, ...(got.added ? [got.added] : [])]; });
      // the new note's number goes where the cursor was; Write numbers it when the document is laid out
      // put in as an element (the editor's insertHTML can turn a <sup> into a styled span and drop its data)
      if (got.added && (W.restoreSel() || W.activeFrame())) {
        const sel = getSelection();
        if (sel?.rangeCount) {
          const r = sel.getRangeAt(0); r.collapse(false);
          const sup = document.createElement('sup'); sup.dataset.fn = got.added.id; sup.textContent = '*';
          r.insertNode(sup); r.setStartAfter(sup); r.collapse(true); sel.removeAllRanges(); sel.addRange(r);
          W.activeFrame()?.dispatchEvent(new Event('input', { bubbles: true }));
        }
        after();
      }
    });
    return;
  }
  if (cmd === 'hdrftr') {
    const f0 = flowFrame(drawings.allPages(docId()).get(0));
    if (!f0) { toast(t('Headers and footers belong to documents: start one with New, Document.')); return; }
    /* the headers of the section the cursor is in: its own, or those of the section before that it goes on with */
    const chain = sectionChain(), src = [...chain].reverse().find(id => f0.flow!.sects?.[id]?.hf) ?? '';
    void import('../office/hf-edit').then(async m => {
      const got = await m.editHeaders(src ? f0.flow!.sects![src].hf : f0.flow!.hf, !!f0.flow!.numbers);
      if (got === null) return;
      drawings.change(docId(), 0, q => {
        const f = flowFrame(q); if (!f) return;
        if (src) { const sc = f.flow!.sects?.[src]; if (sc) sc.hf = got.hf ?? {}; }
        else if (got.hf) f.flow!.hf = got.hf; else delete f.flow!.hf;
        f.flow!.numbers = got.numbers || undefined;
      });
      after();
    });
    return;
  }
  if (cmd === 'section') { void sectionForm(); return; }
  if (cmd === 'slidedup') { void duplicateSlide(); return; }
  if (cmd === 'slidehide') { change(q => { if (q.hidden) delete q.hidden; else q.hidden = true; }); toast(page().hidden ? t('This slide is left out when presenting, printing and saving as PDF.') : t('This slide is shown when presenting.')); updateRibbon(); return; }
  if (cmd === 'slidesec') { flushEdits(); void import('./slide-panes').then(P => P.sectionPane(paneHost(), sectionName)); return; }
  if (cmd === 'anim') { flushEdits(); void import('./slide-panes').then(P => P.animationPane(paneHost())); return; }
  if (cmd === 'group' || cmd === 'ungroup') {
    const ids = picked(); let ok = false;
    change(q => { ok = cmd === 'group' ? I.groupItems(q, ids) : I.ungroupItems(q, ids); });
    if (!ok) toast(cmd === 'group' ? t('Pick two or more items (Shift+click) to group them.') : t('What is picked is not in a group.')); else if (cmd === 'group') pickItem(ids[0]);
    return;
  }
  if (cmd === 'editmaster') {
    flushEdits(); masterEdit = masterOn() ? '' : docId(); renderFrames(); updateRibbon();
    toast(!masterOn() ? t('Back to editing the slides.') : page().frames.some(f => f.src && /^LY/.test(f.id)) ? t('Editing the slide master: its texts change on every slide.') : t('This slide shows no text from the master.'));
    return;
  }
  if (cmd === 'smarttext') { if (selBox && isSmart(selBox)) void smartForm(selBox); return; }
  if (cmd === 'chartedit') { void editChart(); return; }
  if (cmd === 'boxsize') { void boxSizeForm(); return; }
  if (cmd === 'selpane') { void import('./slide-panes').then(P => P.selectionPane(paneHost())); return; }
  if (cmd === 'picrotl' || cmd === 'picrotr' || cmd === 'picflip' || cmd === 'piccrop') { void picCommand(cmd); return; }
  if (cmd === 'pnum') { change(q => { const f = flowFrame(q); if (f) f.flow!.numbers = !f.flow!.numbers; }); return; }
  if (cmd === 'pbreak') { if (W.restoreSel() || W.activeFrame()) { W.insertHtml('<p data-break="1" style="break-before:page;margin:0"><br></p>'); after(); } else toast(t('Click in the text first.')); return; }
  if (cmd === 'lockbox' && selBox) { const id = selBox; change(q => { const f = q.frames.find(x => x.id === id); if (f) f.lock = !f.lock; }); return; }
  if (cmd === 'delbox' && selBox) { const id = selBox; selBox = null; change(q => { q.frames = q.frames.filter(f => f.id !== id || f.lock); }); return; }
  if (cmd === 'delitem' || cmd === 'dupitem') {
    const ids = new Set(I.withGroups(page(), picked())); if (!ids.size) return;
    let made: string[] = [], done = false; change(q => { if (cmd === 'dupitem') made = I.duplicateItems(q, ids); else done = I.removeItems(q, ids); });
    if (cmd === 'delitem' && !done) { toast(t('It is locked. Unlock it first.')); return; }
    selMany.clear(); selBox = made[0] ?? null; if (made.length > 1) made.forEach(i => selMany.add(i));
    renderFrames(); updateRibbon(); return;
  }
  if (cmd === 'print') { void import('../app/print').then(m => m.printActive()); return; }
  if (cmd === 'save') {
    // Save puts what is typed and drawn into the PDF, as Editable or Flatten says, then writes the file (Ctrl+S)
    flushEdits();
    void (async () => {
      /* (flattened there when that is chosen, as with Ctrl+S) */
      await (await import('../app/actions')).saveActive();
      void loadPage();
    })();
  }
  if (cmd === 'commit') {
    for (const id of [...commitTimers.keys()]) flush(id);
    void commitDrawings(docId(), mode).then(ok => { if (ok) void loadPage(); });
  }
}

function setPressed(cmd: string, on: boolean) { root.querySelector(`[data-cmd="${cmd}"]`)?.setAttribute('aria-pressed', String(on)); }

/** A style of the document's own: made from the paragraph the cursor is in (its look, under a name), or removed (its
 *  paragraphs keep how they look, as body text). */
async function ownStyleForm(make: boolean) {
  const f0 = flowFrame(drawings.allPages(docId()).get(0)); if (!f0) return;
  const { askForm } = await import('../app/form'), M = await import('../draw/model');
  const list = f0.flow!.styles ?? [];
  if (make) {
    const look = W.restoreSel() ? W.paragraphLook() : null;
    if (!look) { toast(t('Click into the text first.')); return; }
    const v = await askForm(t('New style'), [{ k: 'text', id: 'name', label: t('Name'), value: '', raw: true }], t('Make'), t('The paragraph the cursor is in gives the style its look. It goes into the style list, and Word shows it too.'));
    const name = String(v?.name ?? '').trim().replace(/[\u0000-\u001f<>]/g, '').slice(0, 60); if (!v) return;
    if (!name) { toast(t('Give the style a name.')); return; }
    if (list.some(x => x.name.toLowerCase() === name.toLowerCase()) || W.STYLES.some(x => W.styleName(x.label).toLowerCase() === name.toLowerCase())) { toast(t('There is a style with that name already.')); return; }
    const id = (name.replace(/[^A-Za-z0-9]/g, '') || 'Style').slice(0, 30) + Math.random().toString(36).slice(2, 6);
    const st = { id, name, css: M.styleCss(look) };
    W.restoreSel(); W.setOwnStyle(st.id, st.css);
    drawings.change(docId(), 0, q => { const f = flowFrame(q); if (f) f.flow!.styles = [...(f.flow!.styles ?? []), st]; });
    after();
    return;
  }
  const v = await askForm(t('Remove a style'), [{ k: 'select', id: 'id', label: t('Style'), value: list[0]?.id ?? '', raw: true, options: list.map(x => [x.id, x.name] as [string, string]) }], t('Remove'));
  if (!v) return;
  const ed = docEditor(); ed?.querySelectorAll<HTMLElement>(`[data-pstyle="${CSS.escape(String(v.id))}"]`).forEach(p => delete p.dataset.pstyle);
  drawings.change(docId(), 0, q => { const f = flowFrame(q); if (f) { f.flow!.styles = (f.flow!.styles ?? []).filter(x => x.id !== v.id); if (!f.flow!.styles.length) delete f.flow!.styles; } });
  ed?.dispatchEvent(new Event('input', { bubbles: true }));
  after();
}
/** A citation at the cursor, picked from the document's sources or Research's, with the page and the passage it
 *  rests on; written in the document's citation style (kept as a Word citation field, so Word knows it too). */
async function insertCitation() {
  const f0 = flowFrame(drawings.allPages(docId()).get(0));
  if (!f0) { toast(t('Citations belong to documents: start one with New, Document.')); return; }
  let near: DOMRect | null = null;
  if (W.restoreSel()) { const sel = getSelection(); near = sel?.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null; W.saveSel(); }
  const C = await import('../research/write-cite'), style = f0.flow!.citeStyle ?? 'apa';
  const got = await C.pickCitation(near, f0.flow!.sources ?? [], style);
  if (!got) { W.restoreSel(); return; }
  const list = f0.flow!.sources ?? [];
  if (!list.some(x => x.tag === got.source.tag)) {
    const { abstract: _a, keywords: _k, note: _n, lang: _l, ...keep } = got.source;
    drawings.change(docId(), 0, q => { const f = flowFrame(q); if (f) f.flow!.sources = [...(f.flow!.sources ?? []), keep]; });
  }
  if (!W.restoreSel()) { toast(t('Click into the text first.')); return; }
  const now = flowFrame(drawings.allPages(docId()).get(0))!.flow!.sources ?? [];
  /* a space after the citation, unless a space or a full stop, comma or bracket follows already */
  const r = getSelection()?.rangeCount ? getSelection()!.getRangeAt(0) : null, n = r?.endContainer;
  const next = n?.nodeType === 3 ? (n.textContent ?? '').charAt(r!.endOffset) : '';
  W.insertHtml(`${C.citationHtml([got.item], now, style, got.clip?.id)}${/^[\s.,;:!?)\]\u00a0]/.test(next) ? '' : '\u00a0'}`);
  const ed = docEditor(); if (ed) C.refreshCitations(ed, now, style);
  after();
}
/** The works cited, as a reference list at the cursor, in the document's style. It is written again whenever the
 *  style changes or a citation is added (Citation style, in the same menu). */
async function insertBibliography() {
  const f0 = flowFrame(drawings.allPages(docId()).get(0)), list = [...(f0?.flow?.sources ?? [])];
  if (!list.length) { toast(t('Cite a work first: Insert, Citation.')); return; }
  const C = await import('../research/write-cite'), ed = docEditor();
  if (!W.restoreSel()) { toast(t('Click into the text first.')); return; }
  W.insertHtml(C.bibliographyHtml(list, f0!.flow!.citeStyle ?? 'apa', ed ? C.citedOrder(ed) : [])); after();
}
/** The document's citation style: every citation and the reference list are written again in it. */
async function setCiteStyle(style: 'apa' | 'ieee' | 'mla' | 'chicago' | 'harvard') {
  const f0 = flowFrame(drawings.allPages(docId()).get(0)); if (!f0) return;
  drawings.change(docId(), 0, q => { const f = flowFrame(q); if (f) f.flow!.citeStyle = style; });
  const C = await import('../research/write-cite'), S = await import('../research/styles'), ed = docEditor();
  const n = ed ? C.refreshCitations(ed, f0.flow!.sources ?? [], style) : 0;
  ed?.dispatchEvent(new Event('input', { bubbles: true }));
  after();
  toast(tn(n, '{style}: {n} citation written again.', '{style}: {n} citations written again.', { style: S.STYLES.find(x => x.id === style)!.name }));
}
/** An equation at the cursor, typed as LaTeX (office/equation-dialog.ts): Word gets it as a real equation, and a
 *  numbered one sits on a line of its own with (1), (2)… beside it. Double-clicking an equation changes it. */
async function insertEquation(change?: HTMLElement) {
  const [{ equationDialog, numberEquations }, { EQ_STYLE }] = await Promise.all([import('../office/equation-dialog'), import('../office/docx-io')]);
  const line = change?.closest<HTMLElement>('[data-eqn]');
  const got = await equationDialog(change?.dataset.tex ?? '', !!line, EQ_STYLE);
  if (!got) { W.restoreSel(); return; }
  const ed = docEditor();
  if (change?.isConnected) {
    const tmp = document.createElement('template'); tmp.innerHTML = got.html;
    if (got.numbered && !line) { const p = document.createElement('p'); p.dataset.style = 'normal'; p.dataset.eqn = '1'; p.style.textAlign = 'center'; p.innerHTML = `${got.html}\u2003<span data-eqno="1">(0)</span>`; change.closest('p')?.after(p) ?? change.after(p); change.remove(); }
    else if (!got.numbered && line) { line.replaceWith(tmp.content); }
    else change.replaceWith(tmp.content);
  } else {
    if (!W.restoreSel()) { toast(t('Click into the text first.')); return; }
    W.insertHtml(got.numbered ? `<p data-style="normal" data-eqn="1" style="text-align:center">${got.html}\u2003<span data-eqno="1">(0)</span></p>` : `${got.html}\u200b`);
  }
  if (ed) { numberEquations(ed); ed.dispatchEvent(new Event('input', { bubbles: true })); }
  after();
}
/** A chart from Visualization Studio where the cursor is: live (kept up to date) when its data is in the project. */
async function insertViz() {
  const { openViz } = await import('../viz/studio');
  await openViz({ insert: { label: t('Insert'), run: async m => {
    if (!W.restoreSel()) throw new Error(t('Click into the text first.'));
    const [P, L] = await Promise.all([import('../project/project'), import('../project/live-text')]);
    const attr = m.ref ? L.liveAttr(m.ref) : null, fp = m.ref ? await P.liveFingerprint(m.ref) : null;
    W.insertHtml(attr ? L.liveChartHtml(attr, m.src, m.title, m.w, fp ?? undefined) : `<p data-style="normal" style="text-align:center"><img src="${m.src}" alt="${esc(m.title)}" style="width:${Math.round(m.w * 0.75)}pt;max-width:100%"></p>`);
    after();
  } } });
}
/** A value or a chart from a project workbook, put in where the cursor is and kept up to date (Research ▸ Compile). */
async function insertLive() {
  const [{ pickCells }, P, L] = await Promise.all([import('../project/pick-cells'), import('../project/project'), import('../project/live-text')]);
  const got = await pickCells(t('Live value or chart'), true);
  if (!got) { W.restoreSel(); return; }
  const v = await P.liveValueFor(got.ref);
  if (!v || (got.chart ? !v.src : v.text === undefined)) { toast(t('Those cells could not be read.'), 'bad'); W.restoreSel(); return; }
  if (!W.restoreSel()) { toast(t('Click into the text first.')); return; }
  const fp = got.chart ? await P.liveFingerprint(got.ref) : null;
  W.insertHtml(got.chart ? L.liveChartHtml(got.attr, v.src!, got.ref.chart?.title ?? '', got.ref.chart?.w ?? 480, fp ?? undefined) : `${L.liveValueHtml(got.attr, v.text ?? '')}\u200b`);
  after();
}
/** Double-click on an equation typed here: it opens to be changed. */
function onEqDblClick(e: MouseEvent) {
  const eq = (e.target as HTMLElement).closest?.<HTMLElement>('.ork-frame[contenteditable] span[data-eq][data-tex]');
  if (eq) { e.preventDefault(); void insertEquation(eq); }
}
/** A form field put in at the cursor (Word's content controls). */
async function insertField(kind: 'text' | 'drop' | 'date' | 'check') {
  const { CC_BG } = await import('../office/docx-io');
  const q = (v: string) => esc(v).replace(/"/g, '&quot;');
  let html = '';
  if (kind === 'text') html = `<span data-cc="text" style="${CC_BG}">${esc(t('Type here'))}</span>`;
  else if (kind === 'check') html = `<span data-cc="check" data-cc-on="0" style="${CC_BG}">\u2610</span>`;
  else if (kind === 'date') { const d = todayHere(); html = `<span data-cc="date" data-cc-on="${d}" data-cc-fmt="yyyy-MM-dd" style="${CC_BG}">${d}</span>`; }
  else {
    const { askForm } = await import('../app/form');
    const v = await askForm(t('List to choose from'), [{ k: 'text', id: 'items', label: t('Choices (separated by commas)'), value: '', raw: true }], t('Insert'));
    const items = String(v?.items ?? '').split(',').map(x => x.trim().replace(/\|/g, '/')).filter(Boolean).slice(0, 100);
    if (!v) return;
    if (!items.length) { toast(t('Type the choices, separated by commas.')); return; }
    html = `<span data-cc="drop" data-cc-items="${q(items.join('|'))}" style="${CC_BG}">${esc(items[0])}</span>`;
  }
  if (!W.restoreSel()) { toast(t('Click into the text first.')); return; }
  W.insertHtml(`${html}\u200b`); after();
}
/** A form field given its value: a check box ticked or not, a choice from its list, a date. */
async function fillField(cc: HTMLElement) {
  const done = () => { cc.closest('.ork-frame')?.dispatchEvent(new Event('input', { bubbles: true })); const id = cc.closest<HTMLElement>('.ork-box')?.dataset.id; if (id) schedule(id); };
  /* the field's words replaced as typing would (so Ctrl+Z takes them back and Track Changes records them); what the
     field holds is read from its words when saved */
  const put = (text: string) => {
    const box = cc.closest<HTMLElement>('.ork-frame'); box?.focus();
    /* inside the field's own words when it is one run of text (so the field itself stays), else all of it */
    const r = document.createRange(), only = cc.childNodes.length === 1 && cc.firstChild!.nodeType === 3 ? cc.firstChild as Text : null;
    if (only) { r.setStart(only, 0); r.setEnd(only, only.data.length); } else r.selectNodeContents(cc);
    const sel = getSelection()!; sel.removeAllRanges(); sel.addRange(r);
    /* while tracking changes: as typing is tracked (the browser sends no such event for a command) */
    const ev = new InputEvent('beforeinput', { inputType: 'insertText', data: text, bubbles: true, cancelable: true });
    if (cc.dispatchEvent(ev) && !document.execCommand('insertText', false, text)) cc.textContent = text;
    /* (a field the browser took apart: its words put back as the field) */
    if (!cc.isConnected) { const at = getSelection()?.rangeCount ? getSelection()!.getRangeAt(0) : null; if (at) { at.setStart(at.endContainer, Math.max(0, at.endOffset - text.length)); if (at.toString() === text) { at.deleteContents(); cc.textContent = text; at.insertNode(cc); } } }
    done();
  };
  const D = await import('../office/docx-io');
  if (cc.dataset.cc === 'check') { put(D.ticked(cc) ? '\u2610' : '\u2612'); return; }
  const { askForm } = await import('../app/form');
  if (cc.dataset.cc === 'drop') {
    const items = (cc.dataset.ccItems ?? '').split('|').filter(Boolean); if (!items.length) { toast(t('This list has no choices to pick from.')); return; }
    const v = await askForm(cc.dataset.ccTitle || t('Choose'), [{ k: 'select', id: 'v', label: t('Choice'), value: items.includes(cc.textContent ?? '') ? cc.textContent ?? '' : items[0], raw: true, options: items.map(x => [x, x] as [string, string]) }], t('Choose'));
    if (v) put(String(v.v));
    return;
  }
  if (cc.dataset.cc === 'date') {
    const { dateAs, dayOf } = await import('../office/docx-forms');
    const v = await askForm(cc.dataset.ccTitle || t('Date'), [{ k: 'text', id: 'd', label: t('Date (year-month-day)'), value: dayOf(D.fieldText(cc), cc.dataset.ccFmt ?? '') ?? cc.dataset.ccOn ?? todayHere(), raw: true }], t('Apply'));
    const d = String(v?.d ?? '').trim(); if (!v) return;
    const [yy, mm, dd] = d.split('-').map(Number), real = new Date(Date.UTC(yy, mm - 1, dd));
    if (!/^\d{4}-\d\d-\d\d$/.test(d) || real.getUTCFullYear() !== yy || real.getUTCMonth() !== mm - 1 || real.getUTCDate() !== dd) { toast(t('Type the date as year-month-day, such as 2026-03-31.')); return; }
    put(dateAs(d, cc.dataset.ccFmt ?? ''));
  }
}
/** Several items picked together (Shift+click; a group), for Align, Distribute, Order and Group. */
const selMany = new Set<string>();
/** The items the arranging tools work on: those picked together, else the one picked. */
const picked = () => (selMany.size > 1 ? [...selMany] : selBox ? [selBox] : []);
const slideSize = () => ({ w: pageW, h: pageH });
async function slideTool(kind: string, v: string) {
  /* (what was just typed is kept first) */
  flushEdits();
  const S = await import('../office/slide-tools');
  if (kind === 'slidebg') {
    const all = !!root.querySelector<HTMLInputElement>('.pop [data-bgall]')?.checked, n = controller.current(docId()).pageCount;
    const put = (q: DPage) => {
      q.covers = q.covers.filter(c => !c.id.startsWith('CV:bg'));
      /* (a picture background would lie over the colour; the saved file has the colour in its place) */
      if (v !== 'none') q.pics = q.pics.filter(p => !p.id.startsWith('LYbg'));
      /* (picked for this slide alone, it stays when the deck gets another design) */
      if (v !== 'none' && !all) q.ownBg = true; else delete q.ownBg;
      if (v !== 'none') { const z = slideSize(); q.covers.unshift({ id: `CV:bg${Math.random().toString(36).slice(2, 8)}`, x: 0, y: 0, w: z.w, h: z.h, fill: v }); }
    };
    if (all) drawings.changeMany(docId(), [...Array(n).keys()], put); else change(put);
    return;
  }
  if (kind === 'slidesize') { const z = v === 'custom' ? await customSize() : S.SLIDE_SIZES.find(x => x.id === v); if (z) await resizeDeck(z); return; }
  const ids = picked(); if (!ids.length) { toast(t('Pick something on the slide first.')); return; }
  if (kind === 'order') {
    let moved = false; change(q => { moved = I.orderItems(q, new Set(I.withGroups(q, ids)), v as 'front'); });
    if (!moved) toast(t('It is already there among items of its kind: text boxes are always in front of shapes, and shapes in front of pictures.'));
    return;
  }
  const z = slideSize(); let done = true;
  change(q => { done = I.arrange(q, ids, v as 'left', z); });
  if (!done) toast(t('Pick three or more items (Shift+click) to space them evenly.'));
}
const isSmart = (id: string | null) => !!page().frames.find(f => f.id === id)?.src?.startsWith('ppt/diagrams/');
/** The words of a SmartArt shape, a field for each of its paragraphs. */
async function smartForm(id: string) {
  const f = page().frames.find(x => x.id === id); if (!f) return;
  const { boxWords, setBoxWords } = await import('../office/smartart'), { askForm } = await import('../app/form'), words = boxWords(f.html);
  const v = await askForm(t('SmartArt text'), words.map((w, i) => ({ k: 'text' as const, id: `w${i}`, label: words.length > 1 ? t('Line {n}', { n: i + 1 }) : t('Text'), value: w, raw: true })), t('Apply'), t('PowerPoint fits the text to its shapes again when you change the diagram there.'));
  if (!v) return;
  const lines = words.map((_w, i) => String(v[`w${i}`] ?? '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 2000)); if (lines.every((l, i) => l === words[i])) return;
  change(q => { const x = q.frames.find(y => y.id === id); if (x) { x.html = setBoxWords(x.html, lines); x.mEdit = true; } });
}
/** A slide size typed in (PowerPoint takes 1 to 56 inches). */
async function customSize(): Promise<{ w: number; h: number } | null> {
  const { askForm } = await import('../app/form'), us = /^en-(US|CA)$/i.test(navigator.language), per = { cm: 72 / 2.54, in: 72, pt: 1 }, u0 = us ? 'in' : 'cm', z = slideSize();
  const v = await askForm(t('Slide size'), [
    { k: 'number', id: 'w', label: t('Width'), value: Math.round((z.w / per[u0]) * 100) / 100, min: 1, max: 4032, step: 0.01 },
    { k: 'number', id: 'h', label: t('Height'), value: Math.round((z.h / per[u0]) * 100) / 100, min: 1, max: 4032, step: 0.01 },
    { k: 'select', id: 'u', label: t('Unit'), value: u0, options: [['cm', t('Centimetres')], ['in', t('Inches')], ['pt', t('Points')]] },
  ], t('Apply'), t('What is on the slides is scaled to fit.'));
  if (!v) return null;
  const k = per[v.u as 'cm'] ?? 1, w = Number(v.w) * k, h = Number(v.h) * k;
  if (![w, h].every(n => n >= 71.9 && n <= 4032.1)) { toast(t('A slide can be 1 to 56 inches (2.54 to 142.24 cm) wide and high.'), 'bad'); return null; }
  return { w: Math.round(w * 100) / 100, h: Math.round(h * 100) / 100 };
}
/** The designs offered (loaded with the slide tools; empty until then). */
let themeList: import('../office/slide-tools').DeckTheme[] = [];
void import('../office/slide-tools').then(S => { themeList = S.THEMES; });
/** A design on every slide: its fonts and colours on the text, its background, kept with the deck for PowerPoint. */
async function applyDesign(name: string) {
  /* (what was just typed is kept first) */
  flushEdits();
  const S = await import('../office/slide-tools'), th = S.THEMES.find(x => x.name === name); if (!th) return;
  const id = docId(), n = controller.current(id).pageCount, z = slideSize();
  let kept = 0;
  drawings.changeMany(id, [...Array(n).keys()], (q, i) => {
    /* (text from the master or kept as PowerPoint wrote it is left as it is) */
    for (const f of q.frames) if (!/^(LY|KP)/.test(f.id)) f.html = S.themeHtml(f.html, th);
    I.themeItems(q, th);
    if (i === 0) q.theme = { ...q.theme, ...th };
    /* (a slide given a background of its own keeps it, as in PowerPoint) */
    if (q.ownBg) { kept++; return; }
    q.covers = q.covers.filter(c => !c.id.startsWith('CV:bg'));
    q.pics = q.pics.filter(p => !p.id.startsWith('LYbg'));
    q.covers.unshift({ id: `CV:bg${Math.random().toString(36).slice(2, 8)}`, x: 0, y: 0, w: z.w, h: z.h, fill: th.bg });
  });
  if (kept) toast(tn(kept, '{n} slide kept its own background. To change it too, choose Background ▸ No background colour, then the design again.', '{n} slides kept their own backgrounds. To change one too, choose Background ▸ No background colour, then the design again.'));
  layer.querySelectorAll<HTMLElement>('.ork-frame').forEach(e => delete e.dataset.src);
  refresh('doc');
}
/** The deck's footer: words and slide numbers at the foot of every slide. */
async function footerForm() {
  const id = docId(), n = controller.current(id).pageCount, has = [...Array(n).keys()].flatMap(i => drawings.page(id, i).frames.filter(f => f.id.startsWith('FT:')));
  /* (what the slides have now: the first slide, which keeps the setting, may have been taken out since) */
  const now = has.find(f => f.id.startsWith('FT:t')), words = now ? new DOMParser().parseFromString(now.html, 'text/html').body.textContent ?? '' : '';
  const was = deckTheme(id), d0 = has.find(f => f.id.startsWith('FT:d')), dText = d0 ? new DOMParser().parseFromString(d0.html, 'text/html').body.textContent ?? '' : '', auto = !!d0?.html.includes('data-field=');
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Footer and slide numbers'), [
    { k: 'text', id: 'text', label: t('Footer'), value: words, raw: true },
    { k: 'check', id: 'num', label: t('Slide numbers'), value: has.some(f => f.id.startsWith('FT:n')) },
    { k: 'select', id: 'date', label: t('Date'), value: !d0 ? '' : auto ? 'auto' : 'fixed', options: [['', t('No date')], ['auto', t('Today\'s date, kept up to date')], ['fixed', t('The date typed below')]] },
    { k: 'text', id: 'day', label: t('Date to show'), value: dText || new Date().toLocaleDateString(locale()), raw: true },
    { k: 'check', id: 'noTitle', label: t('Not on the title slide'), value: !!was?.noTitle },
    { k: 'check', id: 'noHidden', label: t('Not on hidden slides'), value: !!was?.noHidden },
  ], t('Apply to all slides'));
  if (!v) return;
  const S = await import('../office/slide-tools'), z = slideSize(), text = String(v.text ?? '').replace(/[\u0000-\u001f]/g, ' ').slice(0, 200);
  const clean = String(v.day ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 60), date = v.date === 'auto' ? 'auto' : v.date === 'fixed' ? clean : '';
  const pages = [...Array(n).keys()].map(i => drawings.page(id, i)), cover = (q: DPage) => q.frames.some(f => f.ph === 'ctrTitle'), first = pages.some(cover);
  /* (the title slides, or the first slide in a deck with none marked as one) */
  const off = (q: DPage, i: number) => (!!v.noTitle && (first ? cover(q) : i === 0)) || (!!v.noHidden && !!q.hidden);
  drawings.changeMany(id, [...Array(n).keys()], (q, i) => {
    q.frames = [...q.frames.filter(f => !f.id.startsWith('FT:')), ...(off(q, i) ? [] : S.footerFrames(text, !!v.num, i + 1, z, was?.text ?? (pageInk(q) === pageInk(emptyPage()) ? undefined : pageInk(q)), footDate(date)))];
    if (i === 0) q.theme = { ...(q.theme ?? was ?? { name: '', head: 'Noto Sans', body: 'Noto Sans', text: '#16181D', accent: '#1F5FD6', bg: '#FFFFFF' }), footer: text, numbers: !!v.num || undefined, date: date || undefined, noTitle: !!v.noTitle || undefined, noHidden: !!v.noHidden || undefined };
  });
  refresh('doc');
}
/** Every slide made another size, with what is on them scaled to fit and centred. */
async function resizeDeck(to: { w: number; h: number }) {
  const id = docId(), n = controller.current(id).pageCount;
  const from = slideSize();
  if (Math.abs(from.w - to.w) < 0.5 && Math.abs(from.h - to.h) < 0.5) return;
  /* (each slide from its own size: a deck can hold several) */
  const was = renderer.get(id)?.doc.pages.map(p => ({ w: p.size.width, h: p.size.height })) ?? [];
  const { PDFDocument } = await import('pdf-lib'), S = await import('../office/slide-tools');
  await controller.apply(id, {
    kind: 'resize-pages', label: t('Changed the slide size'),
    async run(bytes) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      /* (each page from the size it shows, as the drawings on it are below) */
      const { fitShownTo } = await import('../core/page-size');
      for (const pg of doc.getPages()) fitShownTo(pg, to.w, to.h);
      return doc.save();
    },
  });
  drawings.changeMany(id, [...Array(n).keys()], (q, i) => { const z = was[i] ?? from, k = Math.min(to.w / z.w, to.h / z.h); S.scalePage(q, k, (to.w - z.w * k) / 2, (to.h - z.h * k) / 2, to); });
  refresh('doc', 'status');
}
/** A copy of this slide after it, with its own text boxes and shapes. */
/** What a right-click adds on the page being edited: the table's rows and columns, a picked object, or the slide. */
function stageMenu(target: HTMLElement, out: Item[]) {
  const cell = target.closest<HTMLElement>('td, th'), item = target.closest<HTMLElement>('.ork-box, .ork-item'), typing = !!target.closest('[contenteditable="true"]');
  const add = (cmd: string, label: string, more: Partial<Item> = {}) => out.push({ label, ...more, run: () => run(cmd) });
  if (typing) {
    if (cell) {
      add('rowAbove', t('Insert row above'), { rule: true }); add('rowBelow', t('Insert row below')); add('colLeft', t('Insert column left')); add('colRight', t('Insert column right'));
      for (const [v, label] of [['row', t('Delete row')], ['col', t('Delete column')], ['table', t('Delete table')]] as const) out.push({ label, rule: v === 'row', run: () => applyPop('tdelete', v) });
    } else if (getSelection()?.toString()) { add('bold', t('Bold'), { rule: true, keys: 'Ctrl+B' }); add('italic', t('Italic'), { keys: 'Ctrl+I' }); add('underline', t('Underline'), { keys: 'Ctrl+U' }); }
    if (docMode()) { add('rv:comment', t('Add a comment'), { rule: true }); return; }
    const own = item?.dataset.id;
    if (own) for (const [cmd, label] of [['dupitem', t('Duplicate this box')], ['delitem', t('Delete this box')]] as const) out.push({ label, rule: cmd === 'dupitem', run: () => { (document.activeElement as HTMLElement | null)?.blur(); pickItem(own); run(cmd); } });
    return;
  }
  if (docMode()) return;
  const id = item?.dataset.id ?? item?.dataset.item;
  if (id) {
    if (selBox !== id && !selMany.has(id)) pickItem(id);
    add('dupitem', t('Make a copy'), { keys: 'Ctrl+D' });
    for (const [v, label] of [['front', t('Bring to front')], ['back', t('Send to back')]] as const) out.push({ label, rule: v === 'front', run: () => applyPop('order', v) });
    add('delitem', t('Delete'), { rule: true, keys: 'Delete' });
    return;
  }
  add('slidedup', t('Duplicate this slide')); add('slidehide', page().hidden ? t('Show this slide when presenting') : t('Hide this slide when presenting'));
  out.push({ label: t('Remove this slide…'), rule: true, run: async () => { state.selection = [state.currentPage]; await (await import('../app/actions')).runTool('remove-pages'); } });
}

async function duplicateSlide() {
  /* (what was just typed is kept first) */
  flushEdits();
  const id = docId(), at = state.currentPage + 1;
  const { PDFDocument } = await import('pdf-lib');
  await movePages(id, {
    kind: 'insert-blank', label: t('Duplicated the slide'),
    async run(bytes) {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      /* (its links open the file's own pages, not stray copies of them) */
      await (await import('../core/carry')).duplicatePages(doc, [state.currentPage], at);
      return doc.save();
    },
  }, pagesAfter(at), undefined, () => {
  /* the copy is made from the slide as it is after the move (its jumps to other slides already point where they go) */
  const src = structuredClone(drawings.page(id, at - 1));
  /* every item gets a new id (a background stays one), and builds point at the new ids */
  const ren = new Map<string, string>(), fresh = (old: string) => { const keep = /^(CV:bg|FT:[ntd]?|LYbg|LY|KP)/.exec(old)?.[0] ?? `${old.split(':')[0]}:`; const n = `${keep}${Math.random().toString(36).slice(2, 10)}`; ren.set(old, n); return n; };
  for (const k of ['frames', 'pics', 'covers', 'boxes', 'texts', 'ink', 'tables', 'notes'] as const) for (const it of src[k] as { id: string }[]) it.id = fresh(it.id);
  src.links = src.links.map(l => ({ ...l, id: fresh(l.id), a: ren.get(l.a) ?? l.a, b: ren.get(l.b) ?? l.b }));
  if (src.builds) src.builds = src.builds.map(b => ({ ...b, ids: b.ids.map(i => ren.get(i) ?? i), ...(b.out ? { out: b.out.map(i => ren.get(i) ?? i) } : {}) }));
  if (src.spids) src.spids = Object.fromEntries(Object.entries(src.spids).map(([k, v]) => [ren.get(k) ?? k, v]));
  if (src.groups) src.groups = src.groups.map(g => ({ ...g, items: g.items.map(i => ren.get(i) ?? i) }));
  /* (a copy of a PowerPoint slide stays one: saving copies the file's slide with its layout, charts and SmartArt) */
  delete src.section;
  /* (the copy has not been rehearsed) */
  delete src.secs;
  numberSlide(src, at);
  drawings.change(id, at, q => Object.assign(q, src));
  });
  state.currentPage = at;
  refresh('doc', 'status');
}
/** A section of the deck starting at this slide: its name (empty takes it away). */
async function sectionName() {
  /* (what was just typed is kept first) */
  flushEdits();
  const { askForm } = await import('../app/form');
  const v = await askForm(t('Section'), [{ k: 'text', id: 'name', label: t('Section name (empty: no section starts here)'), value: page().section ?? '', raw: true }], t('Apply'), t('Sections group the slides of a long deck; PowerPoint shows them in its slide list.'));
  if (!v) return;
  const name = (await import('./slide-panes')).cleanName(v.name);
  change(q => { if (name) q.section = name; else delete q.section; });
}
/** The picked item's place and size, typed exactly. */
async function boxSizeForm() {
  const f = I.itemsOf(page()).find(x => x.id === selBox); if (!f) { toast(t('Pick something on the slide first.')); return; }
  if (f.lock || f.fixed) { toast(t('This box is locked in place. Unlock it first.')); return; }
  const { askForm } = await import('../app/form'), r1 = (n: number) => Math.round(n * 10) / 10, sized = ['box', 'pic', 'cover'].includes(f.kind), wide = sized || f.kind === 'frame';
  const v = await askForm(t('Exact place and size'), [
    { k: 'number', id: 'x', label: t('From the left'), value: r1(f.x), unit: 'pt' },
    { k: 'number', id: 'y', label: t('From the top'), value: r1(f.y), unit: 'pt' },
    ...(wide ? [{ k: 'number' as const, id: 'w', label: t('Width'), value: r1(f.w), min: f.kind === 'frame' ? 10 : 1, max: 5000, unit: 'pt' }] : []),
    ...(sized ? [{ k: 'number' as const, id: 'h', label: t('Height'), value: r1(f.h), min: 1, max: 5000, unit: 'pt' }] : []),
  ], t('Apply'), f.kind === 'frame' ? t('The height follows the text in the box.') : undefined);
  if (!v) return;
  const x = Number(v.x), y = Number(v.y), w = wide ? Number(v.w) : undefined, h = sized ? Number(v.h) : undefined;
  if (![x, y, w ?? 1, h ?? 1].every(Number.isFinite)) return;
  change(q => I.placeItem(q, f.id, { x, y, w, h }));
  if (f.kind === 'frame') requestAnimationFrame(() => measure(f.id));
}
/** What the lists beside the slide work on. */
const paneHost = (): import('./slide-panes').PaneHost => ({ root, page, change, picked, pick: pickItem, hidden: hiddenBoxes, redraw: () => { renderFrames(); paintArt(); } });
/** Boxes hidden while working on the slide (the selection pane's eye): only out of view here, still saved and shown. */
const hiddenBoxes = new Set<string>();
/** The picture the Picture tools work on (the last one clicked in the text). */
let picSel: HTMLImageElement | null = null;
/** A picture changed: kept, and its text box saved. */
function picDone() {
  const id = picSel?.closest<HTMLElement>('.ork-box')?.dataset.id;
  picSel?.closest('.ork-frame')?.dispatchEvent(new Event('input', { bubbles: true }));
  if (id) schedule(id);
  updateRibbon();
}
async function picCommand(cmd: string) {
  const img = picSel; if (!img?.isConnected) { toast(t('Click a picture in the text first.')); return; }
  const P = await import('../text/picture');
  if (cmd === 'piccrop') {
    const { askForm } = await import('../app/form');
    const v = await askForm(t('Crop'), (['top', 'right', 'bottom', 'left'] as const).map(k => ({ k: 'number' as const, id: k, label: ({ top: t('From the top'), right: t('From the right'), bottom: t('From the bottom'), left: t('From the left') })[k], value: 0, min: 0, max: 90, unit: '%' })), t('Crop'), t('How much of each side to cut off. Ctrl+Z gives the picture back.'));
    if (!v) return;
    const ok = await P.changePicture(img, { crop: [Number(v.top) / 100, Number(v.right) / 100, Number(v.bottom) / 100, Number(v.left) / 100] });
    if (!ok) { toast(t('That much cannot be cut off: something of the picture has to stay.'), 'bad'); return; }
  } else {
    const ok = await P.changePicture(img, cmd === 'picflip' ? { flip: 'h' } : { rotate: cmd === 'picrotl' ? -90 : 90 });
    if (!ok) { toast(t('That picture could not be read.'), 'bad'); return; }
  }
  picDone();
}
function updateRibbon() {
  if (!root?.isConnected) return;
  /* a moment after the last change (selection moves come many at a time while typing) */
  if (!root.querySelector<HTMLElement>('.wnav')?.hidden || docMode()) { window.clearTimeout(navTimer); navTimer = window.setTimeout(paintNav, 150); }
  const f = W.currentFormat();
  const set = (k: string, v: boolean) => root.querySelectorAll(`[data-state="${k}"]`).forEach(b => b.setAttribute('aria-pressed', String(v)));
  if (f) {
    (['bold', 'italic', 'underline', 'strike', 'sub', 'sup', 'ul', 'ol'] as const).forEach(k => set(k, !!f[k]));
    /* (only when it changed: putting the same text in again, on every key, ends the browser's typing step, so Ctrl+Z
       would take back one letter at a time) */
    const show = (k: string, v: string) => { const el = root.querySelector(`[data-v="${k}"]`)!; if (el.textContent !== v) el.textContent = v; };
    show('family', f.family); show('size', String(f.size));
    root.querySelectorAll<HTMLElement>('[data-align]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.align === (f.align === 'start' ? 'left' : f.align))));
    root.querySelectorAll<HTMLElement>('.sty').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.style === f.style)));
  }
  const inTable = !!f?.inTable;
  $('[data-g="table"]', root)!.hidden = !inTable;
  if (inTable) {
    const t = W.currentCell()?.closest('table') as HTMLTableElement | null;
    root.querySelectorAll<HTMLInputElement>('[data-topt]').forEach(c => (c.checked = c.dataset.topt === 'repeat' ? !!Number(t?.dataset.repeat) : t?.dataset[c.dataset.topt as 'header' | 'banded'] !== '0'));
  }
  const box = selBox ? page().frames.find(x => x.id === selBox && !x.flow) : null;
  $('[data-g="box"]', root)!.hidden = !box;
  $('[data-cmd="smarttext"]', root)!.hidden = !box || !isSmart(box.id);
  /* (a deck: slides opened or made as slides; a PDF has its pages, not slides) */
  const deck = isDeck();
  $('[data-g="slide"]', root)!.hidden = !deck;
  $('[data-g="insert"] [data-pop="newslide"]', root)!.hidden = !deck;
  $('[data-g="arrange"]', root)!.hidden = !deck;
  if (deck) { set('hidden', !!page().hidden); set('master', masterOn()); }
  if (picSel && !picSel.isConnected) picSel = null;
  $('[data-g="pic"]', root)!.hidden = !picSel;
  $('[data-cmd="chartedit"]', root)!.hidden = !picSel?.dataset.chart;
  if (deck || docMode()) { const f0 = docMode() ? flowFrame(page()) : undefined; set('track', !!f0?.flow?.track); }
  syncTabs();
  const fl = docMode() ? flowFrame(page()) : undefined;
  $('[data-g="page"]', root)!.hidden = !fl;
  set('lock', !!box?.lock);
  root.querySelectorAll<HTMLElement>('[data-mode]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.mode === mode)));
}

// ---------------------------------------------------------------- popovers (font list, colours, tables…)
/** Stops the font list drawing names in their fonts (when the panel is replaced by another). */
let stopFonts = () => {};
let popOff = () => {};
function openPop(kind: string, anchor: HTMLElement) {
  W.saveSel();
  const pop = $('.pop', root)!;
  const r = anchor.getBoundingClientRect(), host = root.getBoundingClientRect();
  Object.assign(pop.style, { left: `${Math.max(4, Math.min(r.left - host.left, host.width - 300))}px`, top: `${r.bottom - host.top + 4}px` });
  pop.dataset.kind = kind;
  stopFonts(); stopFonts = () => {};
  pop.innerHTML = popHtml(kind);
  pop.hidden = false;
  /* (no room under the button, as on a phone, where the tools are along the bottom: above it) */
  { const h = pop.offsetHeight, low = Math.min(innerHeight, host.bottom); if (r.bottom + 4 + h > low && r.top - 4 - h >= 0) pop.style.top = `${r.top - host.top - h - 4}px`; else if (r.bottom + 4 + h > low && r.top > low / 2) pop.style.top = `${Math.max(0, low - host.top - h - 8)}px`; }
  if (kind === 'family') stopFonts = showFontsWhenSeen(pop);
  const close = (ev: Event) => { if (!pop.contains(ev.target as Node) && ev.target !== anchor) { pop.hidden = true; removeEventListener('pointerdown', close, true); } };
  // Escape closes any of these panels and gives the keyboard back to the button that opened it
  /* (one panel at a time: the last one's listeners go) */
  popOff(); popOff = () => { removeEventListener('keydown', esc, true); removeEventListener('pointerdown', close, true); };
  const esc = (ev: KeyboardEvent) => { if (pop.hidden) { removeEventListener('keydown', esc, true); return; } if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); pop.hidden = true; removeEventListener('keydown', esc, true); removeEventListener('pointerdown', close, true); anchor.focus(); } };
  addEventListener('keydown', esc, true); addEventListener('pointerdown', close, true);
  // the table-size grid works from the keyboard too: arrows choose rows and columns, Enter inserts
  if (kind === 'table') {
    let r = 0, c = 0;
    const cells = () => pop.querySelectorAll<HTMLElement>('.tg i');
    const mark = () => { cells().forEach(x => x.classList.toggle('on', Number(x.dataset.r) <= r && Number(x.dataset.c) <= c)); pop.querySelector('.tglabel')!.textContent = t('{cols} × {rows} table', { cols: c + 1, rows: r + 1 }); };
    pop.tabIndex = -1; pop.setAttribute('aria-label', t('Table size: arrow keys choose, Enter inserts')); pop.focus(); mark();
    pop.onkeydown = e => {
      const max = (k: 'r' | 'c') => Math.max(...[...cells()].map(x => Number(x.dataset[k])));
      if (e.key === 'ArrowDown') r = Math.min(max('r'), r + 1); else if (e.key === 'ArrowUp') r = Math.max(0, r - 1);
      else if (e.key === 'ArrowRight') c = Math.min(max('c'), c + 1); else if (e.key === 'ArrowLeft') c = Math.max(0, c - 1);
      else if (e.key === 'Enter') { e.preventDefault(); pop.querySelector<HTMLElement>(`[data-r="${r}"][data-c="${c}"]`)?.click(); return; }
      else return;
      e.preventDefault(); mark();
    };
  }
  // the Save as menu takes the keyboard: its first choice has focus, arrow keys move (WEBSPACES-4)
  else if (kind === 'saveas') {
    const items = () => [...pop.querySelectorAll<HTMLElement>('.pitem')];
    pop.setAttribute('role', 'menu'); items().forEach(x => x.setAttribute('role', 'menuitem'));
    items()[0]?.focus();
    pop.onkeydown = e => {
      const l = items(), at = l.indexOf(document.activeElement as HTMLElement);
      const go = e.key === 'ArrowDown' ? at + 1 : e.key === 'ArrowUp' ? at - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? l.length - 1 : null;
      if (go === null || !l.length) return;
      e.preventDefault(); l[(go + l.length) % l.length].focus();
    };
  } else { pop.onkeydown = null; pop.removeAttribute('role'); }
  pop.onmousedown = e => { if (!(e.target as HTMLElement).matches('input')) e.preventDefault(); };
  pop.onclick = e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-v]');
    if (!b) return;
    pop.hidden = true; removeEventListener('pointerdown', close, true);
    applyPop(kind, b.dataset.v!);
  };
  if (kind === 'family') {
    const input = pop.querySelector<HTMLInputElement>('input')!;
    input.focus();
    input.oninput = () => { const q = input.value.toLowerCase(); pop.querySelectorAll<HTMLElement>('[data-v]').forEach(i => (i.hidden = !i.dataset.v!.toLowerCase().includes(q))); };
    input.onkeydown = e => { if (e.key === 'Enter') { const first = [...pop.querySelectorAll<HTMLElement>('[data-v]')].find(i => !i.hidden); if (first) first.click(); } if (e.key === 'Escape') pop.hidden = true; };
  }
  if (kind === 'size') {
    const input = pop.querySelector<HTMLInputElement>('input')!;
    input.focus(); input.select();
    input.onkeydown = e => { if (e.key === 'Enter') { const v = parseFloat(input.value); if (v >= 1 && v <= 1638) { pop.hidden = true; applyPop('size', String(v)); } } };
  }
  if (kind === 'replace') {
    const find = pop.querySelector<HTMLInputElement>('[data-r="find"]')!;
    find.value = getSelection()?.toString().slice(0, 200) ?? ''; find.focus(); find.select();
    pop.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); pop.querySelector<HTMLElement>('[data-v="all"]')!.click(); } if (e.key === 'Escape') pop.hidden = true; };
  }
  if (kind === 'table') {
    const cells = pop.querySelectorAll<HTMLElement>('.tg i'), label = pop.querySelector('.tglabel')!;
    pop.querySelector('.tg')!.addEventListener('pointerover', e => {
      const c = (e.target as HTMLElement).closest<HTMLElement>('i'); if (!c) return;
      const rr = Number(c.dataset.r), cc = Number(c.dataset.c);
      cells.forEach(x => x.classList.toggle('on', Number(x.dataset.r) <= rr && Number(x.dataset.c) <= cc));
      label.textContent = t('{cols} × {rows} table', { cols: cc + 1, rows: rr + 1 });
    });
  }
  if (kind === 'fontmore' || kind === 'color' || kind === 'shade' || kind === 'boxfill' || kind === 'boxline') {
    pop.querySelector<HTMLInputElement>('input[type="color"]')?.addEventListener('change', e => { pop.hidden = true; applyPop(kind, (e.target as HTMLInputElement).value); });
    pop.querySelector<HTMLInputElement>('input[type="number"]')?.addEventListener('change', e => { pop.hidden = true; applyPop('spacingpt', (e.target as HTMLInputElement).value); });
    pop.querySelector<HTMLInputElement>('input[data-caps]')?.addEventListener('change', e => { pop.hidden = true; applyPop('caps', String((e.target as HTMLInputElement).checked)); });
  }
}

function popHtml(kind: string): string {
  const swatches = (list: string[], none?: string) => `${none ? `<button class="pitem" data-v="">${none}</button>` : ''}<div class="swgrid">${list.map(c => `<button class="sw" data-v="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>`;
  switch (kind) {
    case 'family': return fontListHtml(knownFamilies(), recentFonts);
    case 'size': return `<input class="psearch" value="${W.currentFormat()?.size ?? 11}" inputmode="decimal" aria-label="${esc(t('Font size'))}"><div class="plist">${W.SIZES.map(s => `<button class="pitem" data-v="${s}">${s}</button>`).join('')}</div>`;
    case 'color': return `<button class="pitem" data-v="#16181D">${esc(t('Automatic'))}</button>${swatches(WORD_COLORS)}<label class="pitem">${esc(t('More colours'))} <input type="color"></label>`;
    case 'hilite': return swatches(HIGHLIGHTS, esc(t('No colour')));
    case 'shade': return `${swatches(['#FFFFFF', '#F2F2F2', '#D9D9D9', '#DEEAF6', '#E2EFD9', '#FFF2CC', '#FBE4D5', '#EDEDED', '#BDD7EE', '#C5E0B3'], esc(t('No shading')))}<label class="pitem">${esc(t('More colours'))} <input type="color"></label>`;
    case 'boxfill': return `${swatches(['#FFFFFF', '#FFF4C2', '#DEEAF6', '#E2EFD9', '#FBE4D5', '#F2F2F2'], esc(t('No fill')))}<label class="pitem">${esc(t('More colours'))} <input type="color"></label>`;
    case 'boxline': return `${swatches(['#16181D', '#5B6270', '#4472C4', '#E5484D', '#1E8E5A'], esc(t('No outline')))}<label class="pitem">${esc(t('More colours'))} <input type="color"></label>`;
    case 'fontmore': return `<label class="pitem">${esc(t('Character spacing (pt)'))} <input type="number" step="0.5" min="-5" max="20" value="0"></label><label class="pitem"><input type="checkbox" data-caps> ${esc(t('All caps'))}</label><p class="hint">${esc(t('Fonts without a bold or italic face are made bold or slanted the way Word does it.'))}</p>`;
    case 'spacing': return `${['1.0', '1.15', '1.5', '2.0', '2.5', '3.0'].map(v => `<button class="pitem" data-v="ls:${v}">${v}</button>`).join('')}<hr><button class="pitem" data-v="before:12">${esc(t('Add space before paragraph'))}</button><button class="pitem" data-v="before:0">${esc(t('Remove space before paragraph'))}</button><button class="pitem" data-v="after:8">${esc(t('Add space after paragraph'))}</button><button class="pitem" data-v="after:0">${esc(t('Remove space after paragraph'))}</button>`;
    case 'numfmt': return [['decimal', '1. 2. 3.'], ['lower-alpha', 'a. b. c.'], ['upper-alpha', 'A. B. C.'], ['lower-roman', 'i. ii. iii.'], ['upper-roman', 'I. II. III.'], ['disc', t('•  bullets')], ['circle', t('◦  hollow bullets')], ['square', t('▪  square bullets')]].map(([v, l]) => `<button class="pitem" data-v="${v}">${esc(l)}</button>`).join('');
    case 'styles': {
      /* the built-in styles, the document's own (made here or from its Word file), then making and removing them */
      const own = docMode() ? flowFrame(drawings.allPages(docId()).get(0))?.flow?.styles ?? [] : [];
      return W.STYLES.map(s => `<button class="pitem" data-v="${s.id}"><span style="${s.preview}">${W.styleName(s.label)}</span></button>`).join('')
        + (own.length ? `<hr>${own.map(s => `<button class="pitem" data-v="own:${esc(s.id)}"><span style="${esc(s.css.replace(/font-size:[^;]+;?/, ''))}">${esc(s.name)}</span></button>`).join('')}` : '')
        + (docMode() ? `<hr><button class="pitem" data-v="newstyle">${esc(t('New style from this paragraph…'))}</button>${own.length ? `<button class="pitem" data-v="delstyle">${esc(t('Remove a style…'))}</button>` : ''}` : '');
    }
    case 'tstyles': return W.TABLE_STYLES.map(s => `<button class="pitem tsty" data-v="${s.id}"><i style="border-color:${s.border || '#D5DAE1'};${s.header ? `border-top:6px solid ${s.header.bg}` : ''};${s.band ? `background:repeating-linear-gradient(#fff 0 5px, ${s.band} 5px 10px)` : ''}"></i>${W.styleName(s.label)}</button>`).join('');
    case 'paper': return `<button class="pitem" data-v="a4">A4 (210 × 297 mm)</button><button class="pitem" data-v="letter">${esc(t('Letter (8.5 × 11 in)'))}</button>`;
    case 'margins': return `<button class="pitem" data-v="72">${esc(t('Normal (2.5 cm)'))}</button><button class="pitem" data-v="36">${esc(t('Narrow (1.27 cm)'))}</button><button class="pitem" data-v="54">${esc(t('Moderate (1.9 cm)'))}</button><button class="pitem" data-v="108">${esc(t('Wide (3.8 cm)'))}</button>`;
    case 'spelling': { const sp = page().spell, fl = flowFrame(page())?.flow ?? (sp === 'off' ? { spell: false, lang: undefined } : { spell: undefined, lang: sp }); const langs: [string, string][] = [['en', 'English'], ['fr', 'Français'], ['es', 'Español'], ['ar', 'العربية'], ['bn', 'বাংলা'], ['de', 'Deutsch'], ['pt', 'Português'], ['it', 'Italiano']];
      return `<button class="pitem" data-v="off" aria-pressed="${fl?.spell === false}">${esc(t('Do not check spelling'))}</button>${langs.map(([k, l]) => `<button class="pitem" data-v="${k}" aria-pressed="${fl?.spell !== false && (fl?.lang ?? currentLang()) === k}">${esc(l)}</button>`).join('')}`; }
    case 'replace': return `<div class="tglabel">${esc(t('Find and replace'))}</div><div class="repl"><input data-r="find" placeholder="${esc(t('Find'))}" aria-label="${esc(t('Find'))}"><input data-r="with" placeholder="${esc(t('Replace with'))}" aria-label="${esc(t('Replace with'))}"><label class="chk"><input type="checkbox" data-r="case"> ${esc(t('Match case'))}</label><label class="chk"><input type="checkbox" data-r="whole"> ${esc(t('Whole words only'))}</label><label class="chk" title="${esc(t('? stands for any one character, * for any run of them'))}"><input type="checkbox" data-r="wild"> ${esc(t('Use wildcards'))}</label><button class="primary press" data-v="all">${esc(t('Replace all'))}</button></div>`;
    case 'saveas': return `<button class="pitem" data-v="commit"><b>${esc(docMode() ? t('Update pages') : t('Put into PDF'))}</b><small>${esc(t('without saving'))}</small></button><button class="pitem" data-v="pdf"><b>PDF</b><small>.pdf</small></button><button class="pitem" data-v="word"><b>Word</b><small>.docx</small></button><button class="pitem" data-v="ppt"><b>PowerPoint</b><small>.pptx</small></button><button class="pitem" data-v="excel"><b>${esc(t('Excel (tables)'))}</b><small>.xlsx</small></button><button class="pitem" data-v="workspace"><b>${esc(t('Workspace'))}</b><small>${esc(t('a new version'))}</small></button>`;
    case 'tborders': return ['all', 'outside', 'inside', 'top', 'bottom', 'left', 'right', 'none'].map(k => `<button class="pitem" data-v="${k}">${esc(({ all: t('All borders'), outside: t('Outside borders'), inside: t('Inside borders'), top: t('Top border'), bottom: t('Bottom border'), left: t('Left border'), right: t('Right border'), none: t('No borders') } as Record<string, string>)[k])}</button>`).join('');
    case 'ccins': return (['text', 'drop', 'date', 'check'] as const).map(k => `<button class="pitem" data-v="${k}">${esc(({ text: t('Text to fill in'), drop: t('List to choose from'), date: t('Date'), check: t('Check box') })[k])}</button>`).join('') + `<hr><button class="pitem" data-v="eq">${esc(t('Equation…'))}</button><button class="pitem" data-v="live">${esc(t('Live value or chart…'))}</button><button class="pitem" data-v="cite">${esc(t('Citation…'))}</button><button class="pitem" data-v="bib">${esc(t('Bibliography'))}</button><hr><span class="pgroup">${esc(t('Citation style'))}</span>${(['apa', 'ieee', 'mla', 'chicago', 'harvard'] as const).map(k => `<button class="pitem" role="menuitemradio" aria-checked="${(flowFrame(drawings.allPages(docId()).get(0))?.flow?.citeStyle ?? 'apa') === k}" data-v="style:${k}">${esc(({ apa: 'APA 7', ieee: 'IEEE', mla: 'MLA 9', chicago: 'Chicago', harvard: 'Harvard' })[k])}</button>`).join('')}`;
    case 'slidebg': return `<div class="swatches">${['#FFFFFF', '#F5F3EE', '#EEF1F6', '#16181D', '#1F3A5F', '#3B7A57', '#A6321F', '#B7791F'].map(c => `<button class="swatch-sm press" data-v="${c}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div><button class="pitem" data-v="none">${esc(t('No background colour'))}</button><label class="pitem"><input type="checkbox" data-bgall> ${esc(t('On every slide'))}</label>`;
    case 'design': return `${themeList.map(th => `<button class="pitem" data-v="${esc(th.name)}"><span style="display:flex;gap:8px;align-items:center"><span style="width:44px;height:26px;border-radius:4px;border:1px solid var(--line);background:${th.bg};display:inline-flex;align-items:center;justify-content:center;font-family:'${th.head}';color:${th.accent};font-weight:700">Aa</span>${esc(th.name)}</span></button>`).join('')}<hr><button class="pitem" data-v="footer">${esc(t('Footer and slide numbers…'))}</button>`;
    case 'newslide': return [['title', t('Title slide')], ['content', t('Title and content')], ['titleonly', t('Title only')], ['blank', t('Blank')]].map(([k, l]) => `<button class="pitem" data-v="${k}">${esc(l)}</button>`).join('');
    case 'slidesize': return [['wide', t('Widescreen (16:9)')], ['standard', t('Standard (4:3)')], ['a4', t('A4, on its side')], ['letter', t('Letter, on its side')], ['custom', t('Another size…')]].map(([k, l]) => `<button class="pitem" data-v="${k}">${esc(l)}</button>`).join('');
    case 'align': return [['left', t('Align left')], ['center', t('Align centre')], ['right', t('Align right')], ['top', t('Align top')], ['middle', t('Align middle')], ['bottom', t('Align bottom')]].map(([k, l]) => `<button class="pitem" data-v="${k}">${esc(l)}</button>`).join('') + `<hr><button class="pitem" data-v="dist-h">${esc(t('Space evenly across'))}</button><button class="pitem" data-v="dist-v">${esc(t('Space evenly down'))}</button>`;
    case 'order': return [['front', t('Bring to front')], ['forward', t('Bring forward')], ['backward', t('Send backward')], ['back', t('Send to back')]].map(([k, l]) => `<button class="pitem" data-v="${k}">${esc(l)}</button>`).join('');
    case 'picwrap': { const w = picSel ? (picSel.dataset.wrap ?? 'inline') : ''; return (['inline', 'left', 'right'] as const).map(k => `<button class="pitem" data-v="${k}" aria-pressed="${w === k}">${esc(({ inline: t('In line with the text'), left: t('On the left, text round it'), right: t('On the right, text round it') })[k])}</button>`).join(''); }
    case 'picsize': return [25, 33, 50, 75, 100].map(k => `<button class="pitem" data-v="${k}">${esc(t('{n}% of the text width', { n: k }))}</button>`).join('');
    case 'tmore': return [['splittable', t('Split the table here')], ['distrows', t('Distribute rows')], ['fitwin', t('AutoFit to the page')], ['fitcon', t('AutoFit to the contents')], ['fitfix', t('Fixed column widths')], ['sortaz', t('Sort rows A to Z')], ['sortza', t('Sort rows Z to A')], ['caption', t('Add a caption')], ['totext', t('Convert to text')]].map(([k, l]) => `<button class="pitem" data-v="${k}">${esc(l)}</button>`).join('');
    case 'tdelete': return `<button class="pitem" data-v="row">${esc(t('Delete row'))}</button><button class="pitem" data-v="col">${esc(t('Delete column'))}</button><button class="pitem" data-v="table">${esc(t('Delete table'))}</button>`;
    case 'table': return `<div class="tglabel">${esc(t('Insert table'))}</div><div class="tg">${Array.from({ length: 8 }, (_, r) => Array.from({ length: 10 }, (_, c) => `<i data-r="${r}" data-c="${c}" data-v="${r + 1}x${c + 1}"></i>`).join('')).join('')}</div><button class="pitem" data-v="fromtext">${esc(t('Convert the selected text to a table'))}</button>`;
  }
  return '';
}

/** The cursor put back in the text; a document that has had none yet gets what is put in at its end. False: no text box. */
function intoText(): boolean {
  if (W.restoreSel()) return true;
  const ed = docMode() ? docEditor() : null; if (!ed || ed.contentEditable !== 'true') return false;
  ed.focus({ preventScroll: true });
  const last = ed.lastElementChild, r = document.createRange();
  r.selectNodeContents(last && /^(P|H[1-6])$/.test(last.tagName) ? last : ed); r.collapse(false);
  const s = getSelection()!; s.removeAllRanges(); s.addRange(r);
  return true;
}

function applyPop(kind: string, v: string) {
  if (kind === 'table' && v === 'fromtext') {
    // each selected paragraph a row, cut at tabs (or commas when there are none)
    if (!W.restoreSel()) { toast(t('Select the lines to make into a table first.')); return; }
    const txt = getSelection()?.toString() ?? '';
    const made = W.textToTable(txt.includes('\t') ? '\t' : ',');
    if (made === false) toast(t('Select the lines to make into a table first.'));
    else if (made === 'table') toast(t('The selection takes in a table: select only the lines to make into one.'));
    after(); return;
  }
  if (kind === 'table') {
    const [r, c] = v.split('x').map(Number);
    /* (a new table: its tools are shown, as Word does) */
    ribbonTab = 'table';
    if (!intoText()) { newFrame(40, 60, Math.min(pageW - 80, 480), W.tableHtml(r, c)); return; }
    W.insertHtml(W.tableHtml(r, c));
    // put the caret in the first cell of the new table, as Word does
    const t = W.activeFrame()?.querySelector<HTMLTableElement>('table[data-new]');
    if (t) { delete t.dataset.new; const rg = document.createRange(); rg.selectNodeContents(t.rows[0].cells[0]); rg.collapse(true); const s = getSelection()!; s.removeAllRanges(); s.addRange(rg); }
    after(); return;
  }
  if (kind === 'replace') { replaceAll(); return; }
  if (kind === 'spelling') {
    /* (Linux: said when there is no dictionary, as nothing is underlined then) */
    if (v !== 'off') void spellIn(v).then(is => { if (!is) toast(t('Not checked: this computer has no dictionary for this language. Install {package}, then choose the language again.', { package: spellPackage(v) }), 'bad'); });
    const f = flowFrame(page());
    /* (a deck: every slide) */
    if (!f) { if (isDeck()) { flushEdits(); drawings.changeMany(docId(), [...Array(controller.current(docId()).pageCount).keys()], p => { p.spell = v; }); } return; }
    drawings.change(docId(), 0, p => { const fr = p.frames.find(x => x.id === f.id); if (!fr?.flow) return; if (v === 'off') fr.flow.spell = false; else { delete fr.flow.spell; fr.flow.lang = v; } });
    refresh('doc'); return;
  }
  if (kind === 'saveas' && v === 'commit') { run('commit'); return; }
  if (kind === 'saveas' && v === 'workspace') { flushEdits(); void Promise.all([import('../together/open-file'), import('../together/window')]).then(async ([O, W]) => { const f = await O.openFile(); if (f) await W.openWorkspaces(f); }).catch(e => toast(String((e as Error)?.message ?? e), 'bad')); return; }
  if (kind === 'saveas') { flushEdits(); void import('../office/saveas').then(m => m.saveAs(v as 'pdf' | 'word' | 'ppt' | 'excel')); return; }
  if (kind === 'paper' || kind === 'margins') {
    change(q => {
      const f = flowFrame(q); if (!f) return;
      /* a margin chosen here is the same on every side */
      if (kind === 'paper') f.flow!.paper = v as 'a4' | 'letter'; else { f.flow!.margin = Number(v); delete f.flow!.sides; }
      const [w] = flowSize(f.flow), m = f.flow!.margin, sd = f.flow!.sides;
      f.x = m; f.y = sd?.[0] ?? m; f.w = w - m - (sd?.[1] ?? m);
    });
    if (kind === 'paper') void commitDrawings(docId(), 'editable', true).then(() => loadPage()); else void loadPage();
    return;
  }
  if (kind === 'design') { void (v === 'footer' ? footerForm() : applyDesign(v)); return; }
  if (kind === 'newslide') { void addSlide(v as I.SlideLayout); return; }
  if (kind === 'slidebg' || kind === 'slidesize' || kind === 'align' || kind === 'order') { void slideTool(kind, v); return; }
  if (kind === 'ccins' && v === 'eq') { void insertEquation(); return; }
  if (kind === 'ccins' && v === 'live') { void insertLive(); return; }
  if (kind === 'ccins' && (v === 'cite' || v === 'bib')) { void (v === 'cite' ? insertCitation() : insertBibliography()); return; }
  if (kind === 'ccins' && v.startsWith('style:')) { void setCiteStyle(v.slice(6) as 'apa'); return; }
  if (kind === 'ccins') { void insertField(v as 'text' | 'drop' | 'date' | 'check'); return; }
  if (kind === 'picwrap' || kind === 'picsize') {
    if (!picSel?.isConnected) { toast(t('Click a picture in the text first.')); return; }
    void import('../text/picture').then(P => { if (kind === 'picwrap') P.setWrap(picSel!, v as 'inline' | 'left' | 'right'); else P.setWidth(picSel!, Number(v)); picDone(); });
    return;
  }
  if (kind === 'boxfill' || kind === 'boxline') {
    const id = selBox; if (!id) return;
    change(q => { const f = q.frames.find(x => x.id === id); if (f) { if (kind === 'boxfill') f.fill = v || undefined; else f.border = v || undefined; } });
    return;
  }
  if (!W.restoreSel()) { toast(t('Click into a text box first.')); return; }
  if (kind === 'family') { W.fontFamily(v); recentFonts = [v, ...recentFonts.filter(x => x !== v)].slice(0, 5); try { localStorage.setItem('pdfbrick.recentFonts', JSON.stringify(recentFonts)); } catch { /* fine */ } }
  else if (kind === 'size') W.fontSize(Number(v));
  else if (kind === 'color') { W.color(v); root.style.setProperty('--fc', v); }
  else if (kind === 'hilite') W.highlight(v);
  else if (kind === 'shade') W.shadeCells(v);
  else if (kind === 'spacingpt') W.charSpacing(Number(v));
  else if (kind === 'caps') W.caps(v === 'true');
  else if (kind === 'spacing') { const [k, n] = v.split(':'); if (k === 'ls') W.lineSpacing(Number(n)); else if (k === 'before') W.spaceBefore(Number(n)); else W.spaceAfter(Number(n)); }
  else if (kind === 'numfmt') { if (!W.currentFormat()?.ul && !W.currentFormat()?.ol) (['disc', 'circle', 'square'].includes(v) ? W.bullets : W.numbering)(); W.numberFormat(v); }
  else if (kind === 'styles') {
    if (v === 'newstyle' || v === 'delstyle') { void ownStyleForm(v === 'newstyle'); return; }
    if (v.startsWith('own:')) { const st = flowFrame(drawings.allPages(docId()).get(0))?.flow?.styles?.find(x => x.id === v.slice(4)); if (st) W.setOwnStyle(st.id, st.css); }
    else W.setStyle(v);
  }
  else if (kind === 'tstyles') W.setTableStyle(v);
  else if (kind === 'tdelete') (v === 'row' ? W.deleteRow : v === 'col' ? W.deleteCol : W.deleteTable)();
  else if (kind === 'tborders') W.cellBorders(v as Parameters<typeof W.cellBorders>[0]);
  else if (kind === 'tmore') {
    if (v === 'splittable') { if (W.splitTable() === false) toast(t('Put the cursor in the row the second table starts with (not the first row).')); }
    else if (v === 'distrows') W.distributeRows();
    else if (v === 'fitwin' || v === 'fitcon' || v === 'fitfix') W.autoFit(v === 'fitwin' ? 'window' : v === 'fitcon' ? 'contents' : 'fixed');
    else if (v === 'sortaz' || v === 'sortza') { if (W.sortTable(v === 'sortza') === 'merged') toast(t('Unmerge the cells merged down rows to sort them.')); }
    else if (v === 'totext') W.tableToText('\t');
    else if (v === 'caption') { const root2 = W.activeFrame(); if (root2) W.captionTable(t('Table'), '', root2); }
  }
  after();
}

// ---------------------------------------------------------------- paste, pictures, keys
// ---------------------------------------------------------------- code blocks
async function insertCode() {
  const { codeHtml } = await import('../text/code');
  const picked = getSelection()?.toString() ?? '';
  const { html } = await codeHtml(picked || t('Paste or type code here'), 'auto');
  if (intoText()) { W.insertHtml(`${html}<p><br></p>`); after(); }
  else newFrame(40, 60, Math.min(pageW - 80, 520), `${html}<p><br></p>`);
  toast(t('Code block added. Paste code into it; colours appear when you click away. Format tidies it.'));
}
async function formatBlock() {
  const b = (getSelection()?.anchorNode as Node | null)?.parentElement?.closest<HTMLElement>('[data-code]');
  if (!b) { toast(t('Click into a code block first.')); return; }
  const { codeHtml, codeText, formatCode } = await import('../text/code');
  try {
    const tidy = await formatCode(codeText(b), b.dataset.code ?? 'plaintext');
    const box = b.closest<HTMLElement>('.ork-box');
    b.outerHTML = (await codeHtml(tidy, 'auto')).html;
    if (box?.dataset.id) schedule(box.dataset.id);
    toast(t('Code tidied. Ctrl+Z undoes it.'));
  } catch (e) { toast((e as Error).message); }
}

async function onPaste(e: ClipboardEvent, id: string) {
  const dt = e.clipboardData, here = e.currentTarget as HTMLElement | null; if (!dt) return;
  e.preventDefault();
  // inside a code block, paste plain text so spacing and indentation stay exactly as copied
  if ((getSelection()?.anchorNode as Node | null)?.parentElement?.closest('[data-code]')) { document.execCommand('insertText', false, dt.getData('text/plain')); schedule(id); return; }
  const img = [...dt.items].find(i => i.kind === 'file' && i.type.startsWith('image/'))?.getAsFile();
  if (img) { const src = await toDataUri(img); if (src) putPictures(await pictureTag(src, id)); schedule(id); return; }
  const html = dt.getData('text/html');
  /* a heading copied (its name still on a heading here) is a new heading, so the name stays with the one it was copied
     from; a heading moved with cut and paste keeps its name, and the references to it */
  /* (pasted blocks are new here: not the place in a Word file they were read from, which may be another file) */
  const clean = html ? pastedTables(sanitizeHtml(html.replace(/^[\s\S]*<!--StartFragment-->|<!--EndFragment-->[\s\S]*$/g, '')).replace(/\sdata-hid="([^"]*)"/g, (all, id: string) => (here?.querySelector(`[data-hid="${CSS.escape(id)}"]`) ? '' : all)).replace(/\sdata-ox="[^"]*"/g, '')) : null;
  /* (a table alone, on a slide, is a table of its own as in PowerPoint, not lines in the box's bullets) */
  if (clean?.only && isDeck()) { tableOnSlide(clean.only, id); return; }
  if (clean) W.insertHtml(clean.html);
  else document.execCommand('insertText', false, dt.getData('text/plain'));
  // pasted tables get a Word table style so they look finished
  W.activeFrame()?.querySelectorAll<HTMLTableElement>('table:not([data-style])').forEach(t => { t.style.borderCollapse = 'collapse'; W.styleTable(t, 'grid'); });
  schedule(id);
}

/** A pasted table put on the slide: in place of the empty box the cursor is in, or under that box's text. */
function tableOnSlide(t: HTMLTableElement, id?: string) {
  const f = id ? page().frames.find(x => x.id === id) : undefined, ed = id ? layer.querySelector<HTMLElement>(`.ork-box[data-id="${CSS.escape(id)}"] .ork-frame`) : null;
  const empty = !!f && !/title/i.test(f.ph ?? '') && !!ed && (isPrompt(ed) || !ed.textContent!.trim()) && !ed.querySelector('img, table');
  const at = tablePlace(t.rows.length, Math.max(1, ...[...t.rows].slice(0, 100).map(r => r.cells.length)), pageW, pageH, f && { x: f.x, y: f.y, w: f.w, h: Math.max(f.h, ed?.offsetHeight ?? 0), empty });
  sizeTable(t, at.size); t.style.borderCollapse = 'collapse'; W.styleTable(t, 'grid');
  keepTyping(); newFrame(at.x, at.y, at.w, t.outerHTML, empty ? id : undefined);
}
/** A table pasted with no text box being typed in goes on the slide too. */
function pasteOnSlide(e: ClipboardEvent) {
  if (e.defaultPrevented || !state.activeDoc || !isDeck() || !layer?.isConnected || document.querySelector('.sheetapp, .dialog-wrap') || (e.target as Element | null)?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
  const html = e.clipboardData?.getData('text/html'), t = html ? pastedTables(sanitizeHtml(html)).only : null;
  if (t) { e.preventDefault(); tableOnSlide(t); }
}

async function toDataUri(file: Blob): Promise<string | null> {
  /* (it is drawn anew below at most 1600 wide or high, so nothing it says about the person or place goes in) */
  let said = ''; try { file = await (await import('../core/photo')).forPage(file, 2400, s => { said = s; }); } catch { toast(t('That picture could not be read.'), 'bad'); return null; }
  if (file.size > 8 * 1024 * 1024) { toast(t('That picture is larger than 8 MB.'), 'bad'); return null; }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.src = url; await img.decode();
    const c = document.createElement('canvas'); const s = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    if (said) toast(said);
    return file.type === 'image/jpeg' ? c.toDataURL('image/jpeg', 0.9) : c.toDataURL('image/png');
  } catch { toast(t('That picture could not be read.'), 'bad'); return null; }
  finally { URL.revokeObjectURL(url); }
}

/** A picture for the text: as wide as it is, but never wider than the text nor taller than the page (as Word puts
 *  one in), so the line after it stays on a page. */
async function pictureTag(src: string, frameId?: string | null): Promise<string> {
  const f = frameId ? page().frames.find(x => x.id === frameId) : undefined;
  let w = 0;
  try {
    const pic = new Image(); pic.src = src; await pic.decode();
    const nw = pic.naturalWidth * 0.75, nh = pic.naturalHeight * 0.75, fl = f?.flow;
    const textW = f ? f.w : pageW - 144, top = fl ? fl.sides?.[0] ?? fl.margin : 72, bottom = fl ? fl.sides?.[2] ?? fl.margin : 72;
    const textH = Math.max(100, pageH - top - bottom - 24);
    if (nw > 0 && nh > 0) w = Math.max(8, Math.floor(Math.min(nw, textW, textH * nw / nh)));
  } catch { /* the browser's own size */ }
  return `<img src="${src}" style="${w ? `width:${w}px;` : ''}max-width:100%">`;
}
/** Pictures put into the text: one left loose beside the paragraphs (the browser does that at a paragraph's end) goes
 *  into a paragraph of its own, so Enter after it starts a new line as usual. */
function putPictures(html: string) {
  /* the cursor between paragraphs (the browser would put the picture beside them): moved into the paragraph before,
     so the picture goes in as typing would, and Ctrl+Z and Ctrl+Y take it out and back as one step */
  const sel = getSelection(), ed0 = W.activeFrame();
  if (sel?.rangeCount && ed0) {
    const r = sel.getRangeAt(0);
    if (r.collapsed && r.startContainer === ed0) {
      const near = (ed0.childNodes[r.startOffset - 1] ?? ed0.childNodes[r.startOffset]) as HTMLElement | undefined;
      if (near?.nodeType === 1 && /^(P|H[1-6]|LI)$/.test(near.tagName)) { const q = document.createRange(); q.selectNodeContents(near); q.collapse(r.startOffset > 0); sel.removeAllRanges(); sel.addRange(q); }
    }
  }
  W.insertHtml(html);
  const ed = W.activeFrame(); if (!ed) return;
  const BLOCK = /^(P|H[1-6]|UL|OL|TABLE|BLOCKQUOTE|PRE|DIV|HR|FIGURE|SECTION)$/;
  let run: Node[] = [];
  const wrap = () => {
    /* (only a run holding a picture: other loose text is left as it is) */
    if (!run.some(n => n.nodeName === 'IMG' || !!(n as Element).querySelector?.('img'))) { run = []; return; }
    const p = document.createElement('p'); p.dataset.style = 'normal'; p.setAttribute('style', W.STYLES[0].css);
    run[0].parentNode!.insertBefore(p, run[0]); for (const n of run) p.append(n);
    const last = p.querySelector('img:last-of-type');
    if (last && p.lastChild === last) { const r = document.createRange(); r.setStartAfter(last); r.collapse(true); const sel = getSelection()!; sel.removeAllRanges(); sel.addRange(r); }
    run = [];
  };
  for (const n of [...ed.childNodes]) { if (n.nodeType === 1 && BLOCK.test((n as Element).tagName)) wrap(); else if (n.nodeType === 1 || n.nodeType === 3) run.push(n); }
  wrap();
}
const frameOfSel = () => (getSelection()?.anchorNode as Node | null)?.parentElement?.closest<HTMLElement>('.ork-box')?.dataset.id ?? selBox;

/** Pictures dropped on a text box here: put into the text where they were dropped (true), else left to open as files. */
export async function dropPictures(files: { name: string; bytes: Uint8Array }[], x: number, y: number): Promise<boolean> {
  if (state.workspace !== 'edit' || state.atStart || !layer?.isConnected) return false;
  const ed = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>('.ork-frame');
  if (!ed || ed.contentEditable !== 'true' || !layer.contains(ed)) return false;
  const type = (n: string) => ({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' } as Record<string, string>)[n.toLowerCase().split('.').pop() ?? ''];
  const pics = files.filter(f => type(f.name));
  if (!pics.length || pics.length !== files.length) return false;
  /* the cursor where the picture was let go */
  const doc = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
  const pos = doc.caretPositionFromPoint?.(x, y), r = pos ? (() => { const q = document.createRange(); q.setStart(pos.offsetNode, pos.offset); return q; })() : document.caretRangeFromPoint?.(x, y);
  ed.focus({ preventScroll: true });
  if (r && ed.contains(r.startContainer)) { const sel = getSelection()!; sel.removeAllRanges(); sel.addRange(r); }
  const id = ed.closest<HTMLElement>('.ork-box')?.dataset.id ?? null;
  let html = '';
  for (const f of pics) { const src = await toDataUri(new Blob([f.bytes as BlobPart], { type: type(f.name) })); if (src) html += await pictureTag(src, id); }
  if (!html) return true;
  putPictures(html); if (id) schedule(id);
  return true;
}

/** A chart's kind, title and numbers changed (a chart put in here, or one read from PowerPoint): drawn again, and
 *  written to PowerPoint or Word from the new numbers. */
async function editChart() {
  const img = picSel; if (!img?.isConnected || !img.dataset.chart) { toast(t('Click a chart first.')); return; }
  const { readSpec } = await import('../office/chart-part'), C = await import('../office/chart'), spec = readSpec(img.dataset.chart);
  if (!spec) { toast(t('The numbers of this chart could not be read.'), 'bad'); return; }
  const { askForm } = await import('../app/form');
  /* the numbers as a table to type into: names across the top, one row a category (tabs when a name holds a comma) */
  const tab = [spec.data.labels, ...spec.data.series.map(q => [q.name])].flat().some(v => v.includes(',')), sep = tab ? '\t' : ', ';
  const text = [['', ...spec.data.series.map(q => q.name)].join(sep), ...spec.data.labels.map((l, i) => [l, ...spec.data.series.map(q => q.values[i] ?? '')].join(sep))].join('\n');
  const kinds = C.CHART_TYPES;
  /* a cell: text, or "text in quotes" holding commas */
  const cells = (r: string, tabs: boolean) => { if (tabs) return r.split('\t').map(c => c.trim()); const out: string[] = []; let cur = '', inQ = false; for (const ch of r) { if (ch === '"') inQ = !inQ; else if (ch === ',' && !inQ) { out.push(cur.trim()); cur = ''; } else cur += ch; } out.push(cur.trim()); return out; };
  const { cellNumber, dotsGroup } = await import('../text/make');
  /* (a number still as it was shown is that number: 1.234 stays 1.234 beside a 3,5 typed now) */
  const shown = new Set(spec.data.series.flatMap(q => q.values.map(v => String(v ?? ''))));
  /* the form asks again, with what was typed and what was wrong, until the numbers can be read (or it is closed) */
  let cur = { type: spec.type as string, title: spec.title, data: text }, err = spec.was === 'other' ? t('PowerPoint has this chart in a kind that cannot be written here. Changing it makes it the kind chosen below.') : spec.cut ? t('Only the first {rows} rows and {cols} columns of these cells are charted.', { rows: 500, cols: 60 }) : '', next: ReturnType<typeof readSpec> = null;
  for (;;) {
    const v = await askForm(t('Chart'), [
      { k: 'select', id: 'type', label: t('Kind'), value: cur.type, options: kinds.map(k => [k, C.chartName(k)] as [string, string]), raw: true },
      { k: 'text', id: 'title', label: t('Title'), value: cur.title, raw: true },
      { k: 'area', id: 'data', label: t('Numbers: names across the top, one row for each category'), value: cur.data, rows: 8, mono: true, raw: true },
    ], t('Apply'), err);
    if (!v) return;
    cur = { type: String(v.type), title: String(v.title ?? ''), data: String(v.data ?? '') };
    const lines = cur.data.split(/\r?\n/).filter(r => r.trim()), tabs = lines.some(r => r.includes('\t'));
    const rows = lines.map(r => cells(r, tabs));
    if (rows.length < 2 || rows[0].length < 2) { err = t('Type a row of names and at least one row of numbers.'); continue; }
    const dots = dotsGroup(rows.slice(1).flatMap(r => r.slice(1)).filter(c => !shown.has(c))), num = (c: string) => (c !== '' && shown.has(c) ? Number(c) : cellNumber(c, dots));
    const bad = rows.slice(1).findIndex(r => r.length > rows[0].length || r.slice(1).some(c => c !== '' && num(c) === null));
    if (bad >= 0) { err = t('Row {n} has something that is not a number, or more cells than there are names. Write numbers without commas inside them.', { n: bad + 2 }); continue; }
    const series = rows[0].slice(1).map((name, j) => ({ name, values: rows.slice(1).map(r => num(r[j + 1] ?? '')) }));
    next = readSpec(JSON.stringify({ type: cur.type, title: cur.title, data: { labels: rows.slice(1).map(r => r[0]), series }, opts: spec.opts, ...(spec.cut ? { cut: true } : {}), ...(cur.type === spec.type && spec.was !== 'other' ? { was: spec.was } : {}) }));
    if (!next || !next.data.series.some(q => q.values.some(x => x !== null))) { err = t('Type a row of names and at least one row of numbers.'); continue; }
    break;
  }
  if (!next) return;
  const w = Math.max(80, img.width || 400), h = Math.max(60, img.height || 240);
  const png = await C.chartPng(C.chartSvg(next.type, next.data, next.title, w, h, next.opts));
  /* put in as the picture's replacement, so Ctrl+Z takes it back */
  const ed = img.closest<HTMLElement>('.ork-frame'), q = (v: string) => esc(v).replace(/"/g, '&quot;');
  const tag = `<img src="${png.src}" alt="${q(next.title)}" data-chart="${q(JSON.stringify(next))}" style="${q(img.getAttribute('style') ?? '')}">`;
  ed?.focus({ preventScroll: true });
  const r = document.createRange(); r.selectNode(img); const sel = getSelection()!; sel.removeAllRanges(); sel.addRange(r);
  W.insertHtml(tag);
  if (img.isConnected) { img.src = png.src; img.alt = next.title; img.dataset.chart = JSON.stringify(next); }
  else { const now = [...(ed?.querySelectorAll<HTMLImageElement>('img[data-chart]') ?? [])].find(x => x.dataset.chart === JSON.stringify(next)); if (now) { picSel = now; now.classList.add('picsel'); } }
  picDone();
  toast(t('Chart changed. Ctrl+Z takes it back.'));
}

async function insertChart() {
  W.saveSel();
  const { chartFromFile } = await import('../office/chart-from-file');
  const c = await chartFromFile();
  if (!c) return;
  /* (its numbers go with the picture, so PowerPoint gets a chart of its own) */
  const img = `<img src="${c.src}" alt="${esc(c.title)}"${c.spec ? ` data-chart="${esc(JSON.stringify(c.spec)).replace(/"/g, '&quot;')}"` : ''} style="width:${Math.round(Math.min(c.w, pageW - 160))}px;max-width:100%">`;
  if (intoText()) { putPictures(img); after(); }
  else newFrame(60, 80, Math.min(c.w, pageW - 120), `<p style="margin:0">${img}</p>`);
}

/** Your drawings: one goes in at the cursor, or as a box of its own on a page or slide with no cursor in it. */
async function pickOwn() {
  W.saveSel();
  const b = await (await import('../draw/own')).chooseOwn($<HTMLElement>('[data-cmd="own"]', root), { drag: true });
  if (b && state.workspace === 'edit') await putOwn(b);
}
async function putOwn(b: Brick, at?: { x: number; y: number }) {
  const O = await import('../draw/own'), d = await O.drawingOf(b);
  if (!d) { toast(t('That drawing could not be made into a picture.'), 'bad'); return; }
  const tag = (maxW: number, maxH: number) => { const s = O.ownSize(b.kind, d.w, d.h, maxW, maxH); return { ...s, html: `<img src="${d.src}" alt="${esc(d.name).replace(/"/g, '&quot;')}" style="width:${Math.max(8, Math.round(s.w))}px;max-width:100%">` }; };
  if (intoText()) { const id = frameOfSel(), f = id ? page().frames.find(x => x.id === id) : undefined; putPictures(tag(f?.w ?? pageW - 144, pageH - 168).html); after(); return; }
  const s = tag(pageW - 80, pageH - 80), mid = at ?? { x: pageW / 2, y: pageH / 2 }, w = Math.ceil(s.w);
  newFrame(Math.max(0, Math.min(pageW - w, mid.x - w / 2)), Math.max(0, Math.min(pageH - s.h, mid.y - s.h / 2)), w, `<p style="margin:0">${s.html}</p>`);
}
/** One dragged from the list: into the text it is let go over, else where it is let go. */
function dropOwn(b: Brick, e: DragEvent) {
  const r = document.caretRangeFromPoint?.(e.clientX, e.clientY), n = r?.startContainer;
  const ed = ((n?.nodeType === 1 ? n : n?.parentElement) as HTMLElement | null | undefined)?.closest<HTMLElement>('.ork-frame[contenteditable="true"]');
  if (r && ed && (e.target as Element).closest('.ork-box')) { ed.focus({ preventScroll: true }); const s = getSelection()!; s.removeAllRanges(); s.addRange(r); W.saveSel(); void putOwn(b); return; }
  if (docMode()) { void putOwn(b); return; }
  (document.activeElement as HTMLElement | null)?.blur?.(); W.forgetSel();
  const k = PT * state.zoom, p = $('.editpage', root)!.getBoundingClientRect();
  void putOwn(b, { x: (e.clientX - p.left) / k, y: (e.clientY - p.top) / k });
}

function pickPicture(camera = false) {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = `${PHOTO_ACCEPT},image/svg+xml,.svg`;
  if (camera) { input.accept = 'image/*'; input.setAttribute('capture', 'environment'); }
  input.onchange = async () => {
    const f = input.files?.[0]; if (!f) return;
    const src = await toDataUri(f); if (!src) return;
    if (intoText()) { putPictures(await pictureTag(src, frameOfSel())); after(); }
    else newFrame(60, 80, 240, `<p style="margin:0">${await pictureTag(src)}</p>`);
  };
  openPicker(input);
}

/** Find and replace across the whole document: its body, text boxes and tables. */
function replaceAll() {
  const pop = $('.pop', root)!;
  const text = pop.querySelector<HTMLInputElement>('[data-r="find"]')!.value, rep = pop.querySelector<HTMLInputElement>('[data-r="with"]')!.value;
  if (!text) { toast(t('Type what to find first.')); return; }
  for (const id of [...commitTimers.keys()]) flush(id);
  const on = (k: string) => !!pop.querySelector<HTMLInputElement>(`[data-r="${k}"]`)?.checked;
  const re = findPattern(text, { matchCase: on('case'), whole: on('whole'), wild: on('wild') });
  if (!re) { toast(t('Type some words besides * to find.')); return; }
  let n = 0, plain = 0;
  const changed = new Map<number, DPage>();
  /* (a document whose edits are tracked: the words of its text are replaced as a tracked change) */
  const marked = T && flowFrame(drawings.allPages(docId()).get(0))?.flow?.track ? flowFrame(drawings.allPages(docId()).get(0))!.id : '';
  for (const [i, p] of drawings.allPages(docId())) {
    const next = structuredClone(p), body = next.frames.find(f => f.id === marked), own = body && T!.replaceTracked(body.html, re, rep);
    if (body) body.html = '';
    const rest = replaceInPage(next, re, rep), k = rest + (own?.n ?? 0);
    if (body) { body.html = own!.html; plain += rest; }
    if (k) { n += k; changed.set(i, next); }
  }
  /* (a step of the text's own too, so Ctrl+Z in it goes back over this and not past it) */
  const shown = marked && n > plain ? layer.querySelector<HTMLElement>(`.ork-box[data-id="${CSS.escape(marked)}"] .ork-frame`) : null;
  if (shown) T!.keepStep(shown);
  /* (all pages are one undo step) */
  drawings.changeMany(docId(), [...changed.keys()], (q, i) => Object.assign(q, changed.get(i)));
  toast(n ? tn(n, 'Replaced {n} time. Ctrl+Z undoes it.', 'Replaced {n} times. Ctrl+Z undoes it.') : t('"{text}" was not found in the text made here. To change the PDF\'s own text, click a line and type.', { text }));
  if (plain) toast(t('Headers, footers, notes and comments were changed too; those changes are not tracked.'));
  if (n) refresh('doc');
}

function onKey(e: KeyboardEvent) {
  /* a dialog or full-window view over Edit (Sheets, Story, Redact...) keeps its keys */
  if (topLayer()) return;
  /* Esc lets a picked box go (not while typing in it, nor with a menu open) */
  if (e.key === 'Escape' && state.workspace === 'edit' && (selBox || selMany.size) && !(document.activeElement as HTMLElement | null)?.isContentEditable && !!root?.querySelector('.pop')?.hasAttribute('hidden') && !document.querySelector('.menu, .dialog-wrap')) { selBox = null; selMany.clear(); layer.querySelectorAll('.picked').forEach(b => b.classList.remove('picked')); updateRibbon(); return; }
  if (state.workspace === 'edit' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h') {
    const b = $('[data-g="save"] [data-pop="replace"]', root); if (b) { e.preventDefault(); e.stopImmediatePropagation(); openPop('replace', b); } return;
  }
  /* a slide's picked boxes move with the arrow keys (Shift: 10 points), when no text is being typed (in a box, or in
     the speaker notes under the slide) */
  const onStage = (() => { const a = document.activeElement as HTMLElement | null; return !a || a === document.body || (!!a.closest?.('.editstage') && !a.closest('.slidenotes')); })() && !!root?.querySelector('.pop')?.hasAttribute('hidden') && !document.querySelector('.dialog-wrap, .selpane');
  if (state.workspace === 'edit' && !docMode() && selBox && onStage && /^Arrow(Left|Right|Up|Down)$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && !(document.activeElement as HTMLElement | null)?.isContentEditable) {
    e.preventDefault(); e.stopImmediatePropagation();
    const d = e.shiftKey ? 10 : 1;
    const dx = e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0, dy = e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0;
    change(q => I.moveItems(q, new Set(I.withGroups(q, picked())), dx, dy));
    return;
  }
  if (state.workspace === 'edit' && !docMode() && picked().length && onStage && !e.altKey && !(document.activeElement as HTMLElement | null)?.isContentEditable && (e.key === 'Delete' || e.key === 'Backspace' || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd'))) {
    e.preventDefault(); e.stopImmediatePropagation(); run(e.key.toLowerCase() === 'd' ? 'dupitem' : 'delitem'); return;
  }
  if (state.workspace !== 'edit') return;
  const mod = e.ctrlKey || e.metaKey;
  /* typed before the document's text is there: kept for it */
  if (early && !mod && !e.altKey && early.doc === state.activeDoc && !(e.target as HTMLElement).closest?.('input, textarea, select, button, [contenteditable="true"]')) {
    const key = e.key === 'Enter' ? '\n' : e.key;
    if (key.length === 1) { early.keys += key; e.preventDefault(); return; }
    if (key === 'Backspace') { early.keys = early.keys.slice(0, -1); e.preventDefault(); return; }
  }
  if (!mod) return;
  const k = e.key.toLowerCase();
  if (!W.activeFrame()) {
    // Ctrl+Z / Y outside a text box does what Edit's Undo and Redo buttons do (the boxes' own history), as in Draw; it
    // once went on to the window's Undo, which stepped the PDF back and left the box change as it was
    const typing = (e.target as HTMLElement).matches?.('input, textarea, select, [contenteditable="true"]');
    if (!typing && !e.altKey && (k === 'z' || k === 'y') && controller.list().some(d => d.id === docId())) {
      e.preventDefault(); e.stopImmediatePropagation();
      run(k === 'y' || e.shiftKey ? 'redo' : 'undo');
    }
    return;
  }
  const map: Record<string, string> = { l: 'left', e: 'center', r: 'right', j: 'justify', ']': 'grow', '[': 'shrink' };
  let cmd = map[k];
  if (e.shiftKey && (k === '>' || k === '.')) cmd = 'grow';
  if (e.shiftKey && (k === '<' || k === ',')) cmd = 'shrink';
  if (k === '=' || k === '+') cmd = e.shiftKey ? 'sup' : 'sub';
  if (!e.shiftKey && (k === '1' || k === '2' || k === '5')) { e.preventDefault(); e.stopImmediatePropagation(); W.lineSpacing(k === '1' ? 1 : k === '2' ? 2 : 1.5); after(); return; }
  if (cmd) { e.preventDefault(); e.stopImmediatePropagation(); run(cmd); return; }
  // Ctrl+Z / Y stay with the text box's own undo while typing
  if (k === 'z' || k === 'y') {
    e.stopImmediatePropagation();
    /* steps tracked as changes are undone here: the browser's own undo does not know them */
    if (T && T.undoTracked(layer, k === 'y' || e.shiftKey)) e.preventDefault();
    else if (undoStep(W.activeFrame(), k === 'y' || e.shiftKey)) e.preventDefault();
    /* nothing left to undo in the text: the slide's own steps (a box moved), as the Undo button does */
    else if (!document.queryCommandEnabled(k === 'y' || e.shiftKey ? 'redo' : 'undo')) { e.preventDefault(); const id = docId(); showStep(id, stepBack(id, k === 'y' || e.shiftKey)); }
  }
}

/** Adds HTML at the end of the open Word-style document and shows it in Edit; false when no such document is open. */
export function appendToDocument(html: string): boolean {
  const id = state.activeDoc;
  if (!id || !flowFrame(drawings.page(id, 0))) return false;
  drawings.change(id, 0, q => { const f = flowFrame(q); if (f) f.html += sanitizeHtml(html, true); });
  state.workspace = 'edit';
  refresh('chrome', 'workspace', 'doc');
  return true;
}
