// The whole fonts of the scripts whose words are drawn in another order than they are read (the Indic ones, Sinhala,
// Burmese, Khmer): some PDFs (XeLaTeX's) name their shapes so that only the font itself tells the letters. One is read
// from beside the kit when a PDF made with it arrives. The app has them already: its worker asks the page (app/kit-fonts.ts).
import { fontFiles } from '../../src/text/font-files';
import { asset } from './asset';

const FILES = import.meta.glob<string>('../../public/fonts/NotoSans{Devanagari,Bengali,Tamil,Telugu,Gurmukhi,Gujarati,Oriya,Malayalam,Kannada,Sinhala,Khmer,Myanmar}_{400Regular,700Bold}.ttf', { eager: true, query: '?url', import: 'default' });
fontFiles.own = async name => { const at = FILES[`../../public/fonts/${name}.ttf`]; return at ? asset(at).catch(() => null) : null; };
