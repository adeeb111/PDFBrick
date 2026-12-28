// The app's descriptions as this app shows them: the one-line tool descriptions (about.ts, which has no imports) in the
// chosen language, and the longer texts that are in English only (the "How it works" cards, the documents Ask answers
// from), right for the system it runs on.
import { onLinux } from '../core/system';
import { t } from '../i18n/i18n';

export const aboutWords = (english: string) => {
  if (onLinux() && english === 'Turn a saved web page (.html) into a PDF. Windows app only.') return t('Turn a saved web page (.html) into a PDF.');
  if (onLinux() && english === 'Turn Word, PowerPoint and Excel files into PDFs. Uses Office on your PC when it is there; PDFBrick lays them out itself when it is not.') return t('Turn Word, PowerPoint and Excel files into PDFs. Uses LibreOffice when it is installed; PDFBrick lays them out itself when it is not.');
  return t(english);
};

/** What the Linux app calls it: LibreOffice is the only program it hands files to, and the desktop has its own names. */
const LINUX: [RegExp, string][] = [
  [/\b(?:Microsoft )?(?:Office|Word)(?: \(or|,| or) LibreOffice(?: when Office is not there)?\)?(?: on (?:your|the) PC)?/g, 'LibreOffice'],
  [/\b(?:Microsoft )?Office (first, when it is on the PC|works in the background|does the conversion|(?:or PDFBrick\?))/g, 'LibreOffice $1'],
  [/\b(Your|your own) (?:Office program|LibreOffice)\b/g, 'LibreOffice'],
  [/\b(still need|need|With|with no|Without|without) Office\b/g, '$1 LibreOffice'],
  [/\bLibreOffice and PDFBrick all run\b/g, 'LibreOffice and PDFBrick both run'],
  [/\bLibreOffice gives an exact match\b/g, 'LibreOffice may come closer'],
  [/The program that made the file draws it most faithfully, so PDFBrick asks LibreOffice to make the PDF\./g, 'LibreOffice knows most of them, so PDFBrick asks it to make the PDF.'],
  [/\bThe program that made the file draws it best\./g, 'LibreOffice draws it where it is installed.'],
  [/\bThe best renderer is the original\b/g, 'Who draws it'],
  [/\bLibreOffice when the PC has one\b/g, 'LibreOffice when it is installed'],
  [/\bOne file, no admin password\b/g, 'A .deb package, or an AppImage that needs no installing'],
  [/looks like the file does in Office\b/g, 'looks like the file does in LibreOffice'],
  [/\bOpen it in Office and save\b/g, 'Open it in LibreOffice and save'],
  [/\bWindows \+ Shift \+ S\b/g, 'Your desktop’s own screenshot tool'],
  [/\bWindows app\b/g, 'desktop app'], [/(^|[.:] )desktop app/g, '$1Desktop app'],
  [/\b(?:Windows )?File Explorer\b/g, 'the file manager'],
  [/; a scanner too, on Windows\b/g, ''], [/\b[Ss]canner, phone or pictures\b/g, 'Phone or pictures'],
  [/\bWindows 10 or 11, 64-bit\b/g, 'Linux, 64-bit (x64 or ARM64)'],
];
/** A text that is in English only, for the system this is. */
export const hereWords = (english: string) => (onLinux() ? LINUX.reduce((s, [was, is]) => s.replace(was, is), english) : english);
/** A document about using PDFBrick for the system this is: on Linux, a sentence that is only about Windows is left out
 *  (and what follows it as "It …"). */
export const hereText = (english: string) => (!onLinux() ? english : hereWords(english).split('\n').flatMap(l => {
  let gone = false;
  const kept = l.split(/(?<=[.!?])\s+(?=[A-Z*])/).filter(s => !(gone = /\bWindows\b(?!-)|SmartScreen|WebView2|\.exe\b/.test(s) || (gone && /^Its?\b/.test(s)))).join(' ');
  return kept.trim() && !/^\s*\d+\.$/.test(kept) ? [kept] : [];
}).join('\n'));
/** The same for a drawing (SVG), whose words stand in pieces: "Word or" above "LibreOffice". */
export const hereDrawing = (svg: string) => (onLinux() ? hereWords(svg).replace(/>(?:Word|Office) or(?=<\/text>\s*<text[^>]*>LibreOffice<)/g, '>').replace(/>Office (or|makes)(?=<)/g, '>LibreOffice $1').replace(/aria-label="[^"]*"/g, a => a.replace(/(?<!Libre)\bOffice (or|makes)\b/g, 'LibreOffice $1').replace(/LibreOffice or LibreOffice/g, 'LibreOffice')) : svg);
