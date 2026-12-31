// The whole fonts of the scripts that glyph-map.ts knows PDFBrick's own font of (its OWNS): some PDFs (XeLaTeX's) name their shapes so that only the font itself tells the letters. One is read
// from beside the kit when a PDF made with it arrives. The app has them already: its worker asks the page (core/kit-fonts.ts).
import { fontFiles } from '../../src/text/font-files';
import { asset } from './asset';

const FILES = import.meta.glob<string>('../../public/fonts/Noto{SansDevanagari,SansBengali,SansTamil,SansTelugu,SansGurmukhi,SansGujarati,SansOriya,SansMalayalam,SansKannada,SansSinhala,SansKhmer,SansMyanmar,SansArabic,NastaliqUrdu,SansHebrew,SansThai,SansLao,SansEthiopic,SansGeorgian,SansArmenian}_{400Regular,700Bold}.ttf', { eager: true, query: '?url', import: 'default' });
fontFiles.own = async name => { const at = FILES[`../../public/fonts/${name}.ttf`]; return at ? asset(at).catch(() => null) : null; };
