// @vitest-environment happy-dom
/* Word files edited in Write: bookmarks, form answers, the file's fonts and list styles, and the numbers a list shows. */
import { describe, it, expect } from 'vitest';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { safeUnzip } from '../src/formats/zip';
import { mergeDocx } from '../src/office/package';
import { docxToHtml, htmlToDocx } from '../src/office/docx-io';
import { bookmarksBack } from '../src/office/docx-keep';
import { answered, dateAs, dayOf } from '../src/office/docx-forms';
import { firstNumbers, listNumbers, showNumbers, textOf } from '../src/office/docx-lists';
import { sanitizeHtml } from '../src/text/sanitize';
import { fieldsAndLooksLost, fontsNotHere } from '../src/office/losses';
import { decide, trackEdits } from '../src/office/track';
import { docx, p, rel, SECT_A4 } from './office-make';

const part = (b: Uint8Array, n: string) => strFromU8(safeUnzip(b)[n] ?? new Uint8Array()), doc = (b: Uint8Array) => part(b, 'word/document.xml');
const save = (o: Uint8Array, change = (h: string) => h) => { const d = docxToHtml(o); return mergeDocx(o, htmlToDocx(change(d.html), d.page, 'x', { keep: true, bases: d.bases })); };
const lvl = (i: number, fmt: string, text: string) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/></w:lvl>`;
const NUM = `<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="multilevel"/>${lvl(0, 'decimal', '%1.')}${lvl(1, 'decimal', '%1.%2')}${lvl(2, 'lowerRoman', '(%3)')}</w:abstractNum><w:num w:numId="4"><w:abstractNumId w:val="0"/></w:num>`;
const bm = (id: number, name: string, inner: string) => `<w:bookmarkStart w:id="${id}" w:name="${name}"/>${inner}<w:bookmarkEnd w:id="${id}"/>`;
const run = (t: string, pr = '') => `<w:r>${pr && `<w:rPr>${pr}</w:rPr>`}<w:t xml:space="preserve">${t}</w:t></w:r>`;
const li = (inner: string, l = 0) => `<w:p><w:pPr><w:numPr><w:ilvl w:val="${l}"/><w:numId w:val="4"/></w:numPr></w:pPr>${inner}</w:p>`;
const ref = (n: string) => `<w:p>${run('See ')}<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> REF ${n} \\r \\h </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${run('1.1')}<w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`;
/* the words a bookmark goes over */
const over = (x: string, name: string) => { const s = new RegExp(`<w:bookmarkStart\\b(?=[^>]*w:name="${name}")[^>]*w:id="(\\d+)"[^>]*>|<w:bookmarkStart\\b(?=[^>]*w:name="${name}")[^>]*>`).exec(x); if (!s) return null; const id = /w:id="(\d+)"/.exec(s[0])![1], e = x.indexOf(`<w:bookmarkEnd w:id="${id}"/>`); return e < 0 ? 'NO END' : [...x.slice(s.index, e).matchAll(/<w:t\b[^>]*>([^<]*)|<\/w:p>/g)].map(m => m[1] ?? '/').join(''); };

describe('bookmarks', () => {
  const o = () => docx(li(run('Fees')) + li(bm(3, '_Ref201', run('The fee is 100.')), 1) + li(run('Late.'), 1) + ref('_Ref201') + SECT_A4, { numbering: NUM });
  it('stay on a clause that was edited, and on one after a clause was added', () => {
    expect(over(doc(save(o(), h => h.replace('100', '200'))), '_Ref201')).toBe('The fee is 200.');
    expect(over(doc(save(o(), h => h.replace('>The fee is 100.', '>New one.</li><li>The fee is 100.'))), '_Ref201')).toBe('The fee is 100.');
  });
  it('stay in a table cell and a heading', () => {
    const c = `<w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid><w:tr><w:tc><w:tcPr/><w:p>${bm(5, 'Total', run('Sum 10'))}</w:p></w:tc></w:tr></w:tbl>`, d = docx(`<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${bm(6, 'Start', run('Opening'))}</w:p>${c}${p('End')}${SECT_A4}`);
    const x = doc(save(d, h => h.replace('Sum 10', 'Sum 20').replace('Opening', 'Opening words'))); expect(over(x, 'Total')).toBe('Sum 20'); expect(over(x, 'Start')).toBe('Opening words');
  });
  const three = [`<w:p><w:bookmarkStart w:id="2" w:name="Part"/>${run('First words here')}</w:p>`, p('Middle words here'), `<w:p>${run('Last words here')}<w:bookmarkEnd w:id="2"/></w:p>`, p('After')], body = (...l: string[]) => l.join('');
  it('one over several paragraphs goes over them still, with one edited, split, joined or taken out', () => {
    expect(over(bookmarksBack(body(p('First words now'), three[1], p('Last words here'), three[3]), three), 'Part')).toBe('First words now/Middle words here/Last words here');
    expect(over(bookmarksBack(body(p('First'), p(' words here'), three[1], p('Last words'), p('here'), three[3]), three), 'Part')).toBe('First/ words here/Middle words here/Last words/here');
    expect(over(bookmarksBack(body(p('Before'), p('First words hereMiddle words here'), p('Last words here'), three[3]), [p('Before'), ...three]), 'Part')).toBe('First words hereMiddle words here/Last words here');
    const one = [p('Alpha beta'), `<w:p>${bm(1, 'B', run('Gamma delta'))}</w:p>`, p('End')]; expect(over(bookmarksBack(p('Alpha betaGamma delta') + p('End'), one), 'B')).toBe('Gamma delta');
  });
  it('one whose clause was taken out is named while something points at it', () => {
    const b = save(o(), h => h.replace('<li data-bm="_Ref201">The fee is 100.</li>', '')); expect(over(doc(b), '_Ref201')).toBeNull();
    expect(fieldsAndLooksLost(o(), b)).toEqual(['places that cross-references or links point at']); expect(fieldsAndLooksLost(o(), save(o()))).toEqual([]);
  });
});

describe('form answers', () => {
  const W14 = 'xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"';
  const sdt = (pr: string, shown: string) => `<w:sdt><w:sdtPr><w:lock w:val="sdtLocked"/><w:id w:val="9"/>${pr}</w:sdtPr><w:sdtContent>${run(shown)}</w:sdtContent></w:sdt>`;
  const box = `<w14:checkbox ${W14}><w14:checked w14:val="0"/><w14:checkedState w14:val="2611" w14:font="Segoe UI Symbol"/><w14:uncheckedState w14:val="2610" w14:font="MS Gothic"/></w14:checkbox>`;
  const date = (more = '') => `${more}<w:date w:fullDate="2026-07-01T00:00:00Z"><w:dateFormat w:val="d MMMM yyyy"/><w:lid w:val="en-CA"/></w:date>`;
  const form = (inner: string) => docx(`<w:p>${run('Q: ')}${inner}${run(' end')}</w:p>${SECT_A4}`);
  it('a box ticked is ticked in the file too, with the form’s own mark', () => { const x = doc(save(form(sdt(box, '\u2610')), h => h.replace('\u2610', '\u2612'))); expect(x).toContain('<w14:checked w14:val="1"/>'); expect(x).toContain('\u2611'); expect(x).toContain('sdtLocked'); });
  it('a date changes the day under it and is written as the form writes it', () => {
    const x = doc(save(form(sdt(date(), '1 July 2026')), h => h.replace('1 July 2026', dateAs('2026-08-15', 'd MMMM yyyy')))); expect(x).toContain('15 August 2026'); expect(x).toContain('w:fullDate="2026-08-15T00:00:00Z"'); expect(x).toContain('<w:dateFormat w:val="d MMMM yyyy"/>');
    expect(doc(save(form(sdt(date(), '1 July 2026')), h => h.replace('1 July 2026', 'soon')))).not.toContain('fullDate');
    expect(dateAs('2026-08-05', "dddd d 'de' MMMM@@es-ES")).toBe('miércoles 5 de agosto'); expect(dayOf('5. März 2026', 'd. MMMM yyyy@@de-DE')).toBe('2026-03-05'); expect(dayOf('08/05/26', 'MM/dd/yy')).toBe('2026-08-05'); expect(dayOf('31 February 2026', 'd MMMM yyyy')).toBeUndefined();
  });
  it('a choice has its value under it, and words changed beside a field leave it alone', () => {
    const d = sdt('<w:dropDownList w:lastValue="H"><w:listItem w:displayText="Holiday" w:value="H"/><w:listItem w:displayText="Sick" w:value="S"/></w:dropDownList>', 'Holiday');
    expect(doc(save(form(d), h => h.replace('>Holiday<', '>Sick<')))).toMatch(/<w:dropDownList w:lastValue="S"><w:listItem w:displayText="Holiday" w:value="H"\/>/);
    expect(doc(save(form(d), h => h.replace('Q: ', 'Question: ').replace(' end', ' ends')))).toContain(d);
  });
  const PROPS = '<ds:datastoreItem ds:itemID="{11111111-2222-3333-4444-555555555555}" xmlns:ds="http://schemas.openxmlformats.org/officeDocument/2006/customXml"/>', DATA = '<?xml version="1.0"?><f:form xmlns:f="urn:f"><f:name>x</f:name><f:day kind="a">2026-07-01T00:00:00</f:day><f:day/></f:form>';
  const bound = (path: string, id = '{11111111-2222-3333-4444-555555555555}') => docx(`<w:p>${run('Q: ')}${sdt(date(`<w:dataBinding w:prefixMappings="xmlns:ns0='urn:f'" w:xpath="${path}" w:storeItemID="${id}"/>`), '1 July 2026')}</w:p>${SECT_A4}`, { extraParts: { 'customXml/item1.xml': DATA, 'customXml/itemProps1.xml': PROPS, 'customXml/_rels/item1.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="x/customXmlProps" Target="itemProps1.xml"/></Relationships>' } });
  const set = (h: string) => h.replace('1 July 2026', '15 August 2026');
  it('a field tied to the document’s data changes the data too', () => {
    const b = save(bound('/ns0:form[1]/ns0:day[1]'), set); expect(part(b, 'customXml/item1.xml')).toBe(DATA.replace('2026-07-01T', '2026-08-15T')); expect(doc(b)).toContain('w:storeItemID'); expect(doc(b)).not.toContain('pbv');
    expect(part(save(bound('/ns0:form[1]/ns0:day[2]'), set), 'customXml/item1.xml')).toContain('<f:day>2026-08-15T00:00:00</f:day>'); expect(part(save(bound('/ns0:form[1]/ns0:day[1]/@kind'), set), 'customXml/item1.xml')).toContain('kind="2026-08-15T00:00:00"');
  });
  it('where the data cannot be found the answer stays, and the tie is named', () => { const o = bound('/ns0:form[1]/ns0:gone[1]'), b = save(o, set); expect(doc(b)).toContain('15 August 2026'); expect(doc(b)).not.toContain('dataBinding'); expect(fieldsAndLooksLost(o, b)).toEqual(['form fields filled from the document’s data']); });
  const old = `<w:r><w:fldChar w:fldCharType="begin"><w:ffData><w:name w:val="Days"/><w:textInput/></w:ffData></w:fldChar></w:r><w:r><w:instrText xml:space="preserve"> FORMTEXT </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${run('10')}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
  it('an old form field typed in stays a field', () => { for (const to of ['12', '100', '7']) { const x = doc(save(form(old), h => h.replace('10', to))); expect(x).toContain(' FORMTEXT '); expect(x).toMatch(new RegExp(`w:fldCharType="separate"/></w:r><w:r>(?:<w:rPr>.*?</w:rPr>)?<w:t[^>]*>${to}</w:t></w:r><w:r><w:fldChar w:fldCharType="end"`)); } });
  it('an answer not changed leaves the field as it is', () => expect(answered(date(), '1 July 2026', '1 July 2026')).toBe(date()));
});

describe('the file’s own fonts', () => {
  const styles = (o: Uint8Array) => { const z = safeUnzip(o); z['word/styles.xml'] = strToU8(strFromU8(z['word/styles.xml']).replace('<w:name w:val="Normal"/>', '<w:name w:val="Normal"/><w:rPr><w:rFonts w:ascii="Georgia" w:hAnsi="Georgia"/></w:rPr>')); return zipSync(z); };
  const o = styles(docx(p('Dear reader') + `<w:p>${run('One line here', '<w:color w:val="1F4E79" w:themeColor="accent1"/>')}</w:p>` + p('Head', '<w:pStyle w:val="Heading1"/>') + SECT_A4));
  it('Write shows the Normal style’s font, and what is typed or split is saved without one', () => {
    expect(docxToHtml(o).html).toContain('Georgia');
    const x = doc(save(o, h => h.replace(/<p([^>]*)>(<span[^>]*>)Dear reader/, '<p$1>$2Typed line</span></p><p$1>$2Dear <b>r</b>eader').replace('One line', 'One <i>line</i>').replace('Head', 'Heading')));
    expect(x).toContain('Typed line'); expect(x).not.toContain('Georgia'); expect(x.match(/w:themeColor="accent1"/g)).toHaveLength(3);
  });
  it('a font chosen here is saved', () => expect(doc(save(o, h => h.replace('Dear', '<span style="font-family:Arial">Dear</span>')))).toContain('w:ascii="Arial"'));
});

it('an item added in the middle of a list has the style of the items beside it and no empty line; those below stay', () => {
  const z = safeUnzip(docx(p('First', '<w:pStyle w:val="ListBullet"/>') + p('Second', '<w:pStyle w:val="ListBullet"/>') + p('Under', '<w:pStyle w:val="ListBullet2"/>') + SECT_A4, { numbering: [1, 2].map(i => `<w:abstractNum w:abstractNumId="${i}">${lvl(0, 'bullet', '•')}</w:abstractNum>`).join('') + [1, 2].map(i => `<w:num w:numId="${i}"><w:abstractNumId w:val="${i}"/></w:num>`).join('') }));
  z['word/styles.xml'] = strToU8(strFromU8(z['word/styles.xml']).replace('</w:styles>', [['', 1], ['2', 2]].map(([s, n]) => `<w:style w:type="paragraph" w:styleId="ListBullet${s}"><w:name w:val="List Bullet${s && ` ${s}`}"/><w:basedOn w:val="Normal"/><w:pPr><w:numPr><w:numId w:val="${n}"/></w:numPr></w:pPr></w:style>`).join('') + '</w:styles>'));
  const o = zipSync(z), h = docxToHtml(o).html, i = h.indexOf('Second'), x = doc(save(o, s => s.slice(0, i) + 'Second</li><li>Added<br>' + s.slice(i + 6)));
  expect(x).toContain(p('Second', '<w:pStyle w:val="ListBullet"/>')); expect(x).toContain(p('Under', '<w:pStyle w:val="ListBullet2"/>')); expect(x).not.toContain('<w:br/>'); expect(x).not.toContain('ListParagraph'); expect(x.match(/<w:pStyle w:val="ListBullet"\/>/g)).toHaveLength(3);
});

/* the numbers Word counts, from the saved file alone: by list and level, a deeper level starting again after one above it */
function counted(b: Uint8Array): string[] {
  const n = part(b, 'word/numbering.xml'), abs = new Map([...n.matchAll(/<w:abstractNum\b[^>]*w:abstractNumId="(\d+)"[\s\S]*?<\/w:abstractNum>/g)].map(m => [m[1], new Map([...m[0].matchAll(/<w:lvl w:ilvl="(\d)"[\s\S]*?<w:start w:val="(\d+)"\/>[\s\S]*?<w:numFmt w:val="(\w+)"\/>[\s\S]*?<w:lvlText w:val="([^"]*)"/g)].map(l => [Number(l[1]), { start: Number(l[2]), fmt: l[3], text: l[4] }]))]));
  const lists = new Map([...n.matchAll(/<w:num\b[^>]*w:numId="(\d+)"[\s\S]*?<\/w:num>/g)].map(m => { const l = new Map(abs.get(/<w:abstractNumId w:val="(\d+)"/.exec(m[0])![1])); for (const o of m[0].matchAll(/w:ilvl="(\d)"><w:startOverride w:val="(\d+)"/g)) l.set(Number(o[1]), { ...l.get(Number(o[1]))!, start: Number(o[2]) }); return [m[1], l]; }));
  const say = (f: string, k: number) => { if (f === 'lowerLetter') return String.fromCharCode(96 + k); if (f === 'lowerRoman') return ['', 'i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x', 'xi', 'xii', 'xiii', 'xiv', 'xv'][k]; return String(k); };
  const c = new Map<string, number[]>(), out: string[] = [];
  for (const q of doc(b).matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
    const m = /<w:ilvl w:val="(\d)"\/><w:numId w:val="(\d+)"/.exec(q[0]); if (!m) continue; const l = Number(m[1]), defs = lists.get(m[2])!, at = c.get(m[2]) ?? c.set(m[2], []).get(m[2])!, d = defs.get(l)!;
    at[l] = (at[l] ?? d.start - 1) + 1; at.length = l + 1; if (d.fmt === 'bullet') continue;
    out.push(`${d.text.replace(/%(\d)/g, (_m, k: string) => { const u = defs.get(Number(k) - 1)!; return say(u.fmt, at[Number(k) - 1] ?? u.start); })} ${[...q[0].matchAll(/<w:t\b[^>]*>([^<]*)/g)].map(x => x[1]).join('')}`);
  }
  return out;
}
describe('the numbers shown are the ones in the file', () => {
  const l = (t: string, k = 0) => li(run(t), k), o = docx(l('Terms') + l('Fee', 1) + l('Length', 1) + l('Payment') + l('When', 1) + p('Between') + l('How', 1) + l('Deep', 2) + l('End') + SECT_A4, { numbering: NUM });
  const box = (h: string) => { const e = document.createElement('div'); e.innerHTML = h; return e; };
  const words = (e: Element) => { const c = e.cloneNode(true) as Element; c.querySelectorAll('ol,ul,li,table').forEach(x => x.remove()); return (c.textContent ?? '').trim(); };
  const shown = (e: Element, part = false) => { const n = listNumbers(e, part).shown; return [...e.querySelectorAll('li')].filter(x => n.has(x)).map(x => `${n.get(x)} ${words(x)}`); };
  const put = (h: string, keep = true) => { const d = docxToHtml(o), w = htmlToDocx(h, d.page, 'x', keep ? { keep: true, bases: d.bases } : {}); return keep ? mergeDocx(o, w) : w; };
  it('a clause added at the top moves every number after it', () => {
    const e = box(docxToHtml(o).html); e.querySelector('li')!.before(Object.assign(document.createElement('li'), { textContent: 'New' }));
    const want = ['1. New', '2. Terms', '2.1 Fee', '2.2 Length', '3. Payment', '3.1 When', '3.2 How', '(i) Deep', '4. End']; expect(shown(e)).toEqual(want); expect(counted(put(e.innerHTML))).toEqual(want); expect(counted(put(e.innerHTML, false))).toEqual(want);
    /* a piece of it alone (a section of the PDF) goes on from the numbers written on it */
    const h = firstNumbers(e.innerHTML), rest = box(h.slice(h.indexOf('Between'))); expect(shown(rest, true)).toEqual(want.slice(6));
  });
  it('an item the browser put inside another counts at its own level', () => { const e = box(docxToHtml(o).html), a = e.querySelector('li')!, f = a.querySelector('li')!; a.insertBefore(f, a.querySelector('ol')); expect(shown(e).slice(0, 4)).toEqual(['1. Terms', '2. Fee', '2.1 Length', '3. Payment']); expect(counted(put(sanitizeHtml(e.innerHTML)))).toEqual(shown(e)); });
  it('an item moved out of the level it was in leaves no empty one behind', () => { const e = box(docxToHtml(o).html), w = e.querySelector<HTMLElement>('li[style]')!, how = [...w.querySelectorAll('li')].find(x => words(x) === 'How')!; w.replaceChildren(how); expect(shown(e).slice(-3)).toEqual(['3. How', '(i) Deep', '4. End']); expect(counted(put(sanitizeHtml(e.innerHTML)))).toEqual(shown(e)); });
  it('a list pasted before a clause does not take it in when the file is read again', () => {
    const e = box(docxToHtml(o).html), t = e.querySelectorAll(':scope > ol')[1]; t.insertAdjacentHTML('beforebegin', '<ol style="list-style-type:upper-alpha" data-lvt="%n)"><li>Pasted<ol data-lvt="%1.%n"><li>Part</li></ol></li></ol>');
    const want = shown(e); expect(want).toContain('A) Pasted'); expect(want).toContain('A.1 Part'); expect(want).toContain('2.2 How'); expect(shown(box(docxToHtml(put(e.innerHTML)).html))).toEqual(want);
  });
  it('the editor shows them by one rule for all, the text itself stays as it is, and an edit is followed', async () => {
    const e = box(docxToHtml(o).html); document.body.append(e); const was = sanitizeHtml(e.innerHTML), as = e.innerHTML, marks = () => [...e.querySelectorAll('[data-shown-number]')].map(x => x.getAttribute('data-shown-number')!.trim());
    const rules = document.head.querySelectorAll('style').length; showNumbers(e); expect(document.head.querySelectorAll('style').length).toBeLessThanOrEqual(rules + 1);
    expect(textOf(e)).toBe(as); expect(sanitizeHtml(e.innerHTML)).toBe(was); expect(marks()).toEqual(expect.arrayContaining(['2.1', '(i)'])); expect(marks()).not.toContain('3.1');
    e.querySelector('li')!.before(Object.assign(document.createElement('li'), { textContent: 'New' })); await new Promise(r => setTimeout(r, 20)); expect(marks()).toContain('3.1'); e.remove();
  });
  it('after any run of edits', () => {
    let seed = 7; const r = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
    for (let round = 0; round < 60; round++) {
      const e = box(docxToHtml(o).html); let n = 0; const log: string[] = [];
      for (let k = 0; k < 1 + r(7); k++) {
        const all = [...e.querySelectorAll('li')].filter(x => words(x)); if (!all.length) break; const a = all[r(all.length)], list = a.parentElement!, what = r(9); log.push(`${what} ${words(a)}`);
        if (what === 0) a.before(Object.assign(document.createElement('li'), { textContent: `N${++n}` }));
        else if (what === 1) a.after(Object.assign(document.createElement('li'), { textContent: `N${++n}` }));
        else if (what === 2) { a.remove(); if (!list.querySelector('li')) list.remove(); }
        /* (Tab as the browser does it: a list with no settings of its own round the item) */
        else if (what === 3 && list.tagName === 'OL') { const w = document.createElement('ol'); a.before(w); w.append(a); }
        else if (what === 4 && list.parentElement?.tagName === 'LI') { const up = list.parentElement, rest = document.createElement('li'), l2 = list.cloneNode(false) as Element; while (a.nextSibling) l2.append(a.nextSibling); up.after(a); if (l2.childNodes.length) { rest.append(l2); a.append(l2); } if (!list.children.length) list.remove(); }
        /* (a list cut in two by a paragraph: both halves keep the list's settings) */
        else if (what === 5 && list.parentElement === e) { const two = list.cloneNode(false) as Element; while (a.nextSibling) two.append(a.nextSibling); list.after(two); list.after(Object.assign(document.createElement('p'), { textContent: `P${++n}` })); if (!two.children.length) two.remove(); }
        else if (what === 6) list.after(list.cloneNode(true));
        else if (what === 7) (list as HTMLElement).style.listStyleType = ['lower-alpha', 'lower-roman', ''][r(3)];
        else if (what === 8) e.insertAdjacentHTML('beforeend', `<table><tbody><tr><td><ol><li>C${++n}</li><li>D${n}</li></ol></td></tr></tbody></table><p>x</p><ol${r(2) ? ' start="3"' : ''}><li>E${n}</li></ol>`);
      }
      const h = sanitizeHtml(e.innerHTML), want = shown(e); expect(counted(put(h)), log.join(', ')).toEqual(want); expect(counted(put(h, false)), `new file: ${log.join(', ')}`).toEqual(want); expect(shown(box(docxToHtml(put(h)).html)), `read again: ${log.join(', ')}`).toEqual(want);
    }
  });
});

describe('Enter while tracking', () => {
  const MK = 'ins|2026-01-02T03:04:05Z|PDFBrick';
  const root = (h: string) => { document.body.innerHTML = `<div id="r"><div contenteditable="true">${h}</div></div>`; const r = document.getElementById('r')!; trackEdits(r, () => true); return r; };
  const press = (n: Node, at: number, inputType: string) => { const c = document.createRange(); c.setStart(n, at); c.collapse(true); const s = getSelection()!; s.removeAllRanges(); s.addRange(c); const e = new InputEvent('beforeinput', { inputType, bubbles: true, cancelable: true }); n.dispatchEvent(e); return e.defaultPrevented; };
  it('Backspace at the start of the new paragraph makes it one again', () => {
    const r = root(`<p data-mk="${MK}">First plain</p><p>\u00a0words here.</p>`), p2 = r.querySelectorAll('p')[1];
    expect(press(p2.firstChild!, 0, 'deleteContentBackward')).toBe(true); expect(r.firstElementChild!.innerHTML).toBe('<p>First plain words here.</p>');
    const q = root(`<ol><li data-mk="${MK}">Alpha</li><li><br></li><li>Beta</li></ol>`); press(q.querySelectorAll('li')[1], 0, 'deleteContentBackward'); expect(q.firstElementChild!.innerHTML).toBe('<ol><li>Alpha</li><li>Beta</li></ol>');
  });
  it('Delete at its end does too, and the end of somebody else’s paragraph stays', () => {
    const r = root(`<p data-mk="${MK}">One</p><p>two</p>`); press(r.querySelector('p')!.firstChild!, 3, 'deleteContentForward'); expect(r.firstElementChild!.innerHTML).toBe('<p>Onetwo</p>');
  });
  it('Reject all takes an empty item put in out again, and the list it parted is one list', () => {
    const r = root(`<ol><li>Beta</li><ol data-lvt="%1.%n"><li data-mk="${MK}">Sub one</li></ol><li data-mk="${MK}"><br></li><ol data-lvt="%1.%n"><li>Sub two</li></ol></ol>`);
    decide(r, false, true); expect(r.firstElementChild!.innerHTML).toBe('<ol><li>Beta</li><ol data-lvt="%1.%n"><li>Sub one</li><li>Sub two</li></ol></ol>');
  });
});
it('fonts PDFBrick does not have are named once, those with a stand-in are not', async () => {
  const s = await fontsNotHere(`<p><span style="font-family:'Zzyzx Serif', 'Noto Sans'">a</span><span style="font-family:'Zzyzx Serif', 'Noto Sans'">b</span><span style="font-family:'Cambria', 'Noto Sans'">c</span></p>`);
  expect(s).toContain('Zzyzx Serif'); expect(s!.split('Zzyzx')).toHaveLength(2); expect(s).not.toContain('Cambria'); expect(await fontsNotHere(`<p style="font-family:'Cambria'">c</p>`)).toBeUndefined();
});
it('a table in a header has only the lines the file gives it', () => {
  const tbl = (pr: string) => `<w:p/><w:tbl><w:tblPr>${pr}</w:tblPr><w:tblGrid><w:gridCol w:w="4000"/></w:tblGrid><w:tr><w:tc><w:tcPr/>${p('Maple')}</w:tc></w:tr></w:tbl>`;
  const at = (pr: string) => { const o = docx(p('Body') + SECT_A4, { extraParts: { 'word/header9.xml': `<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${tbl(pr)}</w:hdr>` }, extraRels: rel('rId9', 'header', 'header9.xml') }), z = safeUnzip(o); z['word/document.xml'] = strToU8(strFromU8(z['word/document.xml']).replace(/<w:sectPr[^>]*>/, m => `${m}<w:headerReference xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" w:type="default" r:id="rId9"/>`)); return docxToHtml(zipSync(z)).page.hf!.header!.html; };
  expect(at('')).toMatch(/border(?:-top)?:none/); expect(at('<w:tblBorders><w:top w:val="single" w:sz="4" w:color="000000"/></w:tblBorders>')).toMatch(/0.75px solid/);
});
