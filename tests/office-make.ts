// Builders for Office files as the office programs write them (the parts they write), zipped with fflate. Not a test file.
import { zipSync, strToU8 } from 'fflate';
export const XMLH = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';
export const PNG1 = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDK+mmyAAAAABJRU5ErkJggg==';
export const png1 = () => Uint8Array.from(atob(PNG1), c => c.charCodeAt(0));
export const pack = (files: Record<string, string | Uint8Array>) => zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v])));
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export const rel = (id: string, type: string, target: string, ext = false) => `<Relationship Id="${id}" Type="${R}/${type}" Target="${target}"${ext ? ' TargetMode="External"' : ''}/>`;
export const rels = (x: string) => `${XMLH}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${x}</Relationships>`;

// the namespaces read here (the reader goes by local names; the picture-markup namespaces are stand-ins)
export const W_NS = 'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:o="urn:test:office" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:v="urn:test:vml" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

/** A Word document: body XML (paragraphs, tables, final sectPr), styles and numbering extras, media. */
export function docx(body: string, o: { styles?: string; numbering?: string; extraRels?: string; media?: Record<string, Uint8Array>; extraParts?: Record<string, string> } = {}) {
  const styles = `${XMLH}<w:styles ${W_NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:asciiTheme="minorHAnsi" w:eastAsiaTheme="minorEastAsia" w:hAnsiTheme="minorHAnsi" w:cstheme="minorBidi"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US" w:eastAsia="en-US" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>`
    + `<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:link w:val="Heading1Char"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="240" w:after="0"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:rFonts w:asciiTheme="majorHAnsi" w:eastAsiaTheme="majorEastAsia" w:hAnsiTheme="majorHAnsi" w:cstheme="majorBidi"/><w:color w:val="2F5496" w:themeColor="accent1" w:themeShade="BF"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr></w:style>`
    + `<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:unhideWhenUsed/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="40" w:after="0"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:sz w:val="26"/></w:rPr></w:style>`
    + `<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:uiPriority w:val="34"/><w:qFormat/><w:pPr><w:ind w:left="720"/><w:contextualSpacing/></w:pPr></w:style>`
    + `<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/><w:unhideWhenUsed/></w:style>`
    + `<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:basedOn w:val="DefaultParagraphFont"/><w:uiPriority w:val="99"/><w:unhideWhenUsed/><w:rPr><w:color w:val="0563C1" w:themeColor="hyperlink"/><w:u w:val="single"/></w:rPr></w:style>`
    + (o.styles ?? '') + `</w:styles>`;
  const numbering = `${XMLH}<w:numbering ${W_NS}>${o.numbering ?? ''}</w:numbering>`;
  const media = o.media ?? {};
  const files: Record<string, string | Uint8Array> = {
    '[Content_Types].xml': `${XMLH}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="png" ContentType="image/png"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    '_rels/.rels': rels(rel('rId1', 'officeDocument', 'word/document.xml')),
    'word/document.xml': `${XMLH}<w:document ${W_NS}><w:body>${body}</w:body></w:document>`,
    'word/styles.xml': styles,
    'word/numbering.xml': numbering,
    'word/_rels/document.xml.rels': rels(rel('rId1', 'styles', 'styles.xml') + rel('rId2', 'numbering', 'numbering.xml') + (o.extraRels ?? '')),
    ...Object.fromEntries(Object.entries(media).map(([k, v]) => [`word/media/${k}`, v])),
    ...(o.extraParts ?? {}),
  };
  return pack(files);
}
export const p = (text: string, ppr = '', rpr = '') => `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}<w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
export const SECT_A4 = '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/><w:cols w:space="708"/><w:docGrid w:linePitch="360"/></w:sectPr>';

export const P_NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" xmlns:a14="urn:test:a14"';
/** The creationId extension the presentation program writes inside every shape's cNvPr (its own a:ext, no size). */
export const CID = (n: number) => `<a:extLst><a:ext uri="{FF2B5EF4-FFF2-40B4-BE49-F238E27FC236}"><a16:creationId xmlns:a16="urn:test:a16" id="{0000000${n}-0000-0000-0000-000000000000}"/></a:ext></a:extLst>`;
export const E = (pt: number) => Math.round(pt * 12700);
export const xfrm = (x: number, y: number, w: number, h: number, extra = '', tag = 'a:xfrm') => `<${tag}${extra}><a:off x="${E(x)}" y="${E(y)}"/><a:ext cx="${E(w)}" cy="${E(h)}"/></${tag}>`;
export const para = (t: string, ppr = '', rpr = '<a:rPr lang="en-US" dirty="0"/>') => `<a:p>${ppr}<a:r>${rpr}<a:t>${t}</a:t></a:r></a:p>`;
export const shape = (id: number, xf: string, body: string, nvPr = '<p:nvPr/>', geom = '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>', cid = true) =>
  `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Shape ${id}">${cid ? CID(id) : ''}</p:cNvPr><p:cNvSpPr txBox="1"/>${nvPr}</p:nvSpPr><p:spPr>${xf}${geom}</p:spPr><p:txBody>${body}</p:txBody></p:sp>`;
const TREE = (x: string) => `<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${x}</p:spTree></p:cSld>`;
/** A presentation: slides' shape XML, the master's text styles and the layout's shapes; one picture (rIdImg) on each slide. */
export function deck(slides: (string | { xml: string; show?: string })[], o: { txStyles?: string; layoutShapes?: string } = {}) {
  const master = `${XMLH}<p:sldMaster ${P_NS}>${TREE('')}<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles>${o.txStyles ?? '<p:titleStyle/><p:bodyStyle/><p:otherStyle/>'}</p:txStyles></p:sldMaster>`;
  const layout = `${XMLH}<p:sldLayout ${P_NS} type="obj" preserve="1">${TREE(o.layoutShapes ?? '')}</p:sldLayout>`;
  const theme = `${XMLH}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="T"><a:themeElements><a:clrScheme name="T"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1></a:clrScheme></a:themeElements></a:theme>`;
  const files: Record<string, string | Uint8Array> = {
    '[Content_Types].xml': `${XMLH}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="png" ContentType="image/png"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>`,
    '_rels/.rels': rels(rel('rId1', 'officeDocument', 'ppt/presentation.xml')),
    'ppt/presentation.xml': `${XMLH}<p:presentation ${P_NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${10 + i}"/>`).join('')}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/></p:presentation>`,
    'ppt/_rels/presentation.xml.rels': rels(rel('rId1', 'slideMaster', 'slideMasters/slideMaster1.xml') + rel('rId2', 'theme', 'theme/theme1.xml') + slides.map((_, i) => rel(`rId${10 + i}`, 'slide', `slides/slide${i + 1}.xml`)).join('')),
    'ppt/slideMasters/slideMaster1.xml': master,
    'ppt/slideMasters/_rels/slideMaster1.xml.rels': rels(rel('rId1', 'slideLayout', '../slideLayouts/slideLayout2.xml') + rel('rId2', 'theme', '../theme/theme1.xml')),
    'ppt/slideLayouts/slideLayout2.xml': layout,
    'ppt/slideLayouts/_rels/slideLayout2.xml.rels': rels(rel('rId1', 'slideMaster', '../slideMasters/slideMaster1.xml')),
    'ppt/theme/theme1.xml': theme,
    'ppt/media/image1.png': png1(),
  };
  slides.forEach((sl, i) => {
    const { xml, show } = typeof sl === 'string' ? { xml: sl, show: undefined } : sl;
    files[`ppt/slides/slide${i + 1}.xml`] = `${XMLH}<p:sld ${P_NS}${show !== undefined ? ` show="${show}"` : ''}>${TREE(xml)}<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;
    files[`ppt/slides/_rels/slide${i + 1}.xml.rels`] = rels(rel('rId1', 'slideLayout', '../slideLayouts/slideLayout2.xml') + rel('rIdImg', 'image', '../media/image1.png'));
  });
  return pack(files);
}
