import { describe, it, expect } from 'vitest';
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import { offlineOoxml } from '../src/tools/convert/office-to-pdf';

describe('Word, PowerPoint and Excel files are converted without fetching anything (PT-497)', () => {
  it('points links to templates, pictures and files on other computers nowhere, and keeps web links', async () => {
    const rels = `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/attachedTemplate" Target="\\\\host\\share\\t.dotx" TargetMode="External"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="http://example.com/a.png" TargetMode="External"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/" TargetMode="External"/>
<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;
    const docx = zipSync({ 'word/_rels/settings.xml.rels': strToU8(rels), 'word/document.xml': strToU8('<w:document/>') });
    const out = strFromU8(unzipSync(await offlineOoxml(docx))['word/_rels/settings.xml.rels']);
    expect(out).not.toContain('\\\\host');
    expect(out).not.toContain('example.com/a.png');
    expect(out).toContain('Target="https://example.com/"');
    expect(out).toContain('Target="styles.xml"');
    expect(out.match(/removed-link/g)).toHaveLength(2);
  });

  it('an Excel workbook refreshes nothing, and formulas that fetch keep their last value only', async () => {
    const book = zipSync({
      'xl/connections.xml': strToU8('<connections><connection id="1" type="4" refreshOnLoad="1"><webPr url="http://example.com/"/></connection></connections>'),
      'xl/worksheets/sheet1.xml': strToU8('<sheetData><c r="A1"><f>WEBSERVICE("http://example.com/é")</f><v>é</v></c><c r="A2"><f t="shared" ref="A2:A3" si="4">_xlfn.WEB&#83;ERVICE(B2)</f><v>2</v></c><c r="A3"><f t="shared" si="4"/><v>3</v></c><c r="A4"><f t="shared" si="5"/><v>4</v></c><c r="A5"><f>SUM(A2:A3)</f><v>5</v></c></sheetData>'),
    });
    const out = unzipSync(await offlineOoxml(book));
    expect(strFromU8(out['xl/connections.xml'])).toContain('refreshOnLoad="0"');
    expect(strFromU8(out['xl/worksheets/sheet1.xml'])).toBe('<sheetData><c r="A1"><v>é</v></c><c r="A2"><v>2</v></c><c r="A3"><v>3</v></c><c r="A4"><f t="shared" si="5"/><v>4</v></c><c r="A5"><f>SUM(A2:A3)</f><v>5</v></c></sheetData>');
    await expect(offlineOoxml(zipSync({ 'xl/connections.xml': new Uint8Array([0xff, 0xfe, 60, 0, 99, 0]) }))).rejects.toThrow('cannot check');
  });

  it('leaves a file with nothing outside it, or not a package, as it was', async () => {
    const plain = zipSync({ 'word/document.xml': strToU8('<w:document/>') });
    expect(await offlineOoxml(plain)).toBe(plain);
    const junk = new Uint8Array([1, 2, 3]);
    expect(await offlineOoxml(junk)).toBe(junk);
  });
});

describe('OpenDocument files are converted without fetching anything', () => {
  it('points linked pictures, sections, objects and macros nowhere; keeps pictures inside, hyperlinks and the mimetype first', async () => {
    const { offlineOdf } = await import('../src/tools/convert/office-to-pdf');
    const content = `<office:document-content xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:xl="http://www.w3.org/1999/xlink">
<draw:frame><draw:image xlink:href="http://example.com/a.png" xlink:type="simple"/></draw:frame>
<draw:frame><draw:image xlink:href="Pictures/inside.png"/></draw:frame>
<draw:frame><draw:image xl:href="\\host\share\b.png"/></draw:frame>
<text:section><text:section-source xlink:href="file:///C:/secret.odt"/></text:section>
<draw:object xlink:href="./Object 1"/><draw:object xlink:href="../beside.ods"/>
<script:event-listener xlink:href="vnd.sun.star.script:Standard.Module1.Main?language=Basic&amp;location=document"/>
<draw:image xlink:href="http&#58;//example.com/c.png"/>
<draw:image xlink:href="&#104;ttp://example.com/d.png"/><draw:image xlink:href="&#x66;ile:///C:/zz.png"/>
<text:p><text:a xlink:href="https://example.com/keep">web</text:a></text:p>
<draw:image draw:name="a>b" xlink:href="http://tracker.example/x.png"/><draw:image draw:name='say xlink:href="Pictures/z.png"' xlink:href="http://tracker2.example/y.png"/>
</office:document-content>`;
    const odt = zipSync({ mimetype: [strToU8('application/vnd.oasis.opendocument.text'), { level: 0 }], 'content.xml': strToU8(content) });
    const back = await offlineOdf(odt);
    const out = strFromU8(unzipSync(back)['content.xml']);
    for (const gone of ['tracker.example', 'tracker2.example', 'example.com/a.png', '\\host', 'secret.odt', 'beside.ods', 'vnd.sun.star.script', 'c.png', 'd.png', 'zz.png']) expect(out).not.toContain(gone);
    expect(out).toContain('Pictures/inside.png');
    expect(out).toContain('./Object 1');
    expect(out).toContain('https://example.com/keep');
    expect(out.match(/removed-link/g)).toHaveLength(10);
    // the mimetype is the first entry, stored as it is
    expect(strFromU8(back.subarray(30, 38))).toBe('mimetype');
    expect(strFromU8(back.subarray(38, 38 + 39))).toBe('application/vnd.oasis.opendocument.text');
  });
});
